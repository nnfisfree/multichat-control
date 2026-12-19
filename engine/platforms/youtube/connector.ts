import type { ActionDef, ActionResult, ChannelStats, Emote, ModerationRequest, UserEntry, UserProfile, UsersInfo } from '../../../shared/types'
import { core } from '../../core'
import { emojiSet } from '../../emotes/emoji'
import { api, HttpError, message, sleep } from '../../net'
import type { Connector, ConnectorContext } from '../connector'
import { normalize } from './normalize'
import { GRPC_ENDED, GRPC_UNAUTHENTICATED, openStream } from './stream'
import { quota } from './quota'

const QUOTA_TEXT = 'YouTube daily quota used up. It resets at midnight Pacific Time.'
const QUOTA_RETRY_MS = 10 * 60_000
const isQuota = (err: unknown): boolean => err instanceof HttpError && (err.status === 403 || err.status === 429) && /quota/i.test(err.message)
import { log } from '../../log'

const API = 'https://www.googleapis.com/youtube/v3'
// Looking for a live broadcast costs quota, so keep offline checks slow. When the streaming app
// (OBS, Streamlabs, Meld) says the stream started, a few quick checks find it right away instead.
const OFFLINE_CHECK_MS = 180000
const QUICK_CHECK_MS = 20000
const QUICK_CHECKS = 3
// YouTube ends every chat stream after ~10 s and each reopen costs 5 quota units. Nothing is lost
// in between (the page token picks up where the last one stopped), so a quiet chat waits a little
// longer before reopening, growing up to 5 s. While people are chatting (a message in the last
// minute) it always reopens after 1 s, so only the first message after a quiet spell can wait.
const QUIET_WAITS_MS = [2000, 3500, 5000]
const WARM_MS = 60000
// YouTube doesn't always send "chat ended" when a stream stops, so while following a chat the app
// checks now and then that it's still the active broadcast (1 quota unit each).
const RECHECK_MS = 5 * 60000
// anything older than this is history being replayed on connect, not new chat
const REPLAY_GRACE_MS = 30000

export class YouTubeConnector implements Connector {
  readonly platform = 'youtube' as const
  private loggedIn = false
  private channelName = ''
  private mentions: string[] = []
  private liveChatId = ''
  private run = 0
  private cancelStream: (() => void) | null = null
  private quickChecks = 0
  private wake: (() => void) | null = null
  private endFollow: (() => void) | null = null
  private leave = false

  constructor(private ctx: ConnectorContext) {}

  /** Authenticated Data API call. Rust adds and refreshes the token. */
  private async api(method: string, path: string, query: Record<string, string>, body?: unknown): Promise<any> {
    if (!this.loggedIn) throw new Error('Not logged in to YouTube.')
    quota.call(method, path)
    try {
      return await api('youtube', method, `${API}${path}?${new URLSearchParams(query)}`, body)
    } catch (err) {
      const out = isQuota(err)
      quota.failed(out)
      // Google's own text has HTML links in it; say it plainly instead
      throw out ? new HttpError((err as HttpError).status, QUOTA_TEXT, (err as HttpError).body) : err
    }
  }

  /** Rust found the token revoked or expired: stop and ask for a new login. */
  async loginEnded(): Promise<void> {
    if (!this.loggedIn) return
    this.loggedIn = false
    await this.stop()
    this.ctx.status({ status: 'needs-login', detail: 'Your YouTube login expired. Please log in again.' })
  }

  async start(): Promise<void> {
    const state = await core.authState('youtube')
    if (!state.configured) return this.ctx.status({ status: 'needs-setup' })
    if (!state.loggedIn) return this.ctx.status({ status: 'needs-login' })
    this.loggedIn = true
    this.ctx.status({ status: 'connecting' })
    let me
    try {
      me = await this.api('GET', '/channels', { part: 'snippet', mine: 'true' })
    } catch (err) {
      if (!isQuota(err)) throw err
      // still logged in: try again later instead of looking like a failed login
      this.ctx.status({ status: 'reconnecting', detail: QUOTA_TEXT })
      const run = ++this.run
      setTimeout(() => { if (run === this.run && this.loggedIn) void this.start().catch(() => {}) }, QUOTA_RETRY_MS)
      return
    }
    const mine = me.items?.[0]?.snippet
    this.channelName = mine?.title ?? 'YouTube'
    // viewers tag a channel by its @handle (customUrl), sometimes by its plain name
    this.mentions = [String(mine?.customUrl ?? '').replace(/^@/, ''), mine?.title ?? ''].filter(Boolean)
    void this.loop(++this.run)
    void this.loadPastBroadcasts()
  }

