import type { HypeTrain, Pinata, PinataHit, PinataHitLevel, StreamEvent } from '../shared/types'
import { log } from './log'

/*
 * Twitch Piñatas (Dec 2026). Inside Twitch a Piñata is a kind of Hype Train, so it arrives as one
 * whose type says "pinata". Twitch's own page also gets each hit and the crack stage from its private
 * feed, which apps don't have. So the hits here come from the support events we already get (Bits,
 * subs, gifts) while one is up, sized the way Twitch sizes them, and the crack stage follows the
 * train's progress. The ending comes from the train ending: before its timer ran out = it broke.
 */

/** How many Hype Train points a contribution is worth: Bits 1 each, subs 500 / 1000 / 2500. */
const SUB_POINTS: Record<string, number> = { 'Tier 1': 500, Prime: 500, 'Tier 2': 1000, 'Tier 3': 2500 }
const COMMUNITY_GIFT = /^gifted (\d+) subs?\b/i
const SINGLE_GIFT = /^gifted an? /i
// a gift bomb also sends one event per recipient: those are the same swing
const BOMB_MS = 15_000
const MAX_HITS = 20
// a train that starts this soon after a break is the one the break kicked off
const FOLLOW_UP_MS = 30_000
// how long the ending stays: break video, then up to four panels (the reward one 5 s) / "Time's up" for 6 s
const BROKEN_SHOW_MS = 24_000
const EXPIRED_SHOW_MS = 9_000

export const isPinataType = (type: unknown): boolean => typeof type === 'string' && /pi(n|ñ)ata/i.test(type)

/** Twitch's sizes go SMALL, MEDIUM, LARGE, XLARGE; the exact cut-offs aren't public. */
export function hitLevel(points: number): PinataHitLevel {
  if (points >= 5000) return 'smash'
  if (points >= 1000) return 'slam'
  if (points >= 100) return 'whack'
  return 'swing'
}

function points(e: StreamEvent): number {
  if (e.type === 'cheer' || e.type === 'bits' || e.type === 'powerup') return e.bits ?? (Number.parseInt(e.amount ?? '', 10) || 0)
  const tier = Object.keys(SUB_POINTS).find((t) => e.amount?.includes(t) || e.details?.Tier === t) ?? 'Tier 1'
  if (e.type === 'sub') return /upgraded/i.test(e.text) ? 0 : SUB_POINTS[tier]
  if (e.type === 'gift') {
    const bomb = COMMUNITY_GIFT.exec(e.text)
    return (bomb ? Number(bomb[1]) : 1) * SUB_POINTS[tier]
  }
  return 0
}

export class PinataTracker {
  private cur: Pinata | null = null
  private names = new Set<string>()
  private endedAt = 0
  private clearTimer: ReturnType<typeof setTimeout> | null = null
  private bombs = new Map<string, number>()

  constructor(private readonly push: (p: Pinata | null) => void) {}

  get state(): Pinata | null {
    return this.cur
  }

  /**
   * A Hype Train update from Twitch (null = it ended). true when it belonged to a Piñata, so the
   * caller doesn't show it as a train.
   */
  train(t: HypeTrain | null): boolean {
    if (t?.type === 'pinata') {
      const stage = t.goal > 0 ? (Math.min(2, Math.floor((t.progress / t.goal) * 3)) as Pinata['stage']) : 0
      if (!this.cur || this.cur.outcome !== 'live') {
        if (this.clearTimer) clearTimeout(this.clearTimer)
        this.names = new Set()
        this.bombs.clear()
        this.cur = { platform: t.platform, id: `pinata-${Date.now()}`, stage, expiresAt: t.expiresAt, outcome: 'live', hits: [], contributors: 0, rewards: t.rewards }
        log('pinata', 'started')
      } else {
        this.cur = { ...this.cur, stage: Math.max(this.cur.stage, stage) as Pinata['stage'], expiresAt: Math.max(this.cur.expiresAt, t.expiresAt), rewards: t.rewards ?? this.cur.rewards }
      }
      this.push(this.cur)
      return true
    }
    if (t === null && this.cur?.outcome === 'live') {
      const broken = Date.now() < this.cur.expiresAt - 2000
      const last = this.cur.hits[this.cur.hits.length - 1]
      this.cur = { ...this.cur, outcome: broken ? 'broken' : 'expired', breaker: broken ? last?.name : undefined, stage: broken ? 2 : this.cur.stage }
      this.endedAt = Date.now()
      log('pinata', `${this.cur.outcome}, ${this.cur.contributors} swung`)
      this.push(this.cur)
      this.clearTimer = setTimeout(() => this.clear(), broken ? BROKEN_SHOW_MS : EXPIRED_SHOW_MS)
      return true
    }
    // a real train right after a break: the break kicked it off
    if (t && this.cur?.outcome === 'broken' && !this.cur.followUpTrain && Date.now() - this.endedAt < FOLLOW_UP_MS) {
      this.cur = { ...this.cur, followUpTrain: true }
      this.push(this.cur)
    }
    return false
  }

  /** A new event: while a Piñata is up, Bits, subs and gifts on Twitch are swings at it. */
  event(e: StreamEvent): void {
    const p = this.cur
    if (!p || p.outcome !== 'live' || e.platform !== p.platform || e.history || e.test || e.source) return
    if (!['cheer', 'bits', 'powerup', 'sub', 'gift'].includes(e.type)) return
    const who = e.actor || 'Anonymous'
    if (e.type === 'gift') {
      const key = who.toLowerCase()
      if (COMMUNITY_GIFT.test(e.text)) this.bombs.set(key, e.ts)
      else if (SINGLE_GIFT.test(e.text) && e.ts - (this.bombs.get(key) ?? -Infinity) < BOMB_MS) return
    }
    const pts = points(e)
    if (pts <= 0) return
    const hit: PinataHit = { id: e.id, name: who, level: hitLevel(pts) }
    this.names.add(who.toLowerCase())
    this.cur = { ...p, hits: [...p.hits, hit].slice(-MAX_HITS), contributors: this.names.size }
    this.push(this.cur)
  }

  clear(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer)
    this.clearTimer = null
    if (!this.cur) return
    this.cur = null
    this.push(null)
  }
}
