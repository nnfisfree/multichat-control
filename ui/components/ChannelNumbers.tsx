import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { PLATFORMS, type ChannelStats, type Platform } from '../../shared/types'
import { connected, useStore } from '../lib/store'

// Poll interval per platform. YouTube's daily quota is shared by everyone using the app, so it's
// asked often only while live.
const EVERY: Record<Platform, number> = { twitch: 60000, youtube: 2 * 60000, kick: 60000, tiktok: 5 * 60000 }
const YOUTUBE_OFFLINE_MS = 15 * 60000

// 1.2M / 4.4K: one decimal below ten of the unit, none above
const compact = (n: number, unit: number, suffix: string): string => `${(n / unit).toFixed(n < 10 * unit ? 1 : 0).replace(/\.0$/, '')}${suffix}`

// 4,343 below a million, 1.2M above
export const formatCount = (n: number): string => (n < 1_000_000 ? n.toLocaleString('en-US') : compact(n, 1_000_000, 'M'))

export const Heart = (): JSX.Element => (
  <svg className="stat-icon heart" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21.4 10.6 20C5.400 15.400 2 12.300 2 8.500 2 5.400 4.400 3 7.500 3c1.700 0 3.400.8 4.500 2.100C13.100 3.800 14.800 3 16.500 3 19.600 3 22 5.400 22 8.500c0 3.800-3.400 6.900-8.600 11.500L12 21.400z" /></svg>
)
export const Star = (): JSX.Element => (
  <svg className="stat-icon star" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 2 3.100 6.300 6.900 1-5 4.900 1.200 6.900L12 17.800l-6.200 3.300L7 14.200 2 9.300l6.900-1L12 2z" /></svg>
)

/** One connected platform's numbers, as the status dock shows them. */
export interface ChannelNumbers {
  platform: Platform
  /** Followers; on YouTube, its subscribers (YouTube has no followers). */
  follow?: number
  /** Subscribers. YouTube doesn't share member counts. */
  sub?: number
  gifted?: number
  /** YouTube rounds its subscriber count. */
  rounded?: boolean
}

// 312, 4.4K, 1.2M: short enough for the dock pill
export const shortCount = (n: number): string =>
  n < 1000 ? String(n) : n < 1_000_000 ? compact(n, 1000, 'K') : compact(n, 1_000_000, 'M')

const numbers = (p: Platform, s: ChannelStats): ChannelNumbers | null => {
  const follow = p === 'youtube' ? s.subscribers : s.followers
  const sub = p === 'youtube' ? undefined : s.subscribers
  if (follow === undefined && sub === undefined) return null
  return { platform: p, follow, sub, gifted: s.gifted || undefined, rounded: s.rounded || undefined }
}

/**
 * Follower/sub numbers for every connected platform, in platform order. Refreshed on a timer, and
 * again shortly after a follow or sub comes in. Pass false to stop asking (stats switched off).
 */
export function useChannelStats(on: boolean): ChannelNumbers[] {
  const statuses = useStore((s) => s.statuses)
  const events = useStore((s) => s.events)
  const live = on ? PLATFORMS.filter((p) => connected(statuses, p)) : []
  const liveKey = live.join(',')
  const [stats, setStats] = useState<Partial<Record<Platform, ChannelStats>>>({})
  const asked = useRef<Partial<Record<Platform, number>>>({})

  const youtubeLive = useRef(false)
  youtubeLive.current = statuses.youtube?.status === 'connected'
  const every = (p: Platform): number => (p === 'youtube' && !youtubeLive.current ? YOUTUBE_OFFLINE_MS : EVERY[p])

  const load = (p: Platform): void => {
    asked.current[p] = Date.now()
    void window.nnf.stats(p).then((r) => setStats((prev) => ({ ...prev, [p]: r ?? undefined })), () => {})
  }

  // ask each connected platform now, then again whenever its interval is up
  useEffect(() => {
    const ps = liveKey ? (liveKey.split(',') as Platform[]) : []
    setStats((prev) => Object.fromEntries(Object.entries(prev).filter(([p]) => ps.includes(p as Platform))))
    for (const p of ps) if (Date.now() - (asked.current[p] ?? 0) > 5000) load(p)
    const t = setInterval(() => {
      for (const p of ps) if (Date.now() - (asked.current[p] ?? 0) >= every(p)) load(p)
    }, 15000)
    return () => clearInterval(t)
  }, [liveKey])

  // new follow/sub: re-read that platform a few seconds later (YouTube just waits for its timer)
  const latest = useMemo(() => {
    const out: Partial<Record<Platform, string>> = {}
    for (const e of events) if (!e.history && (e.type === 'follow' || e.type === 'sub' || e.type === 'gift')) out[e.platform] = e.id
    return out
  }, [events])
  const latestKey = `${latest.twitch ?? ''}|${latest.kick ?? ''}`
  useEffect(() => {
    if (latestKey === '|') return
    const t = setTimeout(() => { for (const p of ['twitch', 'kick'] as Platform[]) if (latest[p] && connected(statuses, p)) load(p) }, 4000)
    return () => clearTimeout(t)
  }, [latestKey])

  return useMemo(() => live.map((p) => (stats[p] ? numbers(p, stats[p]!) : null)).filter((n): n is ChannelNumbers => !!n), [liveKey, stats])
}
