import type { AlertContext } from './integrations/alerts'
import type { Connector, ConnectorContext } from './platforms/connector'
import { eventToMessage } from '../shared/events'
import { MAX_EVENTS, MAX_MESSAGES } from '../shared/app-config'
import { plainText, serializeFor } from '../shared/parts'
import { spamReasons } from '../shared/spam'
import type {
  ActionResult, AlertSource, ChannelStats, ChatMessage, CommandOutcome, PinnedMessage, PlatformUsers, RaidInfo, SharedChat, UserCard, UserEntry, UserGroups, UserProfile, UsersInfo, ConnectionState, Emote, HubBatch, HypeTrain, IntegrationState, ModerationRequest, Platform, SendResult, SevenTvLook, StreamEvent
} from '../shared/types'
import { PLATFORMS } from '../shared/types'
import { isReloginNotice, reloginDone } from '../shared/relogin'
import { log } from './log'
import { PinataTracker } from './pinata'
import { badgesFor, type ViewerBook } from './viewers'
import { SevenTvCosmetics } from './emotes/seventv-cosmetics'
import { message } from './net'
import { store } from './store'
import { youtubeExpired } from '../shared/app-config'
import { bombFor, foldGifts, idsOf, singlesOf, withGifts } from './gifts'

const FLUSH_MS = 60

// Twitch and SE/SL can both report the same sub.

const TWIN_MS = 120000

// without a Bits cost to compare, only a cheer this close counts

const NO_COST_MS = 15_000

const sameKind = (t: string): string => (t === 'bits' ? 'cheer' : t)

/** older events only have "100 bits" in `amount` */

const bitsOf = (e: StreamEvent): number | undefined => {
  if (e.bits != null) return e.bits
  const m = /^(\d+)\s*bits\b/i.exec(e.amount ?? '')
  return m ? Number(m[1]) : undefined
}

/** SE and SL call a Power-up a plain cheer */

const isPowerUpsCheer = (powerUp: StreamEvent, cheer: StreamEvent): boolean => {
  if (!cheer.source || powerUp.source || powerUp.type !== 'powerup' || sameKind(cheer.type) !== 'cheer') return false
  const cost = bitsOf(powerUp)
  return cost != null ? cost === bitsOf(cheer) : Math.abs(powerUp.ts - cheer.ts) < NO_COST_MS
}

/** The same thing from two sources, never twice from one. */

function twins(o: StreamEvent, e: StreamEvent): boolean {

  // BMC and tests have no second source

  if ((o.source ?? '') === (e.source ?? '') || o.source === 'buymeacoffee' || e.source === 'buymeacoffee' || o.test || e.test) return false
  if (o.platform !== e.platform || Math.abs(o.ts - e.ts) >= TWIN_MS) return false
  if (sameKind(o.type) !== sameKind(e.type) && !isPowerUpsCheer(o, e) && !isPowerUpsCheer(e, o)) return false
  const a = o.actor?.toLowerCase()
  const b = e.actor?.toLowerCase()

  // no name to compare, so go by kind and wording

  if (!a && !b) return o.type === e.type && o.text.toLowerCase() === e.text.toLowerCase()
  return !!a && a === b
}

/** One source can report a thing twice too, with other ids and times a few seconds apart. */

function sameReport(o: StreamEvent, e: StreamEvent): boolean {
  if (o.type !== e.type || o.test || e.test || o.platform !== e.platform || (o.source ?? '') !== (e.source ?? '')) return false
  if (e.type === 'follow') return !!o.actor && o.actor.toLowerCase() === e.actor?.toLowerCase() && Math.abs(o.ts - e.ts) < 2000
  if (e.type === 'stream') return o.text === e.text && Math.abs(o.ts - e.ts) < 3 * 60_000
  return false
}

// tight, because two real gift bombs can be minutes apart

const SAME_MS = 90_000

