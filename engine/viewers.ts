import type { Badge, GiftedSubs, StreamEvent } from '../shared/types'
import { badgeTitle } from './platforms/twitch/normalize'

/**
 * What Twitch only shows in passing, kept for the user card: the channel total it sends with every
 * gifted sub, and the badges people wore in chat (there is no way to ask for either). One channel at a
 * time, in user-data/viewers.json.
 */

const MAX_VIEWERS = 5000
const MAX_BADGES = 40
/** Say something about right now (a role, a prediction, muted video), so they're not worth keeping. */
const PASSING = new Set(['broadcaster', 'moderator', 'lead_moderator', 'vip', 'hype-train', 'predictions', 'no_audio', 'no_video'])

/** `least`: Twitch didn't send their total, so n is what we know of. */
interface Total { n: number; at: number; least?: boolean }
interface Viewer { gifted?: Total; badges?: Badge[] }
interface Saved { channel: string; viewers: [string, Viewer][]; names: [string, { n: number; at: number }][] }

export interface ViewerFile { read(): Promise<string | null>; write(text: string): void }

export class ViewerBook {
  private channel = ''
  private viewers = new Map<string, Viewer>()
  // totals found in old events, which have the name but no id
  private names = new Map<string, { n: number; at: number }>()
  private timer: ReturnType<typeof setTimeout> | null = null

  /** Without a file (demo) nothing is saved. `keepBadges` follows Keep Chat History: badges come from chat. */
  constructor(private file: ViewerFile | null, private keepBadges: () => boolean) {}

  async load(events: StreamEvent[]): Promise<void> {
    try {
      const saved = JSON.parse((await this.file?.read()) ?? 'null') as Saved | null
      if (saved && typeof saved.channel === 'string' && Array.isArray(saved.viewers) && Array.isArray(saved.names)) {
        this.channel = saved.channel
        this.viewers = new Map(saved.viewers)
        this.names = new Map(saved.names)
        return
      }
    } catch { /* unreadable: start over */ }
    for (const e of events) {
      const n = Number(e.details?.['Total gifted'])
      if (e.platform !== 'twitch' || e.type !== 'gift' || e.source || e.test || !e.actor || e.actor === 'Anonymous' || !(n > 0)) continue
      const key = e.actor.toLowerCase()
      if (n > (this.names.get(key)?.n ?? 0)) this.names.set(key, { n, at: e.ts })
    }
    if (this.names.size) this.soon()
  }

  /** Whose channel this is about. Another one starts empty: the totals are per channel. */
  open(channel: string): void {
    if (!channel || channel === this.channel) return
    if (this.channel) {
      this.viewers.clear()
      this.names.clear()
    }
    this.channel = channel
    this.soon()
  }

  /** `total` is 0 when the gifter hides it: then the subs in this gift are added to what we knew. */
  gifted(id: string, total: number, count = 1, name = '', at = Date.now()): void {
    if (!id) return
    const v = this.touch(id)
    if (total > 0) {
      if (v.gifted?.least || total >= (v.gifted?.n ?? 0)) v.gifted = { n: total, at }
    } else v.gifted = { n: Math.max(v.gifted?.n ?? 0, this.names.get(name.toLowerCase())?.n ?? 0) + count, at, least: true }
    this.soon()
  }

  wore(id: string, worn: Badge[]): void {
    const lasting = worn.filter((b) => b.url && !PASSING.has(b.id))
    if (!id || !lasting.length) return
    const had = this.viewers.get(id)?.badges ?? []
    if (lasting.every((b) => had.some((h) => h.id === b.id && h.url === b.url))) return
    this.touch(id).badges = merge(lasting, had)
    this.soon()
  }

  badges(id: string): Badge[] {
    return this.viewers.get(id)?.badges ?? []
  }

  /** The last total Twitch sent, or what their gift badge proves when that says more. null = nothing known. */
  giftedBy(id: string, names: (string | undefined)[], badges: Badge[]): GiftedSubs | null {
    let best: Total | undefined = this.viewers.get(id)?.gifted
    for (const name of names) {
      const old = name ? this.names.get(name.toLowerCase()) : undefined
      if (old && old.n > (best?.n ?? 0)) best = old
    }
    const badge = badges.find((b) => b.id === 'sub-gifter')
    const least = badge ? Number(/^(\d+)/.exec(badge.title.replace(/[,.]/g, ''))?.[1] ?? 1) : 0
    if (least > (best?.n ?? 0)) return { count: least, atLeast: true }
    return best ? { count: best.n, at: best.at, ...(best.least ? { atLeast: true, unshared: true } : {}) } : null
  }

  /** Part of "clear history", and of turning it off. Gift totals aren't chat, so they stay. */
  forgetBadges(): void {
    for (const [id, v] of this.viewers) {
      if (v.gifted) delete v.badges
      else this.viewers.delete(id)
    }
    this.soon()
  }

  private touch(id: string): Viewer {
    const v = this.viewers.get(id) ?? {}
    this.viewers.delete(id)
    this.viewers.set(id, v)
    if (this.viewers.size > MAX_VIEWERS) {
      // whoever only has badges goes first, oldest first
      const drop = [...this.viewers].find(([k, x]) => k !== id && !x.gifted)?.[0] ?? this.viewers.keys().next().value!
      this.viewers.delete(drop)
    }
    return v
  }

  private soon(): void {
    if (this.file) this.timer ??= setTimeout(() => this.flush(), 5000)
  }

  flush(): void {
    if (!this.timer) return
    clearTimeout(this.timer)
    this.timer = null
    const keep = this.keepBadges()
    const viewers = [...this.viewers].flatMap(([id, v]): [string, Viewer][] => (keep ? [[id, v]] : v.gifted ? [[id, { gifted: v.gifted }]] : []))
    this.file?.write(JSON.stringify({ channel: this.channel, viewers, names: [...this.names] } satisfies Saved))
  }
}

/** Newest badge per kind: a 9-Month badge replaces the 6-Month one. */
function merge(now: Badge[], before: Badge[]): Badge[] {
  const out = new Map<string, Badge>()
  for (const b of [...now, ...before]) if (!out.has(b.id)) out.set(b.id, b)
  return [...out.values()].slice(0, MAX_BADGES)
}

/** Badges for the card: what they wear now, then the lasting ones seen before. */
export function badgesFor(worn: Badge[], earlier: Badge[]): { now: Badge[]; before: Badge[] } {
  const now = merge(worn, [])
  const before = merge(earlier.filter((b) => b.url && !PASSING.has(b.id)), []).filter((b) => !now.some((n) => n.id === b.id))
  // messages saved by older versions still have Twitch's own Bits titles
  const named = (list: Badge[]): Badge[] => list.map((b) => ({ ...b, title: badgeTitle(b.title) }))
  return { now: named(now), before: named(before) }
}