  /** No event history outside a live chat, but past broadcasts are listed. */
  private async loadPastBroadcasts(): Promise<void> {
    const r = await this.api('GET', '/liveBroadcasts', { part: 'snippet', broadcastStatus: 'completed', broadcastType: 'all', maxResults: '20' }).catch(() => null)
    for (const b of r?.items ?? []) {
      const s = b.snippet ?? {}
      const start = Date.parse(s.actualStartTime)
      const end = Date.parse(s.actualEndTime)
      if (start) this.ctx.event({ id: `yt-stream-${b.id}-on`, platform: 'youtube', ts: start, type: 'stream', text: 'Stream went live', subject: s.title || undefined, details: {}, history: true })
      if (end) this.ctx.event({ id: `yt-stream-${b.id}-off`, platform: 'youtube', ts: end, type: 'stream', text: 'Stream went offline', details: {}, history: true })
    }
  }

  /** Avatar and account age (1 quota unit). YouTube doesn't expose follows. */
  async profile(user: UserEntry): Promise<UserProfile> {
    const r = await this.api('GET', '/channels', { part: 'snippet', id: user.id }).catch(() => null)
    const s = r?.items?.[0]?.snippet
    return {
      avatar: s?.thumbnails?.default?.url,
      createdAt: Date.parse(s?.publishedAt) || undefined,
      about: s?.description || undefined,
      url: `https://www.youtube.com/channel/${encodeURIComponent(user.id)}`
    }
  }

  /** Current names of these channels, 1 quota unit per 50. Closed channels are left out. */
  async names(ids: string[]): Promise<Map<string, { title: string; handle?: string }>> {
    const out = new Map<string, { title: string; handle?: string }>()
    for (let i = 0; i < ids.length; i += 50) {
      const r = await this.api('GET', '/channels', { part: 'snippet', id: ids.slice(i, i + 50).join(','), maxResults: '50' })
      for (const c of r?.items ?? []) if (c.id && c.snippet?.title) out.set(c.id, { title: c.snippet.title, handle: c.snippet.customUrl })
    }
    return out
  }

  private broadcastId = ''
  private viewerCache: { at: number; info: UsersInfo } | null = null

  /**
   * YouTube rounds subscriber counts to 3 significant figures. Members can't be counted at all,
   * Google only opens that endpoint to creators it approves.
   */
  async stats(): Promise<ChannelStats> {
    const s = (await this.api('GET', '/channels', { part: 'statistics', mine: 'true' })).items?.[0]?.statistics
    const n = Number(s?.subscriberCount)
    return Number.isFinite(n) && s?.subscriberCount !== undefined ? { subscribers: n, rounded: true } : {}
  }

  /** No viewer list, only a count. Cached for a minute (1 quota unit per call). */
  async users(): Promise<UsersInfo> {
    if (!this.liveChatId || !this.broadcastId) return { live: false }
    if (this.viewerCache && Date.now() - this.viewerCache.at < 60000) return this.viewerCache.info
    const r = await this.api('GET', '/videos', { part: 'liveStreamingDetails', id: this.broadcastId }).catch(() => null)
    const n = Number(r?.items?.[0]?.liveStreamingDetails?.concurrentViewers)
    const info: UsersInfo = { live: true, viewers: Number.isFinite(n) ? n : undefined }
    this.viewerCache = { at: Date.now(), info }
    return info
  }

  async stop(): Promise<void> {
    quota.report('YouTube stopped')
    this.run++
    this.cancelStream?.()
    this.cancelStream = null
    this.liveChatId = ''
    this.quickChecks = 0
    // end an offline wait at once, so the old loop exits instead of lingering for minutes
    this.wake?.()
  }