interface Recorder {
  add(m: ChatMessage): void
  deleted(id: string): void
  purged(platform: Platform, userId?: string): void
  messagesBy?(platform: Platform, userId: string): { messages: ChatMessage[]; streams: Set<string>; total: number }
  sessions?(): { id: string }[]
}

/** Updates go out in batches, so a busy chat doesn't redraw on every message. */

export class Hub {
  private connectors = new Map<Platform, Connector>()
  private statuses = new Map<Platform, ConnectionState>()
  private integrations = new Map<AlertSource, IntegrationState>()
  private messages: ChatMessage[] = []
  private events: StreamEvent[] = []
  private pronouns: Record<string, string> = {}
  private cosmetics: Record<string, SevenTvLook> = {}
  private seventv = new SevenTvCosmetics((key, look) => this.setCosmetic(key, look))
  private hype: HypeTrain | null = null

  // Twitch sends Piñatas as a kind of Hype Train

  private pinata = new PinataTracker((p) => {
    this.pending.pinata = p
    this.schedule()
  })
  private pinned: PinnedMessage | null = null
  private raid: RaidInfo | null = null
  private sharedChat: SharedChat | null = null
  private pending: HubBatch = emptyBatch()
  private timer: ReturnType<typeof setTimeout> | null = null
  private sendBatch: ((batch: HubBatch) => void) | null = null
  private eventIds = new Set<string>()

  // for the Users list when a platform doesn't give us one

  private seen = new Map<Platform, Map<string, { entry: UserEntry; role: keyof UserGroups }>>()
  private recorder: Recorder | null = null
  private viewers: ViewerBook | null = null
  private removed = new Set<string>()
  private persistRemoved: ((ids: string[]) => void) | null = null
  private persist: ((events: StreamEvent[]) => void) | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null

  private setCosmetic(key: string, look: SevenTvLook): void {
    if (this.cosmetics[key] === look) return
    this.cosmetics[key] = look
    this.pending.cosmetics = { ...this.pending.cosmetics, [key]: look }
    this.schedule()
  }

  register(connector: Connector): void {
    this.connectors.set(connector.platform, connector)
  }

  attach(send: (batch: HubBatch) => void): void {
    this.sendBatch = send
  }

  /** before the window opens */

  restoreEvents(events: StreamEvent[], persist: (events: StreamEvent[]) => void): void {
    this.persist = persist

    // older saves can have doubles and loose gifts

    const sorted = foldGifts([...events].filter((e) => !youtubeExpired(e)).sort((a, b) => a.ts - b.ts))
      .filter((e, i, all) => !all.slice(Math.max(0, i - 50), i).some((o) => sameReport(o, e)))
    const own = sorted.filter((e) => !e.source)
    const isServiceCopy = (e: StreamEvent): boolean => !!e.source && e.source !== 'buymeacoffee' && own.some((o) => twins(o, e))
    this.events = sorted.filter((e) => !isServiceCopy(e)).slice(-MAX_EVENTS)
    this.eventIds = new Set(idsOf(this.events))

    // remember these, or the service's history brings them back

    for (const e of sorted) if (isServiceCopy(e)) this.removed.add(e.id)
  }

  /** or a history reload brings them back */

  restoreRemoved(ids: string[], persist: (ids: string[]) => void): void {
    const before = this.removed.size
    this.removed = new Set([...ids, ...this.removed])
    this.persistRemoved = persist
    if (this.removed.size > ids.length || before) persist([...this.removed])
    this.events = this.events.filter((e) => !this.removed.has(e.id))
    this.eventIds = new Set(idsOf(this.events))
  }

  removeEvents(ids: string[]): void {
    const gone = new Set(ids.filter((id) => typeof id === 'string'))
    if (!gone.size) return

    // tests are never saved

    const tests = new Set(this.events.filter((e) => e.test).map((e) => e.id))

    // take the singles along, or the history lists them again

    for (const e of this.events) if (gone.has(e.id)) for (const g of e.gifts ?? []) gone.add(g.id)
    for (const id of gone) {
      if (!tests.has(id)) this.removed.add(id)
      this.eventIds.delete(id)
    }
    this.events = this.events.filter((e) => !gone.has(e.id))
    this.persistRemoved?.([...this.removed])
    this.persistSoon()
  }

