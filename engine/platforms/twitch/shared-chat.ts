import type { EmoteLookup } from '../../../shared/parts'
import type { Badge, SharedChannel, SharedChat } from '../../../shared/types'
import { loadTwitchExtras, toLookup } from '../../emotes/third-party'
import { log } from '../../log'
import { message } from '../../net'
import { store } from '../../store'
import { smallAvatar } from './emotes'
import type { BadgeMap } from './normalize'

type Get = (method: 'GET', path: string, query?: Record<string, string>) => Promise<any>

const RECHECK_MS = 30_000

/** The Shared Chat we're in, plus each partner channel's picture, badges and emotes. */
export class SharedChats {
  private me: SharedChannel = { id: '', name: '' }
  private current: SharedChat | null = null
  // goes up on every change, so a slow lookup can't bring back an older state
  private run = 0
  private askedAt = 0
  private known = new Map<string, SharedChannel>()
  private badgeMaps = new Map<string, Map<string, Badge>>()
  private emoteMaps = new Map<string, EmoteLookup>()

  constructor(private get: Get, private push: (s: SharedChat | null) => void) {}

  /** For a message from `id`. If that channel isn't in our list, we missed a change: ask Twitch again. */
  channel(id: string, name: string): SharedChannel {
    if (!this.current?.channels.some((c) => c.id === id) && Date.now() - this.askedAt > RECHECK_MS) void this.load(this.me)
    return this.known.get(id) ?? { id, name }
  }

  emotes(id: string): EmoteLookup | undefined {
    return this.emoteMaps.get(id)
  }

  /** Sub and Bits badges look different in every channel. Without theirs, Twitch's global ones still match. */
  badges(id: string, ours: BadgeMap): BadgeMap {
    const theirs = this.badgeMaps.get(id)
    return theirs ? new Map([...ours, ...theirs]) : ours
  }

  /** Asks Twitch whether one is running. */
  async load(me: SharedChannel): Promise<void> {
    this.me = me
    this.askedAt = Date.now()
    const run = ++this.run
    try {
      const s = (await this.get('GET', '/shared_chat/session', { broadcaster_id: me.id }))?.data?.[0]
      if (run !== this.run) return
      if (!s) return this.end()
      await this.show(s.session_id, (s.participants ?? []).map((p: any) => ({ id: String(p.broadcaster_id), name: '' })))
    } catch (err) {
      log('twitch', `shared chat: ${message(err)}`)
    }
  }

  /** channel.shared_chat.begin / update */
  update(e: any, begin: boolean): Promise<void> {
    const list = (e.participants ?? []).map((p: any) => ({ id: String(p.broadcaster_user_id), name: p.broadcaster_user_name }))
    return this.show(e.session_id, list, begin ? Date.now() : undefined)
  }

  /** `id`: only if it's that session. Leaving one for another can report the end after the new start. */
  end(id?: string): void {
    if (id && this.current && this.current.id !== id) return
    this.run++
    if (!this.current) return
    this.current = null
    this.push(null)
  }

  private async show(id: string, list: SharedChannel[], startedAt?: number): Promise<void> {
    const run = ++this.run
    const partners = list.filter((c) => c.id !== this.me.id)
    const publish = (): void => {
      const channels = [this.me, ...partners.map((c) => this.known.get(c.id) ?? c)]
      this.current = { id, channels, startedAt: startedAt ?? (this.current?.id === id ? this.current.startedAt : undefined) }
      this.push(this.current)
    }
    const missing = partners.filter((c) => !this.known.has(c.id))
    // names are already there when it comes from an event; a lookup only has ids
    if (partners.every((c) => c.name || this.known.has(c.id))) publish()
    for (const c of missing) void this.loadLooks(c.id)
    if (!missing.length) return
    const url = `/users?${missing.map((c) => `id=${encodeURIComponent(c.id)}`).join('&')}`
    const users = await this.get('GET', url).catch(() => null)
    for (const u of users?.data ?? []) this.known.set(u.id, { id: u.id, name: u.display_name || u.login, avatar: smallAvatar(u.profile_image_url) || undefined })
    if (run === this.run) publish()
  }

  private async loadLooks(id: string): Promise<void> {
    const [badges, emotes] = await Promise.all([
      this.get('GET', '/chat/badges', { broadcaster_id: id }).catch(() => null),
      loadTwitchExtras(id, store.settings.emoteProviders).catch(() => null)
    ])
    if (badges) {
      const map = new Map<string, Badge>()
      for (const set of badges.data ?? []) for (const v of set.versions ?? []) map.set(`${set.set_id}/${v.id}`, { id: set.set_id, title: v.title || set.set_id, url: v.image_url_2x })
      this.badgeMaps.set(id, map)
    }
    if (emotes) this.emoteMaps.set(id, toLookup(emotes))
  }
}
