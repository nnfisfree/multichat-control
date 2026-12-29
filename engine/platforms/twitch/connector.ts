import type { EmoteLookup } from '../../../shared/parts'
import type { ActionDef, ActionResult, Badge, ChannelStats, ChatMessage, HypeTrain, PinataRewards, RaidInfo, SharedChat, Emote, LinkPreview, MessageFlag, ModerationRequest, CommandOutcome, StreamEvent, UserEntry, UserGroups, UserProfile, UsersInfo } from '../../../shared/types'
import { core, onDeviceCode } from '../../core'
import { loadEmoteCache, saveEmoteCache } from '../../emotes/cache'
import { loadTwitchExtras, toLookup } from '../../emotes/third-party'
import { log } from '../../log'
import { api, HttpError, message } from '../../net'
import { twitchClipPreview } from '../../previews'
import { Pronouns } from '../../pronouns'
import { store } from '../../store'
import type { Connector, ConnectorContext } from '../connector'
import { buildActions, runTwitchAction } from './actions'
import { runTwitchCommand } from './commands'
import { buildEmoteList, fetchOwners, learnPinataEmotes, pinataRewards, smallAvatar, type LearnedEmotes } from './emotes'
import { EventSub } from './eventsub'
import { SharedChats } from './shared-chat'
import { heldMessage, heldRowId, heldStatus, suspiciousFlag, suspiciousMessage } from './moderation'
import { asPartner, badgeTitle, chatMessage, customPowerUp, eventFromSub, fromPartner, hypeTrain, logTrain, notification, type CheerMap } from './normalize'

const HELIX = 'https://api.twitch.tv/helix'
// a channel-points reward (custom or Twitch's own) or a custom Power-up; Bits Power-ups come as
// channel.bits.use
const SELF_REDEEMS = new Set(['channel.channel_points_custom_reward_redemption.add', 'channel.channel_points_automatic_reward_redemption.add', 'channel.custom_power_up_redemption.add'])
// the app may write to emote-cache/, and nothing clears it
const PINATA_EMOTES_FILE = 'emote-cache/pinata-emotes.json'
// Scopes for AutoMod holds and suspicious-user warnings. Older logins won't have them.
const MOD_SCOPES = ['moderator:manage:automod', 'moderator:read:suspicious_users']
// How long a suspicious-user warning waits for the matching chat message before showing it on its own.
const SUSPICIOUS_WAIT_MS = 3000
// A custom Power-up also sends a Bits event, ~100-200 ms after the Power-up event. How long a Bits
// event waits for its Power-up (in case they ever come the other way round) before it counts as a cheer.
const POWER_UP_PAIR_MS = 1500
// How long a custom Power-up waits for its Bits event. With a known cost only the same amount pairs,
// so it can wait; without one any amount would, so it only gets the same short window as above.
const POWER_UP_WAIT_MS = 10_000

/**
 * Drops the entries `keep` rejects from `key`'s list, takes out the first one `pick` accepts (if
 * given) and returns it. An emptied list leaves the map.
 */
function takeFrom<T>(map: Map<string, T[]>, key: string, keep: (x: T) => boolean, pick?: (x: T) => boolean): T | undefined {
  const list = (map.get(key) ?? []).filter(keep)
  const i = pick ? list.findIndex(pick) : -1
  const taken = i >= 0 ? list.splice(i, 1)[0] : undefined
  if (list.length) map.set(key, list)
  else map.delete(key)
  return taken
}
// Twitch wants apps to validate tokens hourly; a bit under an hour to be safe.
const CHECK_MS = 55 * 60 * 1000

export interface Helix {
  (method: string, path: string, query?: Record<string, string | undefined>, body?: unknown): Promise<any>
}

// Token validation. Rust injects the token and refreshes it if needed.
const validate = (): Promise<{ login: string; user_id: string; scopes: string[]; expires_in: number }> =>
  api('twitch', 'GET', 'https://id.twitch.tv/oauth2/validate')

export class TwitchConnector implements Connector {
  readonly platform = 'twitch' as const
  private loggedIn = false
  private userId = ''
  private login_ = ''
  private displayName = ''
  private mentions: string[] = []
  private sub: EventSub | null = null
  private badges = new Map<string, Badge>()
  private third: EmoteLookup = new Map()
  private emoteCache: Emote[] | null = null
  private emoteLoad: Promise<Emote[]> | null = null
  private thirdList: Emote[] = []
  private avatar = ''
  private manageable = new Set<string>()
  private loginRun = 0
  private pronouns: Pronouns
  private cheers: CheerMap = new Map()
  private hypeLevel = 0
  // the train on screen right now, so a Piñata can get its reward emotes once they're looked up
  private train: HypeTrain | null = null
  private rewards: PinataRewards | undefined
  // FeelingGoated / GloatGoat as seen in chat, kept in pinata-emotes.json (their ids aren't published)
  private learned: LearnedEmotes = {}
  private checkTimer: ReturnType<typeof setInterval> | null = null
  private pinTimer: ReturnType<typeof setInterval> | null = null
  private pinState = ''
  /** Set when the token is missing the mod scopes above. */
  private relogin: string | undefined
  // suspicious-user warnings waiting for their chat message to show up
  private suspicious = new Map<string, { flag: MessageFlag; timer: ReturnType<typeof setTimeout> }>()
  /** Message Effects waiting for their other half, by user + text (see pairEffect). */
  private effects = new Map<string, { messageId?: string; effectId?: string; at: number }>()
  private effectIds = new Set<string>()
  /** Bits events waiting to see if they belong to a custom Power-up, by user (see onBits). */
  private heldBits = new Map<string, { bits: number; timer: ReturnType<typeof setTimeout> }[]>()
  /** Custom Power-ups whose Bits event hasn't arrived yet, by user. */
  private customPowerUps = new Map<string, { bits?: number; at: number }[]>()