  private persistSoon(): void {
    if (!this.persist) return
    this.persistTimer ??= setTimeout(() => {
      this.persistTimer = null

      // the app can stay open for days, YouTube events still have to go

      this.persist?.(this.events.filter((e) => !youtubeExpired(e)))
    }, 3000)
  }

  /** YouTube's 30 days, even if the app never closes */

  expireYoutube(): void {
    if (!this.events.some((e) => youtubeExpired(e))) return
    this.events = this.events.filter((e) => !youtubeExpired(e))
    this.eventIds = new Set(idsOf(this.events))
    this.persistSoon()
  }

  record(recorder: Recorder): void {
    this.recorder = recorder
  }

  remember(viewers: ViewerBook): void {
    this.viewers = viewers
  }

  clearMessages(): void {
    this.messages = []
  }

  /** Not marked as removed, so logging in again can show the history. */

  forget(platform: Platform): void {
    this.messages = this.messages.filter((m) => m.platform !== platform)
    this.events = this.events.filter((e) => e.platform !== platform || e.source)
    this.eventIds = new Set(idsOf(this.events))
    this.seen.delete(platform)
    this.pending.messages = this.pending.messages.filter((m) => m.platform !== platform)
    this.pending.events = this.pending.events.filter((e) => e.platform !== platform || e.source)
    this.pending.forgotten = [...(this.pending.forgotten ?? []), platform]
    this.persistSoon()
    this.schedule()
  }

  private noteChatter(m: ChatMessage): void {
    if (m.kind === 'event' || m.kind === 'system' || !m.author.id) return
    let list = this.seen.get(m.platform)
    if (!list) this.seen.set(m.platform, (list = new Map()))
    const a = m.author
    const role: keyof UserGroups = a.isBroadcaster ? 'broadcaster' : a.isMod ? 'moderators' : a.isVip ? 'vips' : a.isMember ? 'members' : 'users'
    list.delete(a.id)
    list.set(a.id, { entry: { id: a.id, name: a.name, login: a.login, color: a.color }, role })
    if (list.size > 5000) list.delete(list.keys().next().value!)
  }

  async userCard(platform: Platform, user: UserEntry): Promise<UserCard> {
    const c = this.connectors.get(platform)
    const profile: UserProfile = c?.profile ? await c.profile(user).catch((): UserProfile => ({})) : {}
    const live = this.messages.filter((m) => m.platform === platform && m.author.id === user.id && m.kind !== 'event' && m.kind !== 'system' && !m.divider && !m.held)
    const saved = this.recorder?.messagesBy?.(platform, user.id)

    // this stream is in the log file too

    const seen = new Set<string>()
    const all = [...(saved?.messages ?? []), ...live].filter((m) => !seen.has(m.id) && seen.add(m.id)).sort((a, b) => b.ts - a.ts)
    const ofStreams = Math.max(1, this.recorder?.sessions?.().length ?? 0)
    const name = user.name.toLowerCase()
    const mod = this.events.filter((e) => e.platform === platform && e.type === 'moderation' && e.text.toLowerCase().endsWith(` ${name}`))
    const latest = all[0]?.author
    const own = all.filter((m) => !m.shared && m.author.badges.length)

    // their newest message shows what they wear now

    const worn = (all.find((m) => !m.shared)?.author.badges ?? [])
    const badges = badgesFor(worn, [...own.flatMap((m) => m.author.badges), ...(this.viewers?.badges(user.id) ?? [])])
    return {
      platform, id: user.id, name: latest?.name ?? user.name, login: user.login ?? latest?.login, color: user.color ?? latest?.color,
      ...(platform === 'twitch' ? { gifted: this.viewers?.giftedBy(user.id, [user.login ?? latest?.login, latest?.name ?? user.name], [...badges.now, ...badges.before]) ?? null } : {}),
      ...profile,
      badges,
      messages: all.slice(0, 1000),
      total: all.length,
      firstSeen: all.at(-1)?.ts,
      streams: Math.max(saved?.streams.size ?? 0, live.length ? 1 : 0),
      ofStreams,
      deleted: all.filter((m) => m.deleted).length,
      timeouts: mod.filter((e) => /timed out/i.test(e.text)).length,
      bans: mod.filter((e) => /\bbanned\b/i.test(e.text)).length
    }
  }

