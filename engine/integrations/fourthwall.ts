import { plainNote } from '../../shared/events'
import type { ShopItem, StreamEvent } from '../../shared/types'
import { core } from '../core'
import { log } from '../log'
import { api, HttpError, message } from '../net'
import { money, text, type AlertContext, type AlertService } from './alerts'

const API = 'https://api.fourthwall.com/open-api/v1.0'
const STATE_FILE = 'fourthwall-state.json'

// Fourthwall allows 100 requests per 10 seconds per shop. Donations, orders and the event log are
// checked every 3 seconds (pop-ups show up 0-3 s late); the rest change rarely.
const FAST_EVERY = 3_000
const MEMBERS_EVERY = 15_000
const SLOW_EVERY = 30_000
// only the last 30 days go into Recent events on the first connect, like the alert services
const HISTORY_MS = 30 * 86_400_000
const MAX_SEEN = 3000
const MAX_ORDERS = 500
// a login is only treated as gone after this many 401/403 answers in a row
const REFUSALS_BEFORE_LOGOUT = 3
// safety cap on pages per list scan (100 per page)
const MAX_PAGES = 10

/**
 * Gift purchases and gift draws have no list in Fourthwall's API: they're only recorded in its
 * webhook event log, and only for event types one of the shop's webhooks asks for (a Streamer.bot
 * webhook does). The app never creates or changes webhooks; it reads the log when it's there.
 */
const GIFT_TYPES = ['GIFT_PURCHASE', 'GIFT_DRAW_STARTED', 'GIFT_DRAW_ENDED']
/**
 * All 13 Streamer.bot triggers. Test events of any of them (the "send test" button on Fourthwall's
 * webhook page) also only exist in the event log, so they're read from there as test alerts.
 */
const ALL_TYPES = [
  'DONATION', 'ORDER_PLACED', 'ORDER_UPDATED', 'GIFT_PURCHASE', 'GIFT_DRAW_STARTED', 'GIFT_DRAW_ENDED', 'SUBSCRIPTION_PURCHASED',
  'SUBSCRIPTION_CHANGED', 'SUBSCRIPTION_EXPIRED', 'NEWSLETTER_SUBSCRIBED', 'PRODUCT_CREATED', 'PRODUCT_UPDATED', 'THANK_YOU_SENT'
]

interface FwState {
  /** false until the first full pass. Whatever that finds is history, not news. */
  synced: boolean
  /** ids already turned into events: donations, orders, logged events, sent thank-yous */
  seen: string[]
  /** recent orders' last known status, to notice Order Updated */
  orders: Record<string, string>
  /** member id -> "STATUS|variant id", to notice Subscription Purchased / Changed / Expired */
  members: Record<string, string>
  /** product id -> fingerprint of what's shown about it, to notice Product Updated */
  products: Record<string, string>
  /** newsletter subscribers last time; only the count is used, never an email */
  newsletter: number
  /** when orders were last checked for updates (ISO) */
  ordersCheckedAt: string
}

const emptyState = (): FwState => ({ synced: false, seen: [], orders: {}, members: {}, products: {}, newsletter: -1, ordersCheckedAt: '' })

/** id, time and test flag of one card */
interface Card { id: string; ts: number; test?: boolean }

type MemberChange = 'joined' | 'changed' | 'ended'

const time = (v: unknown): number => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : 0
}

const list = (r: any): any[] => (Array.isArray(r?.results) ? r.results : Array.isArray(r) ? r : [])

const ORDER_STATUS: Record<string, string> = {
  CONFIRMED: 'confirmed', PARTIALLY_IN_PRODUCTION: 'partly in production', IN_PRODUCTION: 'in production',
  PARTIALLY_SHIPPED: 'partly shipped', SHIPPED: 'shipped', PARTIALLY_DELIVERED: 'partly delivered', DELIVERED: 'delivered',
  CANCELLED: 'cancelled', COMPLETED: 'completed'
}