  private shared: SharedChats

  constructor(private ctx: ConnectorContext) {
    this.shared = new SharedChats((method, path, query) => this.helix(method, path, query), (s: SharedChat | null) => ctx.sharedChat?.(s))
    this.pronouns = new Pronouns((login, label) => ctx.pronoun(login, label))
  }

  channelLogin(): string | undefined {
    return this.login_ || undefined
  }

  /** Clip card for a clip link (any channel). Needs a Twitch login. */
  async clipPreview(slug: string): Promise<LinkPreview | null> {
    if (!this.loggedIn) return null
    const r = await this.helix('GET', '/clips', { id: slug })
    return twitchClipPreview(r?.data?.[0])
  }

  /** Rust found the token revoked or expired: stop and ask for a new login. */
  async loginEnded(): Promise<void> {
    if (!this.loggedIn) return
    this.loggedIn = false
    await this.stop()
    this.ctx.status({ status: 'needs-login', detail: 'Twitch ended this login. Please log in again.' })
  }

  /** The hourly validate Twitch requires. If it fails, Rust refreshes the token. */
  private async check(): Promise<void> {
    if (!this.loggedIn) return
    await validate().catch((err) => log('twitch', `login check failed: ${message(err)}`))
  }

  private helix: Helix = async (method, path, query, body) => {
    if (!this.loggedIn) throw new Error('Not logged in to Twitch.')
    const url = new URL(HELIX + path)
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v)
    return api('twitch', method, url.href, body)
  }

  async start(): Promise<void> {
    const state = await core.authState('twitch')
    if (!state.loggedIn) return this.ctx.status({ status: 'needs-login' })
    this.loggedIn = true
    this.ctx.status({ status: 'connecting' })
    const who = await validate()
    this.userId = who.user_id
    this.ctx.channelIs?.(who.user_id)
    // a fresh login might have the scopes the full chatter list needs
    this.chattersBlocked = false
    this.usersCache = null
    this.login_ = who.login
    const users = await this.helix('GET', '/users', { id: who.user_id })
    this.displayName = users.data?.[0]?.display_name ?? who.login
    this.mentions = [who.login, this.displayName]
    this.avatar = smallAvatar(users.data?.[0]?.profile_image_url)
    this.emoteCache = await loadEmoteCache(`twitch-${who.user_id}`)
    await Promise.all([this.loadBadges(), this.loadThirdParty(), this.loadManageable(), this.loadCheers()])
    this.learned = await core.readFile(PINATA_EMOTES_FILE).then((t) => (t ? JSON.parse(t) : {})).catch(() => ({}))
    void this.loadPinataRewards()
    // logins from before AutoMod support don't have these scopes
    const missing = MOD_SCOPES.filter((s) => !who.scopes?.includes(s))
    this.relogin = missing.length ? 'Log in to Twitch again to see messages AutoMod holds for review and warnings about suspicious users.' : undefined
    if (this.relogin) {
      log('twitch', `login lacks ${missing.join(', ')}`)
      this.ctx.message({ id: `relogin-${Date.now()}`, platform: 'twitch', ts: Date.now(), kind: 'system', author: { id: '', name: '', badges: [] }, parts: [{ type: 'text', text: this.relogin }] })
    }
    this.sub = new EventSub({
      onSession: (id) => this.subscribeAll(id),
      onNotification: (type, id, e) => this.onEvent(type, id, e),
      onState: (s, detail) => this.ctx.status({ status: s, account: this.displayName, channel: this.login_ || undefined, mentions: this.mentions, detail, relogin: this.relogin })
    })
    this.sub.start()
    if (this.checkTimer) clearInterval(this.checkTimer)
    this.checkTimer = setInterval(() => void this.check(), CHECK_MS)
    // There's no EventSub topic for pinned messages, so poll every 20s.
    if (this.pinTimer) clearInterval(this.pinTimer)
    this.pinTimer = setInterval(() => void this.refreshPin(), 20000)
    void this.refreshPin()
    // warm the emote list before the picker is first opened
    void this.refreshList()
    void this.loadHistory()
  }

  /**
   * Backfills Events with what Twitch keeps dates for: follows, streams, polls, predictions, Hype Trains. Subs,
   * gifts, Bits, raids and redemptions have no dated history.
   */
  private async loadHistory(): Promise<void> {
    const b = this.userId
    const get = (path: string, q: Record<string, string>): Promise<any[]> => this.helix('GET', path, q).then((r) => r?.data ?? [], () => [])
    const [follows, videos, polls, predictions, hype] = await Promise.all([
      get('/channels/followers', { broadcaster_id: b, first: '50' }),
      get('/videos', { user_id: b, type: 'archive', first: '20' }),
      get('/polls', { broadcaster_id: b, first: '20' }),
      get('/predictions', { broadcaster_id: b, first: '20' }),
      get('/hypetrain/status', { broadcaster_id: b })
    ])
    const add = (e: Omit<StreamEvent, 'platform' | 'history' | 'details'> & { details?: Record<string, string> }): void => {
      if (Number.isFinite(e.ts) && e.ts > 0) this.ctx.event({ details: {}, ...e, platform: 'twitch', history: true })
    }
    for (const f of follows) {
      const ts = Date.parse(f.followed_at)
      add({ id: `follow-${f.user_id}-${ts}`, ts, type: 'follow', actor: f.user_name, text: 'followed' })
    }
    for (const v of videos) {
      const start = Date.parse(v.created_at)
      add({ id: `stream-${v.stream_id ?? v.id}-on`, ts: start, type: 'stream', text: 'Stream went live', subject: v.title || undefined })
      const secs = durationSeconds(v.duration)
      // the VOD of a stream that's still running has no end yet
      if (secs && start + secs * 1000 < Date.now() - 5 * 60000) {
        add({ id: `stream-${v.stream_id ?? v.id}-off`, ts: start + secs * 1000, type: 'stream', text: 'Stream went offline', details: { Length: v.duration, Views: String(v.view_count ?? '') } })
      }
    }
    for (const p of polls) {
      const done = p.status !== 'ACTIVE'
      add({
        id: `poll-${p.id}`, ts: Date.parse((done && p.ended_at) || p.started_at), type: 'poll', text: `Poll ${done ? 'ended' : 'started'}: ${p.title}`,
        details: Object.fromEntries((p.choices ?? []).map((c: any) => [c.title, `${c.votes ?? 0} votes`]))
      })
    }
    for (const p of predictions) {
      const winner = (p.outcomes ?? []).find((o: any) => o.id === p.winning_outcome_id)?.title
      const done = p.status === 'RESOLVED' || p.status === 'CANCELED'
      add({
        id: `prediction-${p.id}`, ts: Date.parse((done && p.ended_at) || p.locked_at || p.created_at), type: 'prediction',
        text: `Prediction ${p.status === 'CANCELED' ? 'canceled' : done ? 'ended' : 'started'}: ${p.title}`,
        details: { ...(winner ? { Winner: winner } : {}), ...Object.fromEntries((p.outcomes ?? []).map((o: any) => [o.title, `${o.users ?? 0} people, ${o.channel_points ?? 0} points`])) }
      })
    }
    const best = hype[0]?.all_time_high
    if (best?.achieved_at) {
      add({ id: `hype-record-${best.achieved_at}`, ts: Date.parse(best.achieved_at), type: 'hypetrain', text: 'Hype Train record reached', amount: `Level ${best.level}`, details: { Total: String(best.total ?? '') } })
    }
  }

  private chattersBlocked = false
  private usersCache: { at: number; info: UsersInfo } | null = null
  private roles: { at: number; mods: Set<string>; vips: Set<string> } | null = null

  // chat colour per user, cached 30 min. Empty string = they never picked one.
  private colors = new Map<string, { color: string; at: number }>()

  /** Fetches users' chosen name colours (Helix takes 100 ids per call). */
  private async paintNames(ids: string[]): Promise<void> {
    const stale = ids.filter((id) => (Date.now() - (this.colors.get(id)?.at ?? 0)) > 30 * 60000)
    for (let i = 0; i < stale.length; i += 100) {
      const batch = stale.slice(i, i + 100)
      const url = batch.map((id) => `user_id=${encodeURIComponent(id)}`).join('&')
      const r = await this.helix('GET', `/chat/color?${url}`).catch(() => null)
      for (const c of r?.data ?? []) this.colors.set(c.user_id, { color: c.color ?? '', at: Date.now() })
    }
  }

  /** Account age, follow/sub/ban state for the user card. */
  async profile(user: UserEntry): Promise<UserProfile> {
    const b = this.userId
    const id = user.id
    const first = (r: any): any => r?.data?.[0]
    const [u, follow, sub, ban, bits] = await Promise.all([
      this.helix('GET', '/users', { id }).then(first, () => null),
      this.helix('GET', '/channels/followers', { broadcaster_id: b, user_id: id }).then((r) => r, () => undefined),
      this.helix('GET', '/subscriptions', { broadcaster_id: b, user_id: id }).then((r) => r, () => undefined),
      this.helix('GET', '/moderation/banned', { broadcaster_id: b, user_id: id }).then((r) => r, () => undefined),
      // the "leaderboard" of one person: their all-time total here, or no rows at all
      this.helix('GET', '/bits/leaderboard', { count: '1', period: 'all', user_id: id })
        .then((r) => (Array.isArray(r?.data) ? Number(r.data.find((x: any) => x.user_id === id)?.score) || 0 : null), () => null)
    ])
    if (!this.roles || Date.now() - this.roles.at > 5 * 60000) await this.users().catch(() => null)
    const f = first(follow)
    const s = first(sub)
    const x = first(ban)
    const tier: Record<string, string> = { 1000: 'Tier 1', 2000: 'Tier 2', 3000: 'Tier 3' }
    return {
      avatar: u?.profile_image_url,
      createdAt: Date.parse(u?.created_at) || undefined,
      about: u?.description || undefined,
      bits,
      url: u?.login ? `https://www.twitch.tv/${u.login}` : undefined,
      // undefined = Twitch didn't say (e.g. missing scope), null = no
      followedAt: follow === undefined ? undefined : f ? Date.parse(f.followed_at) : null,
      sub: sub === undefined ? undefined : s ? { tier: tier[s.tier] ?? s.tier, gift: !!s.is_gift } : null,
      banned: ban === undefined ? undefined : x ? { until: x.expires_at ? Date.parse(x.expires_at) : undefined } : null,
      roles: [
        ...(id === b ? ['Broadcaster'] : []),
        ...(this.roles?.mods.has(id) ? ['Moderator'] : []),
        ...(this.roles?.vips.has(id) ? ['VIP'] : [])
      ]
    }
  }

  private async refreshPin(): Promise<void> {
    if (!this.userId) return
    const r = await this.helix('GET', '/chat/pins', { broadcaster_id: this.userId, moderator_id: this.userId }).catch(() => null)
    if (!r) return
    const p = r.data?.[0]
    const text = p ? (p.message?.text ?? p.text ?? (p.message?.fragments ?? []).map((f: any) => f.text).join('')) : ''
    const pinned = p ? { id: String(p.message_id ?? p.id), text, sender: p.sender_user_name ?? p.sender?.user_name ?? '', endsAt: p.ends_at ? Date.parse(p.ends_at) : undefined } : null
    const key = JSON.stringify(pinned)
    if (key === this.pinState) return
    this.pinState = key
    this.ctx.pinned?.(pinned)
  }

  // true while our own outgoing raid is counting down
  private raiding = false
  private raidEnd: ReturnType<typeof setTimeout> | undefined

  /**
   * Shows or clears the raid bar. During the countdown Twitch's own chat page is kept open off-screen
   * so "Raid Now" can click Twitch's button there. The API has no way to send a raid early.
   */
  private setRaid(r: RaidInfo | null): void {
    this.raiding = !!r
    this.ctx.raid?.(r)
    void core.raidPage(!!r, this.channelLogin()).catch(() => {})
    // fallback in case the "raid went out" notification never arrives
    clearTimeout(this.raidEnd)
    if (r) this.raidEnd = setTimeout(() => this.setRaid(null), Math.max(0, r.endsAt - Date.now()) + 30_000)
  }

  /** Slash commands typed in chat, done through Helix. */
  async command(text: string): Promise<CommandOutcome | null> {
    if (!this.userId) return { ok: false, message: 'Log in to Twitch to use Twitch commands.' }
    if (/^\/raidnow$/i.test(text.trim())) {
      if (!this.raiding) return { ok: false, message: 'No raid is counting down. Start one with /raid channel.' }
      const r = await core.raidNow(this.channelLogin())
      // the bar stays up until Twitch reports the raid
      return { ok: r.ok, message: r.message }
    }
    const send = async (message: string): Promise<string | undefined> => {
      const r = await this.helix('POST', '/chat/messages', undefined, { broadcaster_id: this.userId, sender_id: this.userId, message })
      const res = r?.data?.[0]
      if (res && !res.is_sent) throw new Error(res.drop_reason?.message ?? 'Twitch dropped the message.')
      return res?.message_id
    }
    const result = await runTwitchCommand(this.helix, this.userId, text, send)
    if (result?.pinned) setTimeout(() => void this.refreshPin(), 800)
    if (result && result.raid !== undefined) this.setRaid(result.raid)
    return result
  }

  /** Pages through a Helix list up to `limit` items. */
  private async all(path: string, query: Record<string, string>, limit: number): Promise<any[]> {
    const out: any[] = []
    let after: string | undefined
    do {
      const r = await this.helix('GET', path, { ...query, ...(after ? { after } : {}) })
      out.push(...(r?.data ?? []))
      after = r?.pagination?.cursor
    } while (after && out.length < limit)
    return out
  }

  /** Followers and subs. Non-affiliates can't have subs, so they just get no sub count. */
  async stats(): Promise<ChannelStats> {
    const b = this.userId
    if (!b) return {}
    const total = (r: any): number | undefined => (typeof r?.total === 'number' ? r.total : undefined)
    const [follows, subs] = await Promise.all([
      this.helix('GET', '/channels/followers', { broadcaster_id: b, first: '1' }).catch(() => null),
      this.helix('GET', '/subscriptions', { broadcaster_id: b, first: '1' }).catch(() => null)
    ])
    return { followers: total(follows), subscribers: total(subs) }
  }

  /**
   * Twitch's own chatter list (logged-in users only), grouped by role. Without the newer scopes it
   * returns needsRelogin instead of throwing.
   */
  async users(): Promise<UsersInfo> {
    if (!this.userId) return { live: false }
    if (this.usersCache && Date.now() - this.usersCache.at < 30000) return this.usersCache.info
    const b = this.userId
    const stream = (await this.helix('GET', '/streams', { user_id: b }).catch(() => null))?.data?.[0]
    const base: UsersInfo = { live: !!stream, viewers: stream?.viewer_count }
    if (this.chattersBlocked) return { ...base, needsRelogin: true }
    try {
      const chatters = await this.all('/chat/chatters', { broadcaster_id: b, moderator_id: b, first: '1000' }, 5000)
      if (!this.roles || Date.now() - this.roles.at > 5 * 60000) {
        const [mods, vips] = await Promise.all([
          this.all('/moderation/moderators', { broadcaster_id: b, first: '100' }, 1000).catch((): any[] => []),
          this.all('/channels/vips', { broadcaster_id: b, first: '100' }, 1000).catch((): any[] => [])
        ])
        this.roles = { at: Date.now(), mods: new Set(mods.map((m) => m.user_id)), vips: new Set(vips.map((v) => v.user_id)) }
      }
      const groups: UserGroups = { broadcaster: [], moderators: [], vips: [], members: [], users: [] }
      for (const c of chatters) {
        const entry: UserEntry = { id: c.user_id, name: c.user_name || c.user_login, login: c.user_login }
        const role: keyof UserGroups = c.user_id === b ? 'broadcaster' : this.roles.mods.has(c.user_id) ? 'moderators' : this.roles.vips.has(c.user_id) ? 'vips' : 'users'
        groups[role].push(entry)
      }
      await this.paintNames(chatters.map((c) => c.user_id))
      for (const g of Object.values(groups) as UserEntry[][]) for (const u of g) u.color = this.colors.get(u.id)?.color || undefined
      const info = { ...base, groups }
      this.usersCache = { at: Date.now(), info }
      return info
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        // asking again would just refresh the token for nothing until they log in again
        this.chattersBlocked = true
        return { ...base, needsRelogin: true }
      }
      return base
    }
  }

  async stop(): Promise<void> {
    this.loginRun++
    if (this.checkTimer) clearInterval(this.checkTimer)
    this.checkTimer = null
    if (this.pinTimer) clearInterval(this.pinTimer)
    this.pinTimer = null
    for (const w of this.suspicious.values()) clearTimeout(w.timer)
    this.suspicious.clear()
    for (const held of this.heldBits.values()) held.forEach((h) => clearTimeout(h.timer))
    this.heldBits.clear()
    this.customPowerUps.clear()
    this.sub?.stop()
    this.sub = null
    this.shared.end()
  }

  async login(): Promise<void> {
    const run = ++this.loginRun
    this.ctx.status({ status: 'authorizing' })
    // cancel a device-code login that's already waiting (user asked for a new code)
    await core.cancelLogin('twitch').catch(() => {})
    const unlisten = await onDeviceCode(({ service, code, url }) => {
      if (service !== 'twitch' || run !== this.loginRun) return
      this.ctx.status({ status: 'authorizing', device: { code, url } })
      void core.openUrl(url)
    })
    try {
      await core.login('twitch')
    } catch (err) {
      if (run === this.loginRun) this.ctx.status({ status: 'needs-login', detail: message(err) })
      throw err
    } finally {
      unlisten()
    }
    await this.stop()
    await this.start()
  }

  async logout(): Promise<void> {
    await this.stop()
    this.loggedIn = false
    this.userId = this.login_ = ''
    this.emoteCache = null
    await core.logout('twitch')
    this.ctx.status({ status: 'needs-login' })
  }

  private async loadBadges(): Promise<void> {
    const load = async (path: string, q?: Record<string, string>): Promise<void> => {
      const r = await this.helix('GET', path, q).catch(() => null)
      for (const set of r?.data ?? []) for (const v of set.versions ?? []) {
        this.badges.set(`${set.set_id}/${v.id}`, { id: set.set_id, title: badgeTitle(v.title || set.set_id), url: v.image_url_2x })
      }
    }
    await load('/chat/badges/global')
    await load('/chat/badges', { broadcaster_id: this.userId })
  }

  private thirdParty(): Promise<Emote[]> {
    return loadTwitchExtras(this.userId, store.settings.emoteProviders)
  }

  private async loadThirdParty(): Promise<void> {
    this.thirdList = await this.thirdParty()
    this.third = toLookup(this.thirdList)
  }

  private async loadCheers(): Promise<void> {
    const r = await this.helix('GET', '/bits/cheermotes', { broadcaster_id: this.userId }).catch(() => null)
    this.cheers = new Map((r?.data ?? []).map((c: any) => [
      c.prefix.toLowerCase(),
      [...c.tiers].sort((a: any, b: any) => a.min_bits - b.min_bits).map((t: any) => ({ minBits: t.min_bits, url: t.images?.dark?.animated?.['2'] ?? t.images?.dark?.static?.['2'] }))
    ]))
  }

  async refreshEmotes(): Promise<void> {
    this.emoteCache = null
    if (!this.loggedIn) return
    await this.loadThirdParty()
    await this.refreshList()
  }

  private async loadManageable(): Promise<void> {
    const r = await this.helix('GET', '/channel_points/custom_rewards', { broadcaster_id: this.userId, only_manageable_rewards: 'true' }).catch(() => null)
    this.manageable = new Set((r?.data ?? []).map((x: any) => x.id))
  }

  private async subscribeAll(sessionId: string): Promise<void> {
    const b = { broadcaster_user_id: this.userId }
    const chat = { ...b, user_id: this.userId }
    const mod = { ...b, moderator_user_id: this.userId }
    const subs: [string, string, Record<string, string>][] = [
      ['channel.chat.message', '1', chat], ['channel.chat.notification', '1', chat], ['channel.chat.message_delete', '1', chat],
      ['channel.chat.clear', '1', chat], ['channel.chat.clear_user_messages', '1', chat],
      ['channel.follow', '2', mod],
      ['channel.channel_points_custom_reward_redemption.add', '1', b],
      ['channel.channel_points_automatic_reward_redemption.add', '2', b],
      ['channel.custom_power_up_redemption.add', '1', b],
      ['channel.bits.use', '1', b],
      ['channel.raid', '1', { from_broadcaster_user_id: this.userId }],
      ['channel.ban', '1', b], ['channel.unban', '1', b],
      // only shoutouts given from this channel; ones other channels give us aren't our events
      ['channel.shoutout.create', '1', mod],
      ['channel.hype_train.begin', '2', b], ['channel.hype_train.progress', '2', b], ['channel.hype_train.end', '2', b],
      ['channel.poll.begin', '1', b], ['channel.poll.end', '1', b],
      ['channel.prediction.begin', '1', b], ['channel.prediction.lock', '1', b], ['channel.prediction.end', '1', b],
      ['channel.goal.begin', '1', b], ['channel.goal.end', '1', b],
      ['channel.ad_break.begin', '1', b],
      ['channel.shared_chat.begin', '1', b], ['channel.shared_chat.update', '1', b], ['channel.shared_chat.end', '1', b],
      ['stream.online', '1', b], ['stream.offline', '1', b],
      // AutoMod holds and suspicious users. We're the moderator here (as the broadcaster).
      ['automod.message.hold', '2', mod], ['automod.message.update', '2', mod],
      ['channel.suspicious_user.message', '1', mod],
      ['channel.channel_points_custom_reward.add', '1', b], ['channel.channel_points_custom_reward.update', '1', b], ['channel.channel_points_custom_reward.remove', '1', b]
    ]
    const results = await Promise.allSettled(subs.map(([type, version, condition]) =>
      this.helix('POST', '/eventsub/subscriptions', undefined, { type, version, condition, transport: { method: 'websocket', session_id: sessionId } })))
    // Some topics need affiliate. Only chat is essential, the rest can fail quietly.
    results.forEach((r, i) => {
      if (r.status === 'rejected') log('twitch', `${subs[i][0]}: ${message(r.reason)}`)
    })
    if (results[0].status === 'rejected') throw results[0].reason
    // one may be running already, or have changed while we were disconnected
    void this.shared.load({ id: this.userId, name: this.displayName, avatar: this.avatar })
  }

  /**
   * A Message Effect arrives as a chat message and a Bits event, in either order; only the Bits event names it.
   * The first waits 30 s for the other. Returns the id, or patches the message if it's already in chat.
   */
  private pairEffect(user: string, text: string, half: { messageId?: string; effectId?: string }): string | undefined {
    const now = Date.now()
    for (const [k, v] of this.effects) if (now - v.at > 30_000) this.effects.delete(k)
    if (half.effectId && !this.effectIds.has(half.effectId)) {
      // Twitch doesn't document the ids, so note each new one: it's how new effects get their own look
      this.effectIds.add(half.effectId)
      log('twitch', `message effect: ${half.effectId}`)
    }
    const key = `${user}|${text.trim()}`
    const both = { ...this.effects.get(key), ...half, at: now }
    if (!both.messageId || !both.effectId) {
      this.effects.set(key, both)
      return undefined
    }
    this.effects.delete(key)
    if (half.effectId) this.ctx.patch(both.messageId, () => ({ effectId: both.effectId }))
    return both.effectId
  }

  /** 7TV, BTTV and FFZ emotes for this message: a partner channel's viewers use that channel's. */
  private emotesIn(e: any): EmoteLookup {
    return (fromPartner(e) && this.shared.emotes(e.source_broadcaster_user_id)) || this.third
  }

  /** Marks a message from another channel in a Shared Chat. Our own stay as they are. */
  private withChannel(m: ChatMessage, e: any): ChatMessage {
    if (!fromPartner(e)) return m
    const id = String(e.source_broadcaster_user_id)
    return asPartner(m, e, this.shared.channel(id, e.source_broadcaster_user_name), this.shared.badges(id, this.badges))
  }

  private onEvent(type: string, id: string, e: any): void {
    // the streamer used one of their own rewards or Power-ups (from the Rewards & Power-ups window)
    if (e?.user_id && e.user_id === this.userId && (SELF_REDEEMS.has(type) || (type === 'channel.bits.use' && e.type === 'power_up'))) this.ctx.selfRedeem?.()
    switch (type) {
      case 'channel.chat.message': {
        if (store.settings.showPronouns) this.pronouns.request(e.chatter_user_login)
        const learnt = learnPinataEmotes(e.message?.fragments, this.learned)
        if (learnt.length) {
          log('twitch', `learned the piñata emote ${learnt.join(', ')} from chat`)
          void core.writeFile(PINATA_EMOTES_FILE, JSON.stringify(this.learned)).catch(() => {})
          void this.loadPinataRewards()
        }
        const m = this.withChannel(chatMessage(e, this.badges, this.emotesIn(e), this.cheers), e)
        // its suspicious-user warning may have arrived first
        if (m.effect === 'message-effect') m.effectId = this.pairEffect(e.chatter_user_id, e.message.text, { messageId: m.id })
        const waiting = this.suspicious.get(m.id)
        if (waiting) {
          clearTimeout(waiting.timer)
          this.suspicious.delete(m.id)
          m.flag = waiting.flag
        }
        return this.ctx.message(m)
      }
      case 'channel.bits.use':
        if (e.type === 'power_up' && e.power_up?.type === 'message_effect' && e.power_up.message_effect_id) {
          this.pairEffect(e.user_id, e.message?.text ?? '', { effectId: String(e.power_up.message_effect_id) })
        }
        if (e.type !== 'power_up') return this.onBits(id, e)
        break
      case 'channel.custom_power_up_redemption.add': {
        // this is the event to show; its Bits event (normally right behind it) gets dropped
        const user = String(e.user_id ?? '')
        const { bits } = customPowerUp(e)
        // held Bits events are at most POWER_UP_PAIR_MS old, so without a cost the oldest one pairs
        const held = takeFrom(this.heldBits, user, () => true, (h) => bits == null || h.bits === bits)
        if (held) {
          clearTimeout(held.timer)
          // the Bits event knows what it cost, which the services' copy of it gets matched on
          if (bits == null) e = { ...e, bits: held.bits }
        } else this.customPowerUps.set(user, [...(this.customPowerUps.get(user) ?? []), { bits, at: Date.now() }])
        break
      }
      case 'automod.message.hold':
        return this.ctx.message(heldMessage(e, this.third, this.cheers))
      case 'automod.message.update': {
        const status = heldStatus(e.status)
        if (status) this.ctx.patch(heldRowId(String(e.message_id)), (m) => ({ held: { ...m.held!, status, by: e.moderator_user_name || undefined } }))
        return
      }
      case 'channel.suspicious_user.message':
        return this.onSuspicious(e)
      case 'channel.chat.notification': {
        const n = notification(e, this.badges, this.emotesIn(e))
        // the single gifts of a bomb repeat what its first notice said
        const gift = e.community_sub_gift ?? (e.sub_gift?.community_gift_id ? null : e.sub_gift)
        if (gift && !e.chatter_is_anonymous && !fromPartner(e)) this.ctx.giftTotal?.({ id: e.chatter_user_id, name: e.chatter_user_name }, Number(gift.cumulative_total) || 0, Number(gift.total) || 1)
        if (n.message) this.ctx.message(this.withChannel(n.message, e))
        if (n.event) this.ctx.event(n.event)
        return
      }
      case 'channel.shared_chat.begin':
      case 'channel.shared_chat.update':
        return void this.shared.update(e, type.endsWith('begin'))
      case 'channel.shared_chat.end':
        return this.shared.end(e.session_id)
      case 'channel.chat.message_delete':
        return this.ctx.deleted(e.message_id)
      case 'channel.hype_train.begin':
      case 'channel.hype_train.progress': {
        if (type.endsWith('begin')) logTrain('begin', e)
        const train = hypeTrain(e)
        if (train.type === 'pinata') {
          train.rewards = this.rewards
          // look again each time one starts: the streamer may have changed their Piñata emote
          if (type.endsWith('begin')) void this.loadPinataRewards()
        }
        this.train = train
        this.ctx.hype(train)
        // a Piñata has no levels to announce
        if (type.endsWith('begin') || train.level <= this.hypeLevel || train.type === 'pinata') {
          this.hypeLevel = train.level
          break
        }
        this.hypeLevel = train.level
        return this.ctx.event({ id, platform: 'twitch', ts: Date.now(), type: 'hypetrain', big: true, text: `Hype Train reached level ${train.level}!`, amount: `Level ${train.level}`, details: {} })
      }
      case 'channel.raid':
        // our own raid went out, countdown done
        if (e.from_broadcaster_user_id === this.userId) this.setRaid(null)
        break
      case 'channel.hype_train.end':
        logTrain('end', e)
        this.train = null
        this.ctx.hype(null)
        this.hypeLevel = 0
        break
      case 'channel.channel_points_custom_reward.add':
      case 'channel.channel_points_custom_reward.update':
      case 'channel.channel_points_custom_reward.remove':
        return this.ctx.actionsChanged()
      case 'channel.chat.clear':
        return this.ctx.purged()
      case 'channel.chat.clear_user_messages':
        return this.ctx.purged(e.target_user_id)
      default:
        if (type === 'channel.ban') this.ctx.purged(e.user_id)
    }
    const ev = eventFromSub(type, id, e, this.manageable)
    if (ev) this.ctx.event(ev)
  }

  /**
   * A custom Power-up also sends a Bits event that looks like a cheer. So a Bits event waits a moment for its
   * Power-up, and is dropped if one shows up.
   */
  private onBits(id: string, e: any): void {
    const user = String(e.user_id ?? '')
    if (e.type !== 'cheer' && !this.effectIds.has(`bits:${e.type}`)) {
      this.effectIds.add(`bits:${e.type}`)
      log('twitch', `bits.use type: ${e.type}`)
    }
    const now = Date.now()
    const bits = Number(e.bits)
    const fresh = (u: { bits?: number; at: number }): boolean => now - u.at < (u.bits == null ? POWER_UP_PAIR_MS : POWER_UP_WAIT_MS)
    if (takeFrom(this.customPowerUps, user, fresh, (u) => u.bits == null || u.bits === bits)) return
    const timer = setTimeout(() => {
      takeFrom(this.heldBits, user, (h) => h.timer !== timer)
      const ev = eventFromSub('channel.bits.use', id, e, this.manageable)
      if (ev) this.ctx.event(ev)
    }, POWER_UP_PAIR_MS)
    this.heldBits.set(user, [...(this.heldBits.get(user) ?? []), { bits, timer }])
  }

  /**
   * Suspicious-user warning for a chat message with the same id. Restricted users' messages only go
   * to mods, so if the chat message never arrives the warning shows it itself.
   */
  private onSuspicious(e: any): void {
    const flag = suspiciousFlag(e)
    const id = String(e.message?.message_id ?? '')
    if (!flag || !id) return
    if (this.ctx.patch(id, () => ({ flag }))) return
    const timer = setTimeout(() => {
      this.suspicious.delete(id)
      if (!this.ctx.patch(id, () => ({ flag }))) this.ctx.message(suspiciousMessage(e, flag, this.third, this.cheers))
    }, SUSPICIOUS_WAIT_MS)
    this.suspicious.set(id, { flag, timer })
  }

  /** Allow/Deny on a held message. The row updates right away; Twitch's notice follows. */
  async automod(rowId: string, allow: boolean): Promise<ActionResult> {
    const msgId = rowId.replace(/^held:/, '')
    try {
      await this.helix('POST', '/moderation/automod/message', undefined, { user_id: this.userId, msg_id: msgId, action: allow ? 'ALLOW' : 'DENY' })
    } catch (err) {
      if (err instanceof HttpError && err.status === 400) {
        // already handled by another mod, or too old. Twitch's error message says which.
        return { ok: false, message: `Twitch couldn't ${allow ? 'allow' : 'deny'} it: ${message(err)}` }
      }
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        return { ok: false, message: 'Log in to Twitch again so the app can review held messages.' }
      }
      throw err
    }
    this.ctx.patch(rowId, (m) => ({ held: { ...m.held!, status: allow ? 'allowed' : 'denied', by: this.displayName } }))
    return { ok: true }
  }

  async send(text: string, replyTo?: string): Promise<void> {
    const r = await this.helix('POST', '/chat/messages', undefined, {
      broadcaster_id: this.userId, sender_id: this.userId, message: text, reply_parent_message_id: replyTo
    })
    const res = r.data?.[0]
    if (res && !res.is_sent) throw new Error(res.drop_reason?.message ?? 'Twitch dropped the message.')
  }

  async moderate(req: ModerationRequest): Promise<ActionResult> {
    const ids = { broadcaster_id: this.userId, moderator_id: this.userId }
    switch (req.kind) {
      case 'delete':
        await this.helix('DELETE', '/moderation/chat', { ...ids, message_id: req.messageId })
        break
      case 'timeout':
        await this.helix('POST', '/moderation/bans', ids, { data: { user_id: req.userId, duration: req.seconds } })
        break
      case 'ban':
        await this.helix('POST', '/moderation/bans', ids, { data: { user_id: req.userId } })
        break
      case 'shoutout':
        await this.helix('POST', '/chat/shoutouts', { from_broadcaster_id: this.userId, to_broadcaster_id: req.userId, moderator_id: this.userId })
        break
    }
    return { ok: true }
  }

  async emotes(): Promise<Emote[]> {
    if (this.emoteCache) return this.emoteCache
    if (!this.loggedIn) return []
    return this.refreshList()
  }

  /** Dedupes concurrent refreshes into one download. */
  private refreshList(): Promise<Emote[]> {
    this.emoteLoad ??= this.fetchEmotes().then((list) => {
      this.emoteCache = list
      saveEmoteCache(`twitch-${this.userId}`, list)
      return list
    }).finally(() => { this.emoteLoad = null })
    return this.emoteLoad
  }

  private async fetchEmotes(): Promise<Emote[]> {
    const userEmotes: any[] = []
    let cursor: string | undefined
    do {
      const r = await this.helix('GET', '/chat/emotes/user', { user_id: this.userId, after: cursor }).catch(() => null)
      userEmotes.push(...(r?.data ?? []))
      cursor = r?.pagination?.cursor
    } while (cursor)
    const [channel, global, owners] = await Promise.all([
      this.helix('GET', '/chat/emotes', { broadcaster_id: this.userId }).catch(() => null),
      this.helix('GET', '/chat/emotes/global').catch(() => null),
      fetchOwners(this.helix, userEmotes.map((e) => e.owner_id))
    ])
    const native = buildEmoteList({ id: this.userId, avatar: this.avatar }, channel?.data ?? [], userEmotes, global?.data ?? [], owners)
    // don't let a failed refresh wipe a good cached list
    if (!native.length && this.emoteCache) return this.emoteCache
    return [...native, ...this.thirdList]
  }

  /** The channel's Piñata emote (or Twitch's default) and the consolation one. */
  private async loadPinataRewards(): Promise<void> {
    const [channel, global] = await Promise.all([
      this.helix('GET', '/chat/emotes', { broadcaster_id: this.userId }).catch(() => null),
      this.helix('GET', '/chat/emotes/global').catch(() => null)
    ])
    if (!channel && !global) return
    const own: any[] = []
    let cursor: string | undefined
    do {
      const r = await this.helix('GET', '/chat/emotes/user', { user_id: this.userId, after: cursor }).catch(() => null)
      own.push(...(r?.data ?? []))
      cursor = r?.pagination?.cursor
    } while (cursor)
    const rewards = pinataRewards(channel?.data ?? [], [...(global?.data ?? []), ...own], this.learned)
    const was = JSON.stringify(this.rewards)
    this.rewards = rewards
    if (was === JSON.stringify(rewards)) return
    log('twitch', `piñata emotes: break=${rewards.win?.custom ? `custom ${rewards.win.name}` : rewards.win?.name || 'default (not found)'} time's up=${rewards.lose?.name ?? 'not found'}`)
    // one already up gets them now
    if (this.train?.type === 'pinata') {
      this.train = { ...this.train, rewards }
      this.ctx.hype(this.train)
    }
  }

  async actions(): Promise<ActionDef[]> {
    if (!this.loggedIn) return []
    return buildActions(this.helix, this.userId)
  }

  async runAction(actionId: string, args: Record<string, string>): Promise<ActionResult> {
    const r = await runTwitchAction(this.helix, this.userId, actionId, args)
    if (r.raid !== undefined) this.setRaid(r.raid)
    if (actionId === 'reward.create') await this.loadManageable()
    return r
  }
}

// VOD durations come back like "3h2m10s".
function durationSeconds(d: string | undefined): number {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(d ?? '')
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
}