  async stats(platform: Platform): Promise<ChannelStats | null> {
    const c = this.connectors.get(platform)
    return c?.stats ? c.stats().catch(() => null) : null
  }

  /** whoever has talked, if the platform has no list */

  async users(platform: Platform): Promise<PlatformUsers> {
    const seen = this.seen.get(platform) ?? new Map<string, { entry: UserEntry; role: keyof UserGroups }>()
    const groups: UserGroups = { broadcaster: [], moderators: [], vips: [], members: [], users: [] }
    for (const { entry, role } of seen.values()) groups[role].push(entry)
    const c = this.connectors.get(platform)
    const offline: UsersInfo = { live: false }
    const info: UsersInfo = c?.users ? await c.users().catch(() => offline) : offline
    if (info.groups) {

      // the colour we saw in chat

      for (const g of Object.values(info.groups) as UserEntry[][]) for (const u of g) u.color ??= seen.get(u.id)?.entry.color
    }
    const sort = (g: UserGroups): UserGroups => {
      const out = { ...g }
      for (const k of Object.keys(out) as (keyof UserGroups)[]) out[k] = [...out[k]].sort((a, b) => a.name.localeCompare(b.name))
      return out
    }
    return { platform, ...info, source: info.groups ? 'chatters' : 'chat', groups: sort(info.groups ?? groups), updatedAt: Date.now() }
  }

  private addMessage(m: ChatMessage): void {
    this.markSpam(m)

    // none of these belong in the log

    if (!m.held && m.kind !== 'system' && !m.event?.test) {
      this.noteChatter(m)
      this.recorder?.add(m)

      // a partner's badges are from their own channel

      if (m.platform === 'twitch' && !m.event && !m.history && !m.shared) this.viewers?.wore(m.author.id, m.author.badges)
    }
    if ((m.kind === 'chat' || m.kind === 'action' || m.kind === 'highlight' || m.kind === 'paid' || m.kind === 'cheer') && store.settings.emoteProviders.seventv) this.seventv.request(m.platform, m.author.id)
    this.messages.push(m)
    if (this.messages.length > MAX_MESSAGES) this.messages.splice(0, this.messages.length - MAX_MESSAGES)
    this.pending.messages.push(m)
    this.schedule()
  }

  /** Twitch's own warning wins. */

  private markSpam(m: ChatMessage): void {
    if (!store.settings.spamWarnings || m.flag || m.history || (m.kind !== 'chat' && m.kind !== 'action')) return
    const a = m.author
    if (a.isBroadcaster || a.isMod || a.isVip) return
    const notes = spamReasons(plainText(m.parts))
    if (notes) m.flag = { kind: 'spam', label: 'Looks like spam', notes }
  }

  /** a new object, or React won't notice */