/** "Hoodie", "Hoodie and Mug", "Hoodie and 2 more" */
function productList(names: unknown[]): string | undefined {
  const ok = names.map(text).filter((n): n is string => !!n)
  if (!ok.length) return undefined
  if (ok.length === 1) return ok[0]
  if (ok.length === 2) return `${ok[0]} and ${ok[1]}`
  return `${ok[0]} and ${ok.length - 1} more`
}

/**
 * Fourthwall shop events, read with the shop's own Open API login (taken from the dashboard in an
 * app window, kept encrypted on this PC; see sitelogin.rs). Covers all 13 Streamer.bot triggers:
 * donations, orders (placed and updated), memberships (purchased, changed, expired), newsletter
 * sign-ups, products (created and updated) and thank-yous come from Fourthwall's lists; gift
 * purchases and gift draws from the shop's webhook event log when it has one.
 *
 * Buyers' emails, real names and addresses are never shown: only the username they chose, or
 * "Someone".
 */
export class Fourthwall implements AlertService {
  readonly source = 'fourthwall' as const
  private run = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private state: FwState = emptyState()
  private seen = new Set<string>()
  private shop = 'Fourthwall'
  private tiers = new Map<string, string>()
  /** products by id, from the last product scan (or fetched for an order), for variant pictures */
  private catalog = new Map<string, any>()
  /** has the shop's event log ever had a gift purchase or draw (so some webhook records them)? */
  private giftsLogged = false
  private lastMembers = 0
  private lastSlow = 0
  private failures = 0
  private refused = 0
  // set after this session's first pass; anything new after that is live
  private warm = false

  constructor(private ctx: AlertContext, private demo = false) {}

  private async get(path: string): Promise<any> {
    const r = await api('fourthwall', 'GET', API + path, undefined, { Accept: 'application/json' })
    // anything but JSON would read as an empty list and hide every event, so it's an error instead
    if (!r || typeof r !== 'object') throw new Error('Fourthwall sent something unreadable. Trying again soon.')
    return r
  }