  /** The streaming app just went live: look for the broadcast now and a few times soon after. */
  streamingStarted(): void {
    // already following a chat: it may belong to a stream that ended without telling us
    if (this.liveChatId) return void this.recheck()
    this.quickChecks = QUICK_CHECKS
    this.wake?.()
  }

  /** Leaves the current chat if it no longer belongs to the active broadcast. */
  private async recheck(): Promise<void> {
    const following = this.liveChatId
    if (!following) return
    const r = await this.api('GET', '/liveBroadcasts', { part: 'snippet', broadcastStatus: 'active', broadcastType: 'all' }).catch(() => null)
    if (!r || this.liveChatId !== following) return
    const active = r.items?.[0]?.snippet?.liveChatId
    if (active === following) return
    log('youtube', active ? 'a new broadcast started, switching to its chat' : 'the broadcast ended without "chat ended", leaving its chat')
    this.leave = true
    this.endFollow?.()
  }

  /** An offline wait that streamingStarted() can cut short. */
  private nap(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => { clearTimeout(t); this.wake = null; resolve() }
      const t = setTimeout(done, ms)
      this.wake = done
    })
  }

  /** Waits for a broadcast, follows its chat until it ends, repeat. */
  private async loop(run: number): Promise<void> {
    while (run === this.run) {
      try {
        const r = await this.api('GET', '/liveBroadcasts', { part: 'snippet', broadcastStatus: 'active', broadcastType: 'all' })
        const id = r.items?.[0]?.snippet?.liveChatId
        this.broadcastId = r.items?.[0]?.id ?? ''
        if (!id) {
          this.liveChatId = ''
          this.ctx.status({ status: 'waiting', account: this.channelName, mentions: this.mentions, detail: 'Waiting for a live broadcast' })
          await this.nap(this.quickChecks > 0 ? (this.quickChecks--, QUICK_CHECK_MS) : OFFLINE_CHECK_MS)
          continue
        }
        this.liveChatId = id
        this.ctx.status({ status: 'connected', account: this.channelName, mentions: this.mentions })
        const timer = setInterval(() => void this.recheck(), RECHECK_MS)
        try {
          await this.follow(id, run)
        } finally {
          clearInterval(timer)
          this.endFollow = null
          this.liveChatId = ''
        }
      } catch (err) {
        if (run !== this.run) return
        const out = isQuota(err)
        this.ctx.status({ status: 'reconnecting', account: this.channelName, mentions: this.mentions, detail: out ? QUOTA_TEXT : message(err) })
        await sleep(out ? QUOTA_RETRY_MS : 30000)
      }
    }
  }

  private handle(items: any[], since: number): boolean {
    let ended = false
    for (const item of items) {
      const r = normalize(item)
      const fresh = Date.parse(item.snippet?.publishedAt) >= since
      if (r.message && fresh) this.ctx.message(r.message)
      if (r.event) this.ctx.event(fresh ? r.event : { ...r.event, history: true })
      if (r.deleted) this.ctx.deleted(r.deleted)
      if (r.purgedUser) this.ctx.purged(r.purgedUser)
      ended ||= !!r.ended
    }
    return ended
  }

  private async follow(liveChatId: string, run: number): Promise<void> {
    const since = Date.now() - REPLAY_GRACE_MS
    let pageToken: string | undefined
    let failures = 0
    let quiet = 0
    let lastMessage = 0
    this.leave = false
    while (run === this.run && !this.leave) {
      let got = 0
      const outcome = await new Promise<'ended' | 'retry' | 'unsupported'>((resolve) => {
        this.endFollow = () => { this.cancelStream?.(); resolve('ended') }
        quota.streamOpened()
        this.cancelStream = openStream(liveChatId, pageToken, {
          onItems: (items, next) => {
            quota.batch()
            failures = 0
            got += items.length
            pageToken = next ?? pageToken
            if (this.handle(items, since)) {
              this.cancelStream?.()
              resolve('ended')
            }
          },
          onEnd: (err) => {
            if (err && /quota/i.test(err.message)) quota.failed(true)
            if (err?.code === GRPC_ENDED) resolve('ended')
            // Rust already tried a refresh. If the login is really gone we hear about it separately.
            else if (err?.code === GRPC_UNAUTHENTICATED) resolve(this.loggedIn ? 'retry' : 'ended')
            else {
              if (err) failures++
              resolve(failures >= 3 ? 'unsupported' : 'retry')
            }
          }
        })
      })
      this.cancelStream = null
      if (outcome === 'ended' || this.leave) return
      if (outcome === 'unsupported') return this.poll(liveChatId, run, pageToken, since)
      if (run !== this.run) return
      if (failures) await sleep(1000 * (failures + 1))
      else if (got || Date.now() - lastMessage < WARM_MS) {
        if (got) lastMessage = Date.now()
        quiet = 0
        await sleep(1000)
      }
      else await sleep(QUIET_WAITS_MS[Math.min(quiet++, QUIET_WAITS_MS.length - 1)])
    }
  }

  /** REST fallback for networks that block gRPC. Costs more quota, so we respect YouTube's polling interval. */
  private async poll(liveChatId: string, run: number, pageToken: string | undefined, since: number): Promise<void> {
    while (run === this.run && !this.leave) {
      const r = await this.api('GET', '/liveChat/messages', { liveChatId, part: 'id,snippet,authorDetails', ...(pageToken ? { pageToken } : {}) })
      pageToken = r.nextPageToken
      if (this.handle(r.items ?? [], since) || r.offlineAt) return
      await sleep(Math.max(r.pollingIntervalMillis ?? 5000, 5000))
    }
  }

  async login(): Promise<void> {
    this.ctx.status({ status: 'authorizing', detail: 'Finish signing in in your browser' })
    try {
      await core.login('youtube')
    } catch (err) {
      this.ctx.status({ status: 'needs-login', detail: message(err) })
      throw err
    }
    await this.stop()
    await this.start()
  }

  async logout(): Promise<void> {
    await this.stop()
    this.loggedIn = false
    await core.logout('youtube')
    this.ctx.status({ status: 'needs-login' })
  }

  private chatId(): string {
    if (!this.liveChatId) throw new Error('YouTube has no live chat right now. Start a broadcast first.')
    return this.liveChatId
  }

  async send(text: string): Promise<void> {
    // 200 char limit. Failing loudly beats silently cutting the message.
    if ([...text].length > 200) throw new Error('YouTube messages are limited to 200 characters.')
    await this.api('POST', '/liveChat/messages', { part: 'snippet' }, {
      snippet: { liveChatId: this.chatId(), type: 'textMessageEvent', textMessageDetails: { messageText: text } }
    })
  }

  async moderate(req: ModerationRequest): Promise<ActionResult> {
    if (req.kind === 'delete') {
      await this.api('DELETE', '/liveChat/messages', { id: req.messageId })
      // YouTube doesn't always send a messageDeletedEvent for the broadcaster's own deletes
      this.ctx.deleted(req.messageId)
      return { ok: true }
    }
    if (req.kind === 'shoutout') return { ok: false, message: 'YouTube has no shoutout feature.' }
    const temporary = req.kind === 'timeout'
    await this.api('POST', '/liveChat/bans', { part: 'snippet' }, {
      snippet: {
        liveChatId: this.chatId(), type: temporary ? 'temporary' : 'permanent',
        ...(temporary ? { banDurationSeconds: req.seconds } : {}),
        bannedUserDetails: { channelId: req.userId }
      }
    })
    // same as deletes: the userBannedEvent that clears their messages can arrive late or not at all
    this.ctx.purged(req.userId)
    return { ok: true }
  }

  async refreshEmotes(): Promise<void> {}

  async emotes(): Promise<Emote[]> {
    return emojiSet('youtube')
  }

  async actions(): Promise<ActionDef[]> {
    return []
  }

  async runAction(): Promise<ActionResult> {
    return { ok: false, message: 'YouTube has no quick actions yet.' }
  }
}