  private patchMessage(id: string, change: (m: ChatMessage) => Partial<ChatMessage>): boolean {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].id !== id) continue
      const next = { ...this.messages[i], ...change(this.messages[i]) }
      this.messages[i] = next
      ;(this.pending.updated ??= []).push(next)
      this.schedule()
      return true
    }
    return false
  }

  private twinOf(e: StreamEvent): StreamEvent | undefined {
    for (let i = this.events.length - 1, n = 0; i >= 0 && n < 800; i--, n++) {
      if (twins(this.events[i], e)) return this.events[i]
    }
    return undefined
  }

  /** The platform's report replaces SE's or SL's, without a second pop-up. */

  private replaceEvent(old: StreamEvent, e: StreamEvent): void {
    const next: StreamEvent = { ...withGifts(e, old.gifts ?? []), history: old.history || e.history || undefined, replaces: old.id }
    this.events = this.events.map((x) => (x === old ? next : x))
    this.eventIds.add(next.id)
    this.removed.add(old.id)
    this.persistRemoved?.([...this.removed])
    ;(this.pending.replacedEvents ??= []).push(next)
    this.patchMessage(`event:${old.id}`, () => ({ event: next }))
    this.persistSoon()
    this.schedule()
  }

  /** Streamlabs lists live events again under other ids. */

  private seenBefore(e: StreamEvent): boolean {
    if (e.type === 'follow' || e.type === 'stream') {
      for (let i = this.events.length - 1, n = 0; i >= 0 && n < 800; i--, n++) if (sameReport(this.events[i], e)) return true
    }
    if (!e.history || !e.source || e.source === 'buymeacoffee') return false
    const key = `${e.type}|${e.actor?.toLowerCase() ?? ''}|${e.text}|${e.amount ?? ''}`
    for (let i = this.events.length - 1, n = 0; i >= 0 && n < 800; i--, n++) {
      const o = this.events[i]
      if (o.source === e.source && !o.test && Math.abs(o.ts - e.ts) < SAME_MS && `${o.type}|${o.actor?.toLowerCase() ?? ''}|${o.text}|${o.amount ?? ''}` === key) return true
    }
    return false
  }

  /** their ids count as seen */

  private addGifts(bomb: StreamEvent, singles: StreamEvent[]): void {
    for (const s of singles) this.eventIds.add(s.id)
    const next = withGifts(bomb, singles)
    if (next === bomb) return
    this.events = this.events.map((x) => (x === bomb ? next : x))

    // not sent yet, so swap it here

    const i = this.pending.events.findIndex((x) => x.id === bomb.id)
    if (i >= 0) this.pending.events[i] = next
    else this.pending.updatedEvents = [...(this.pending.updatedEvents ?? []).filter((x) => x.id !== next.id), next]
    this.patchMessage(`event:${bomb.id}`, () => ({ event: next }))
    this.persistSoon()
    this.schedule()
  }

  private takeSingles(bomb: StreamEvent): StreamEvent[] {
    const taken = singlesOf(this.events.slice(-800), bomb)
    if (!taken.length) return []
    const gone = new Set(taken.map((t) => t.id))
    this.events = this.events.filter((x) => !gone.has(x.id))
    this.pending.events = this.pending.events.filter((x) => !gone.has(x.id))
    this.pending.foldedEvents = [...(this.pending.foldedEvents ?? []), ...gone]
    return taken
  }

  private addEvent(e: StreamEvent): void {
    if (this.eventIds.has(e.id) || this.removed.has(e.id) || youtubeExpired(e) || this.seenBefore(e)) return
    const bomb = bombFor(this.events, e)
    if (bomb && !this.removed.has(bomb.id)) return this.addGifts(bomb, [e])
    const taken = this.takeSingles(e)
    const twin = this.twinOf(e)
    if (twin) {

      // the platform's own report wins

      if (!e.source && twin.source && !this.removed.has(twin.id)) this.replaceEvent(twin, withGifts(e, taken))
      else this.addGifts(twin, taken)
      return
    }
    e = withGifts(e, taken)
    this.eventIds.add(e.id)

    // new stream, new list of chatters

    if (e.type === 'stream' && !e.history && /went live/i.test(e.text)) this.seen.delete(e.platform)
    this.events.push(e)
    if (this.events.length > MAX_EVENTS) for (const id of idsOf(this.events.splice(0, this.events.length - MAX_EVENTS))) this.eventIds.delete(id)
    this.persistSoon()
    this.pending.events.push(e)
    this.schedule()
    const card = eventToMessage(e)
    if (card) this.addMessage(card)
    this.pinata.event(e)
  }

  testEvent(e: StreamEvent): void {
    this.addEvent({ ...e, test: true })
  }

  alertContext(source: AlertSource): AlertContext {
    return {
      event: (e) => this.addEvent(e),
      status: (s) => {
        const state = { source, ...s }
        const before = this.integrations.get(source)
        if (before?.status !== state.status || before?.detail !== state.detail) log(source, `${state.status}${state.detail ? `: ${state.detail}` : ''}`)
        this.integrations.set(source, state)
        this.pending.integrations = [...(this.pending.integrations ?? []).filter((x) => x.source !== source), state]
        this.schedule()
      },
      home: () => {
        const live = (p: Platform): boolean => ['connected', 'waiting', 'reconnecting'].includes(this.statuses.get(p)?.status ?? '')
        return PLATFORMS.find(live) ?? 'twitch'
      }
    }
  }

  context(platform: Platform): ConnectorContext {
    return {
      message: (m) => this.addMessage(m),
      patch: (id, change) => this.patchMessage(id, change),
      event: (e) => this.addEvent(e),
      deleted: (id) => {
        this.recorder?.deleted(id)

        // a new object, the UI only redraws the row for that

        this.messages = this.messages.map((m) => (m.id === id && !m.deleted ? { ...m, deleted: true } : m))
        this.pending.deleted.push(id)
        this.schedule()
      },
      purged: (userId) => {
        this.recorder?.purged(platform, userId)
        this.messages = this.messages.map((m) => (m.platform === platform && (!userId || m.author.id === userId) && !m.deleted ? { ...m, deleted: true } : m))
        this.pending.purged.push({ platform, userId })
        this.schedule()
      },
      cosmetic: (userId, look) => this.setCosmetic(`${platform}:${userId}`, look),
      hype: (train) => {
        if (this.pinata.train(train)) return
        this.hype = train
        this.pending.hype = train
        this.schedule()
      },
      pinned: (p) => {
        this.pinned = p
        this.pending.pinned = p
        this.schedule()
      },
      raid: (r) => {
        this.raid = r
        this.pending.raid = r
        this.schedule()
      },
      sharedChat: (s) => {
        this.sharedChat = s
        this.pending.sharedChat = s
        this.schedule()
      },
      channelIs: (id) => this.viewers?.open(id),
      giftTotal: (u, total, count) => this.viewers?.gifted(u.id, total, count, u.name),
      selfRedeem: () => {
        this.pending.selfRedeem = Date.now()
        this.schedule()
      },
      actionsChanged: () => {
        this.pending.actionsChanged = [...new Set([...(this.pending.actionsChanged ?? []), platform])]
        this.schedule()
      },
      pronoun: (login, label) => {
        this.pronouns[login] = label
        this.pending.pronouns[login] = label
        this.schedule()
      },
      status: (s) => {
        const state = { platform, ...s }
        const before = this.statuses.get(platform)
        if (before?.status !== state.status || before?.detail !== state.detail) log(platform, `${state.status}${state.detail ? `: ${state.detail}` : ''}`)
        this.statuses.set(platform, state)

        // logged in again, so the notices can go

        if (reloginDone(state)) this.messages = this.messages.filter((m) => !(m.platform === platform && isReloginNotice(m)))
        this.pending.statuses.push(state)
        this.schedule()
      }
    }
  }

  private schedule(): void {
    this.timer ??= setTimeout(() => {
      this.timer = null
      const batch = this.pending
      this.pending = emptyBatch()
      this.sendBatch?.(batch)
    }, FLUSH_MS)
  }

  /** Copies, because React shares this page and would show later messages twice. */

  snapshot() {
    return {
      statuses: PLATFORMS.map((p) => this.statuses.get(p) ?? ({ platform: p, status: 'disabled' } as ConnectionState)),
      messages: [...this.messages],
      events: [...this.events],
      pronouns: { ...this.pronouns },
      cosmetics: { ...this.cosmetics },
      hype: this.hype,
      pinata: this.pinata.state,
      integrations: [...this.integrations.values()],
      pinned: this.pinned,
      raid: this.raid,
      sharedChat: this.sharedChat
    }
  }

  get(platform: Platform): Connector {
    const c = this.connectors.get(platform)
    if (!c) throw new Error(`${platform} is not available.`)
    return c
  }

  async startAll(): Promise<void> {
    await Promise.all([...this.connectors.values()].map((c) => c.start().catch((err) => {

      // needs-login already says it better

      if (this.statuses.get(c.platform)?.status === 'needs-login') return
      this.context(c.platform).status({ status: 'error', detail: message(err) })
    })))
  }

  async refreshEmotes(): Promise<void> {
    await Promise.allSettled([...this.connectors.values()].map((c) => c.refreshEmotes()))
  }

  async stopAll(): Promise<void> {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persist?.(this.events)
    await Promise.allSettled([...this.connectors.values()].map((c) => c.stop()))
  }

  /** one platform failing doesn't stop the others */

  async send(targets: Platform[], text: string, replyTo?: { platform: Platform; messageId: string }): Promise<SendResult[]> {
    return Promise.all(targets.map(async (platform): Promise<SendResult> => {
      try {
        const c = this.get(platform)
        const emotes = platform === 'kick' ? await c.emotes().catch((): Emote[] => []) : []
        await c.send(serializeFor(platform, text, emotes), replyTo?.platform === platform ? replyTo.messageId : undefined)
        return { platform, ok: true }
      } catch (err) {
        return { platform, ok: false, error: message(err) }
      }
    }))
  }

  async twitchCommand(text: string): Promise<CommandOutcome> {
    const c = this.connectors.get('twitch')
    if (!c?.command) return { ok: false, message: 'Log in to Twitch to use Twitch commands.' }
    try {
      return (await c.command(text)) ?? { ok: false, message: `Unknown command: ${text.split(/\s+/)[0]}. Click the / button to see the list.` }
    } catch (err) {
      const m = message(err)
      return { ok: false, message: /scope|permission|unauthorized/i.test(m) ? `${m} Log in to Twitch again so the app gets the newer permissions.` : m }
    }
  }

  async moderate(platform: Platform, req: ModerationRequest): Promise<ActionResult> {
    try {

      // Kick only has whole minutes. A short timeout means "clear their messages", so do that.

      if (platform === 'kick' && req.kind === 'timeout' && req.seconds < 60) {
        const theirs = this.messages.filter((m) => m.platform === 'kick' && m.author.id === req.userId && m.kind !== 'event' && !m.deleted).slice(-50)
        const c = this.get(platform)
        let done = 0
        for (const m of theirs) if ((await c.moderate({ kind: 'delete', messageId: m.id }).catch(() => ({ ok: false }))).ok) done++
        return { ok: done > 0 || theirs.length === 0, message: theirs.length ? `Deleted ${done} message${done === 1 ? '' : 's'} from ${req.userName} on Kick.` : `${req.userName} has no messages to clear.` }
      }
      return await this.get(platform).moderate(req)
    } catch (err) {
      return { ok: false, message: message(err) }
    }
  }

  async automod(messageId: string, allow: boolean): Promise<ActionResult> {
    const c = this.connectors.get('twitch')
    if (!c?.automod) return { ok: false, message: 'Log in to Twitch to review held messages.' }
    try {
      return await c.automod(messageId, allow)
    } catch (err) {
      return { ok: false, message: message(err) }
    }
  }

  async runAction(platform: Platform, actionId: string, args: Record<string, string>): Promise<ActionResult> {
    try {
      return await this.get(platform).runAction(actionId, args)
    } catch (err) {
      return { ok: false, message: message(err) }
    }
  }
}

function emptyBatch(): HubBatch {
  return { messages: [], events: [], deleted: [], purged: [], statuses: [], pronouns: {} }
}