  /** Every page of a list, up to MAX_PAGES. */
  private async all(path: string): Promise<any[]> {
    const out: any[] = []
    const sep = path.includes('?') ? '&' : '?'
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await this.get(`${path}${sep}page=${page}&size=100`)
      const items = list(r)
      out.push(...items)
      if (!items.length || page + 1 >= (Number(r?.totalPages) || 1)) break
    }
    return out
  }

  async login(): Promise<void> {
    this.stop()
    this.ctx.status({ status: 'authorizing' })
    try {
      // the dashboard in a window: the streamer signs in to their own shop there, then it closes
      await core.siteLogin('fourthwall')
    } catch (err) {
      this.ctx.status({ status: 'needs-login', detail: message(err) })
      throw err
    }
    await this.start()
  }

  logout(): void {
    this.stop()
    void core.logout('fourthwall')
    // another login might be another shop: start its history from scratch
    this.state = emptyState()
    this.seen.clear()
    void core.removeFile(STATE_FILE).catch(() => {})
    this.ctx.status({ status: 'needs-login' })
  }

  async start(): Promise<void> {
    this.stop()
    const run = ++this.run
    if (this.demo) return this.ctx.status({ status: 'connected', account: 'Demo Shop' })
    const auth = await core.authState('fourthwall')
    if (run !== this.run) return
    if (!auth.loggedIn) return this.ctx.status({ status: 'needs-login' })
    this.ctx.status({ status: 'connecting' })
    this.state = await this.load()
    this.seen = new Set(this.state.seen)
    this.warm = false
    this.lastMembers = this.lastSlow = 0
    await this.poll(run)
  }

  stop(): void {
    this.run++
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private async load(): Promise<FwState> {
    try {
      const raw = await core.readFile(STATE_FILE)
      const s = raw ? JSON.parse(raw) : null
      if (s && typeof s === 'object') return { ...emptyState(), ...s }
    } catch { /* a broken file starts fresh */ }
    return emptyState()
  }

  private async save(): Promise<void> {
    this.state.seen = [...this.seen].slice(-MAX_SEEN)
    const orders = Object.entries(this.state.orders)
    if (orders.length > MAX_ORDERS) this.state.orders = Object.fromEntries(orders.slice(-MAX_ORDERS))
    await core.writeFile(STATE_FILE, JSON.stringify(this.state)).catch(() => {})
  }

  /** One round of checks, then schedules the next. Rounds never overlap. */
  private async poll(run: number): Promise<void> {
    try {
      const now = Date.now()
      const first = !this.warm
      const slow = first || now - this.lastSlow >= SLOW_EVERY
      if (first) await this.shopInfo()
      if (slow) await this.checkGiftLog()
      if (run !== this.run) return
      let changed = await this.donations()
      if (run !== this.run) return
      changed = (await this.orders()) || changed
      if (run !== this.run) return
      changed = (await this.eventLog()) || changed
      if (run !== this.run) return
      if (first || now - this.lastMembers >= MEMBERS_EVERY) {
        changed = (await this.optional('memberships', () => this.memberships())) || changed
        this.lastMembers = now
      }
      if (run !== this.run) return
      if (slow) {
        changed = (await this.optional('order updates', () => this.orderUpdates())) || changed
        if (run !== this.run) return
        changed = (await this.optional('products', () => this.products())) || changed
        if (run !== this.run) return
        changed = (await this.optional('newsletter', () => this.newsletter())) || changed
        if (run !== this.run) return
        changed = (await this.optional('thank-yous', () => this.thankYous())) || changed
        this.lastSlow = now
      }
      if (run !== this.run) return
      if (!this.state.synced) { this.state.synced = true; changed = true }
      if (changed) await this.save()
      this.warm = true
      this.failures = 0
      this.refused = 0
      this.ctx.status({ status: 'connected', account: this.shop, detail: this.giftNote() })
      this.next(run, FAST_EVERY)
    } catch (err) {
      if (run !== this.run) return
      const refused = err instanceof HttpError && (err.status === 401 || err.status === 403)
      this.refused = refused ? this.refused + 1 : 0
      // Only a login refused again and again is really gone. It stays saved either way, so
      // Reconnect is enough if Fourthwall was just having a bad moment.
      if (this.refused >= REFUSALS_BEFORE_LOGOUT) {
        return this.ctx.status({ status: 'error', account: this.shop, detail: "Fourthwall didn't accept the shop's API login several times in a row. Press Reconnect, or log out and log in again." })
      }
      // too many requests: wait out Fourthwall's 10-second window
      if (err instanceof HttpError && err.status === 429) return this.next(run, 10_000)
      if (this.failures++ === 0) return this.next(run, 10_000)
      const wait = Math.min(5 * 60_000, 30_000 * 2 ** Math.min(this.failures - 2, 4))
      this.ctx.status({ status: 'reconnecting', account: this.shop, detail: message(err) })
      this.next(run, wait)
    }
  }

  /** last failure logged per optional check, so a lasting problem is logged once, not every 30 s */
  private failing = new Map<string, string>()

  /**
   * The less urgent checks fail on their own: a problem with one of them never holds up
   * donations, orders and gifts. A refused login or the rate limit still stops the round.
   */
  private async optional(name: string, check: () => Promise<boolean>): Promise<boolean> {
    try {
      const changed = await check()
      if (this.failing.delete(name)) log('fourthwall', `${name} works again`)
      return changed
    } catch (err) {
      if (err instanceof HttpError && [401, 403, 429].includes(err.status)) throw err
      const why = message(err).slice(0, 200)
      if (this.failing.get(name) !== why) log('fourthwall', `${name} check failed: ${why}`)
      this.failing.set(name, why)
      return false
    }
  }

  private next(run: number, ms: number): void {
    if (run !== this.run) return
    this.timer = setTimeout(() => void this.poll(run), ms)
  }

  /** Said under the Fourthwall row while gift purchases and gift draws can't be seen. */
  private giftNote(): string | undefined {
    return this.giftsLogged ? undefined : "Gift purchases and gift draws only show up if one of your shop's webhooks includes them (Fourthwall > Settings > For developers), like the one Streamer.bot uses."
  }

  /**
   * Should something we just found become a chat card? On a session's first pass only the last
   * 10 minutes count; after that everything new is live. The very first connect shows nothing as
   * live, otherwise months of orders would flood chat.
   */
  private live(ts: number): boolean {
    if (!this.state.synced) return false
    if (this.warm) return true
    return ts > 0 && Date.now() - ts < 10 * 60_000
  }

  /** History older than 30 days is only remembered as seen, never listed. */
  private tooOld(ts: number): boolean {
    return ts > 0 && Date.now() - ts > HISTORY_MS
  }

  private emit(e: Omit<StreamEvent, 'platform' | 'source' | 'details' | 'ts' | 'history'> & { ts: number; details?: Record<string, string> }): void {
    // a test alert is always live (and never saved); real ones follow the history rules
    const live = e.test || this.live(e.ts)
    this.ctx.event({
      ...e, platform: this.ctx.home(), source: 'fourthwall', details: e.details ?? {},
      ts: live ? Date.now() : e.ts || Date.now(), history: !live || undefined
    })
  }

  /** First sight of an id? Marks it seen. */
  private fresh(id: string): boolean {
    if (!id || this.seen.has(id)) return false
    this.seen.add(id)
    return true
  }

  private async shopInfo(): Promise<void> {
    const shop = await this.get('/shops/current')
    this.shop = text(shop?.name) ?? 'Fourthwall'
    try {
      this.tiers = new Map(list(await this.get('/memberships/tiers')).flatMap((t) => (text(t?.name) ? [[String(t.id), String(t.name)]] : [])))
    } catch { /* shops without memberships */ }
  }

  /**
   * Fourthwall's API doesn't list webhooks made in the dashboard (like Streamer.bot's), so whether
   * gifts get logged is told by the log itself: has it ever had one?
   */
  private async checkGiftLog(): Promise<void> {
    try {
      this.giftsLogged = Number((await this.get(`/webhook-events?type=${GIFT_TYPES.join(',')}&page=0&size=1`))?.total) > 0
    } catch {
      this.giftsLogged = false
    }
  }

  // --- Donation ---

  private async donations(): Promise<boolean> {
    const items = list(await this.get(`/donations?page=0&size=${this.state.synced ? 20 : 100}`))
    let changed = false
    for (const d of items.reverse()) {
      // an unfinished payment comes back later as COMPLETED, so it isn't marked seen yet
      if (d?.status !== 'COMPLETED') continue
      const id = String(d.id ?? '')
      if (!this.fresh(id)) continue
      changed = true
      const ts = time(d.createdAt)
      if (!this.tooOld(ts)) this.emitDonation(d, { id: `fw-don-${id}`, ts })
    }
    return changed
  }

  private emitDonation(d: any, card: Card): void {
    const total = Number(d?.amounts?.total?.value)
    const who = text(d?.username)
    this.emit({
      ...card, type: 'donation', actor: plainNote(who) ?? 'Someone', text: 'donated',
      amount: money(total, d?.amounts?.total?.currency), message: plainNote(text(d?.message), who), big: total >= 50
    })
  }

  // --- Order Placed ---

  private async orders(): Promise<boolean> {
    const items = list(await this.get(`/order?page=0&size=${this.state.synced ? 20 : 100}`))
    let changed = false
    for (const o of items.reverse()) {
      const id = String(o?.id ?? '')
      if (!id) continue
      if (!(id in this.state.orders)) { this.state.orders[id] = String(o.status ?? ''); changed = true }
      if (!this.fresh(`order:${id}`)) continue
      changed = true
      const ts = time(o.createdAt)
      // the creator's own samples aren't anyone buying anything
      if (this.tooOld(ts) || o.source?.type === 'SAMPLES_ORDER' || o.status === 'CANCELLED') continue
      await this.emitOrder(o, { id: `fw-ord-${id}`, ts })
    }
    return changed
  }

  /** A product's full record (variants with their pictures), from the scan or fetched once. */
  private async product(id: string): Promise<any> {
    if (!id) return undefined
    if (!this.catalog.has(id)) {
      try { this.catalog.set(id, await this.get(`/products/${encodeURIComponent(id)}`)) } catch { this.catalog.set(id, null) }
    }
    return this.catalog.get(id) ?? undefined
  }

  /**
   * The rows under a merch card: name, colour and size, how many, and a picture of the variant that
   * was bought. The order only has the product's main picture; the product's own record has one per
   * colour.
   */
  private async items(offers: any[], qty?: number, test = false): Promise<ShopItem[]> {
    const out: ShopItem[] = []
    for (const offer of offers) {
      // Fourthwall's test orders are for a made-up product with a blank picture: a test card shows
      // one of the shop's own products instead, so it looks like the real thing will
      const o = test && !(await this.product(String(offer?.id ?? ''))) ? this.standIn(offer) ?? offer : offer
      const name = text(o?.name)
      if (!name) continue
      const v = o.variant ?? {}
      const color = text(v.attributes?.color?.name)
      const size = text(v.attributes?.size?.name)
      const swatch = text(v.attributes?.color?.swatch)
      const full = await this.product(String(o.id ?? ''))
      const own = Array.isArray(full?.variants) ? full.variants.find((x: any) => x?.id === v.id) : undefined
      const pic = own?.images?.[0] ?? o.primaryImage ?? full?.thumbnailImage ?? full?.images?.[0]
      const image = text(pic?.transformedUrl) ?? text(pic?.url)
      const n = qty ?? (Number(v.quantity) || 1)
      out.push({
        name,
        variant: [color, size].filter(Boolean).join(' · ') || undefined,
        swatch: swatch && /^#[0-9a-f]{3,8}$/i.test(swatch) ? swatch : undefined,
        // a blank placeholder is no picture at all: the card shows a T-shirt outline instead
        image: image && /^https:\/\//.test(image) && !/\/empty-placeholder\b/.test(image) ? image : undefined,
        qty: n > 1 ? n : undefined
      })
    }
    return out
  }

  /**
   * A real product of the shop to show on a test card, as an order line: the same colour as the
   * test's when there is one, else the first with a picture.
   */
  private standIn(offer: any): any {
    const want = String(offer?.variant?.attributes?.color?.name ?? '').toLowerCase()
    let pick: { p: any; v: any } | undefined
    for (const p of this.catalog.values()) {
      for (const v of Array.isArray(p?.variants) ? p.variants : []) {
        if (!v?.images?.length) continue
        if (want && String(v.attributes?.color?.name ?? '').toLowerCase() === want) return { ...p, variant: { ...v, quantity: offer?.variant?.quantity } }
        pick ??= { p, v }
      }
    }
    return pick && { ...pick.p, variant: { ...pick.v, quantity: offer?.variant?.quantity } }
  }

  private async emitOrder(o: any, card: Card): Promise<void> {
    const offers: any[] = Array.isArray(o?.offers) ? o.offers : []
    const who = text(o?.username)
    const count = offers.reduce((n, x) => n + (Number(x?.variant?.quantity) || 1), 0)
    const products = await this.items(offers, undefined, card.test)
    // one product: its name (as shown in its row, so a test's stand-in matches); several: how many
    const what = (offers.length > 1 ? `${count} items` : products[0]?.name ?? text(offers[0]?.name)) ?? 'merch'
    const donation = Number(o?.amounts?.donation?.value)
    const total = Number(o?.amounts?.total?.value)
    const currency = o?.amounts?.total?.currency
    const details: Record<string, string> = {}
    if (o?.friendlyId) details.Order = String(o.friendlyId)
    if (count > 1) details.Items = String(count)
    if (donation > 0) details.Donation = money(donation, currency) ?? ''
    const kind = o?.source?.type
    if (kind === 'TWITCH_GIFT_REDEMPTION' || kind === 'GIVEAWAY_LINKS') {
      // a viewer claiming merch someone gifted to chat
      this.emit({ ...card, type: 'gift', actor: plainNote(who) ?? 'Someone', text: kind === 'GIVEAWAY_LINKS' ? 'claimed a giveaway:' : 'claimed their gifted', subject: what, products, details })
      return
    }
    this.emit({
      ...card, type: 'donation', actor: plainNote(who) ?? 'Someone', text: 'bought', subject: what, products,
      amount: money(total, currency), message: plainNote(text(o?.message), who), big: total >= 100, details
    })
  }

  // --- Order Updated ---

  private async orderUpdates(): Promise<boolean> {
    const since = this.state.ordersCheckedAt
    const checkedAt = new Date().toISOString()
    if (since && this.state.synced) {
      for (const o of await this.all(`/order?updatedAt%5Bgt%5D=${encodeURIComponent(since)}`)) {
        const id = String(o?.id ?? '')
        const status = String(o?.status ?? '')
        const before = this.state.orders[id]
        this.state.orders[id] = status
        // new orders are Order Placed; only a known order moving on is an update
        if (before === undefined || before === status || !ORDER_STATUS[status]) continue
        this.emitOrderUpdate(o, { id: `fw-upd-${id}-${status}`, ts: time(o.updatedAt) })
      }
    }
    this.state.ordersCheckedAt = checkedAt
    return true
  }

  private emitOrderUpdate(o: any, card: Card): void {
    const status = ORDER_STATUS[String(o?.status ?? '')] ?? 'updated'
    this.emit({
      ...card, type: 'other', text: `Order ${status} for`, subject: plainNote(text(o?.username)) ?? 'a supporter',
      details: { ...(o?.friendlyId ? { Order: String(o.friendlyId) } : {}), Status: status }
    })
  }

  // --- the webhook event log: gift purchases, gift draws, and test events of every kind ---

  private async eventLog(): Promise<boolean> {
    const items = list(await this.get(`/webhook-events?type=${ALL_TYPES.join(',')}&page=0&size=${this.state.synced ? 20 : 100}`))
    let changed = false
    for (const ev of items.reverse()) {
      let body: any = {}
      try { body = typeof ev?.body === 'string' ? JSON.parse(ev.body) : ev?.body ?? {} } catch { /* unreadable */ }
      const type = String(ev?.type ?? '')
      // the same event goes to every webhook that asked for it: one card per Fourthwall id
      const key = ev?.testMode ? `test:${ev?.id}` : `${type}:${body?.id ?? ev?.id}`
      if (!this.fresh(key)) continue
      changed = true
      const ts = time(ev?.createdAt)
      if (ev?.testMode) {
        // a test from Fourthwall's webhook page right now: show it like the real thing, marked as a test
        if (this.state.synced && Date.now() - ts < 10 * 60_000) await this.fromLog(type, body, { id: `fw-test-${ev.id}`, ts, test: true })
        continue
      }
      // real donations, orders, memberships etc. come from their own lists, never twice
      if (!GIFT_TYPES.includes(type) || this.tooOld(ts)) continue
      await this.fromLog(type, body, { id: `fw-${type === 'GIFT_PURCHASE' ? 'gift' : 'draw'}-${body?.id}-${type === 'GIFT_DRAW_ENDED' ? 'end' : 'start'}`, ts })
    }
    return changed
  }

  /**
   * One logged event as a card. The log keeps no names or messages, so the full record is fetched
   * where Fourthwall has one; a test event's sample data has nothing to fetch, so it's used as is.
   */
  private async fromLog(type: string, body: any, card: Card): Promise<void> {
    const full = async (path: string): Promise<any> => {
      if (card.test || !body?.id) return body
      try { return await this.get(`${path}/${encodeURIComponent(body.id)}`) } catch { return body }
    }
    switch (type) {
      case 'DONATION': return this.emitDonation(await full('/donations'), card)
      case 'ORDER_PLACED': return this.emitOrder(await full('/order'), card)
      case 'ORDER_UPDATED': return this.emitOrderUpdate(await full('/order'), card)
      case 'GIFT_PURCHASE': return this.emitGiftPurchase(await full('/gift-purchase'), card)
      case 'GIFT_DRAW_STARTED': return this.emitDraw(await full('/gifting/draw'), false, card)
      case 'GIFT_DRAW_ENDED': return this.emitDraw(await full('/gifting/draw'), true, card)
      case 'SUBSCRIPTION_PURCHASED': return this.emitMember(body, 'joined', card)
      case 'SUBSCRIPTION_CHANGED': return this.emitMember(body, 'changed', card)
      case 'SUBSCRIPTION_EXPIRED': return this.emitMember(body, 'ended', card)
      case 'NEWSLETTER_SUBSCRIBED': return this.emitNewsletter(undefined, card)
      case 'PRODUCT_CREATED': return this.emitProduct(body, true, card)
      case 'PRODUCT_UPDATED': return this.emitProduct(body, false, card)
      case 'THANK_YOU_SENT': return this.emitThanks(text(body?.contribution?.supporter?.username), [], card)
    }
  }

  private async emitGiftPurchase(g: any, card: Card): Promise<void> {
    const who = text(g?.username)
    const n = Number(g?.quantity) || (Array.isArray(g?.gifts) ? g.gifts.length : 1)
    const total = Number(g?.amounts?.total?.value)
    // gifts are any size or colour the winner picks: the product's main picture
    const products = g?.offer ? await this.items([{ ...g.offer, variant: {} }], n, card.test) : undefined
    this.emit({
      ...card, type: 'gift', actor: plainNote(who) ?? 'Someone', text: n === 1 ? 'gifted' : `gifted ${n}x`, subject: text(g?.offer?.name) ?? 'merch', products,
      amount: money(total, g?.amounts?.total?.currency), message: plainNote(text(g?.message), who), big: n >= 5,
      details: { Gifts: String(n), ...(g?.friendlyId ? { Order: String(g.friendlyId) } : {}) }
    })
  }

  private emitDraw(d: any, ended: boolean, card: Card): void {
    const gifts: any[] = Array.isArray(d?.gifts) ? d.gifts : []
    const what = `${gifts.length || 1}x ${text(d?.offer?.name) ?? 'merch'}`
    const who = plainNote(text(d?.username))
    if (!ended) {
      const secs = Number(d?.durationSeconds)
      this.emit({
        ...card, type: 'other', text: 'Gift draw started:', subject: what, message: who ? `Gifted by ${who}` : undefined,
        details: secs > 0 ? { 'Time to enter': `${secs} s` } : {}
      })
      return
    }
    const winners = gifts.map((g) => plainNote(text(g?.winner?.username))).filter((w): w is string => !!w)
    this.emit({
      ...card, type: 'other', text: 'Gift draw ended:', subject: what,
      message: winners.length ? `Winners: ${winners.join(', ')}` : 'No winners this time',
      details: { Winners: String(winners.length), ...(who ? { 'Gifted by': who } : {}) }
    })
  }

  // --- Subscription Purchased, Changed, Expired ---

  private async memberships(): Promise<boolean> {
    let changed = false
    for (const m of await this.all('/memberships/members')) {
      const id = String(m?.id ?? '')
      if (!id) continue
      const status = String(m.subscription?.type ?? 'NONE')
      const key = `${status}|${m.subscription?.variant?.id ?? ''}`
      const before = this.state.members[id]
      if (before === key) continue
      this.state.members[id] = key
      changed = true
      // the first pass only learns who's a member: there's no date for when each one joined
      if (!this.state.synced) continue
      const [wasStatus, wasVariant] = (before ?? 'NONE|').split('|')
      const card = { id: `fw-mem-${id}-${key}-${Date.now()}`, ts: Date.now() }
      if (status === 'ACTIVE' && wasStatus !== 'ACTIVE') this.emitMember(m, 'joined', card)
      else if (status === 'ACTIVE' && wasVariant !== String(m.subscription?.variant?.id ?? '')) this.emitMember(m, 'changed', card)
      // cancelled memberships run until the paid period ends; expired is when it's over
      else if (wasStatus === 'ACTIVE' && status !== 'ACTIVE') this.emitMember(m, 'ended', card)
    }
    return changed
  }

  private emitMember(m: any, change: MemberChange, card: Card): void {
    const who = plainNote(text(m?.nickname)) ?? 'Someone'
    const variant = m?.subscription?.variant
    const tier = this.tiers.get(String(variant?.tierId ?? '')) ?? 'Membership'
    const per = variant?.interval === 'ANNUAL' ? 'year' : 'month'
    const price = money(variant?.amount?.value, variant?.amount?.currency)
    const details: Record<string, string> = { Tier: tier, Plan: per === 'year' ? 'Yearly' : 'Monthly', ...(price ? { Amount: `${price}/${per}` } : {}) }
    if (change === 'joined') this.emit({ ...card, type: 'sub', actor: who, text: 'became a member', amount: tier, details })
    else if (change === 'changed') this.emit({ ...card, type: 'sub', actor: who, text: 'changed their membership to', subject: tier, details })
    else this.emit({ ...card, type: 'other', text: 'Membership ended for', subject: who, details: { Tier: tier } })
  }

  // --- Product Created, Product Updated ---

  private async products(): Promise<boolean> {
    let changed = false
    for (const p of await this.all('/products')) {
      const id = String(p?.id ?? '')
      if (!id) continue
      this.catalog.set(id, p)
      // what people see: name, whether it's on sale or hidden, and the prices
      const prices = Array.isArray(p.variants) ? p.variants.map((v: any) => v?.unitPrice?.value).join(',') : ''
      const print = JSON.stringify([p.name, p.state?.type ?? p.state, p.access?.type ?? p.access, prices])
      const before = this.state.products[id]
      if (before === print) continue
      this.state.products[id] = print
      changed = true
      if (this.state.synced) this.emitProduct(p, before === undefined, { id: `fw-prod-${id}-${Date.now()}`, ts: Date.now() })
    }
    return changed
  }

  private emitProduct(p: any, created: boolean, card: Card): void {
    this.emit({ ...card, type: 'other', text: created ? 'New product:' : 'Product updated:', subject: text(p?.name) ?? 'a product' })
  }

  // --- Newsletter Subscribed ---

  private async newsletter(): Promise<boolean> {
    const total = Number((await this.get('/mailing-list-entries?page=0&size=1'))?.total)
    if (!Number.isFinite(total)) return false
    const before = this.state.newsletter
    if (before === total) return false
    this.state.newsletter = total
    // only how many: the list is emails, and those never show
    if (this.state.synced && before >= 0) {
      for (let n = before + 1; n <= total; n++) this.emitNewsletter(n, { id: `fw-news-${n}-${Date.now()}`, ts: Date.now() })
    }
    return true
  }

  private emitNewsletter(count: number | undefined, card: Card): void {
    this.emit({ ...card, type: 'follow', actor: 'Someone', text: 'subscribed to your newsletter', details: count ? { Subscribers: String(count) } : {} })
  }

  // --- Thank You Sent ---

  private async thankYous(): Promise<boolean> {
    // oldest first, so the newest are on the last page
    const head = await this.get('/thank-you-contributions?state=SENT&page=0&size=50')
    const pages = Number(head?.totalPages) || 1
    const items = list(pages > 1 ? await this.get(`/thank-you-contributions?state=SENT&page=${pages - 1}&size=50`) : head)
    let changed = false
    for (const k of items) {
      const id = String(k?.id ?? '')
      if (!this.fresh(`thanks:${id}`)) continue
      changed = true
      if (!this.state.synced) continue
      // the contribution only carries the buyer's real name: show the username from their order instead
      let who: string | undefined
      if (k.orderId) {
        try { who = text((await this.get(`/order/${encodeURIComponent(k.orderId)}`))?.username) } catch { /* not an order */ }
      }
      const products: any[] = Array.isArray(k.products) ? k.products : []
      this.emitThanks(who, products.map((x) => x?.title), { id: `fw-thx-${id}`, ts: Date.now() })
    }
    return changed
  }

  private emitThanks(who: string | undefined, products: unknown[], card: Card): void {
    const what = productList(products)
    this.emit({ ...card, type: 'other', text: 'You sent a thank-you to', subject: plainNote(who) ?? 'a supporter', details: what ? { For: what } : {} })
  }
}
