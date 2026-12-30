import { YOUTUBE_KEEP_MS } from '../../../shared/app-config'
import type { Settings } from '../../../shared/types'
import type { YouTubeConnector } from './connector'

type Marks = Pick<Settings, 'ignoredUsers' | 'highlightedUsers'>

const PREFIX = 'youtube:'

// a week early, so being offline for a bit costs nothing

const REFRESH_MS = YOUTUBE_KEEP_MS - 7 * 24 * 60 * 60 * 1000

const keysOf = (s: Marks): string[] => [...new Set([...Object.keys(s.ignoredUsers ?? {}), ...Object.keys(s.highlightedUsers ?? {})])].filter((k) => k.startsWith(PREFIX))

/** dropped when `name` returns undefined */

function remap(s: Marks, name: (id: string, old: string) => string | undefined): Marks {
  const list = (l: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(l ?? {}).flatMap(([k, old]) => {
    const next = k.startsWith(PREFIX) ? name(k.slice(PREFIX.length), old) : old
    return next ? [[k, next]] : []
  }))
  return { ignoredUsers: list(s.ignoredUsers), highlightedUsers: list(s.highlightedUsers) }
}

export const withoutYoutube = (s: Settings): Partial<Settings> => (keysOf(s).length ? remap(s, () => undefined) : {})

/** After 30 days YouTube wants names refreshed or deleted. null means nothing to do. */

export async function refreshMarks(s: Settings, youtube: Pick<YouTubeConnector, 'names'>, now = Date.now()): Promise<((s: Settings) => Partial<Settings>) | null> {
  const ids = keysOf(s).map((k) => k.slice(PREFIX.length))
  if (!ids.length) return s.youtubeMarksAt ? () => ({ youtubeMarksAt: 0 }) : null

  // never done before, so do it now

  const age = s.youtubeMarksAt ? now - s.youtubeMarksAt : REFRESH_MS
  if (age < REFRESH_MS) return null
  try {
    const found = await youtube.names(ids)
    const asked = new Set(ids)

    // added while we were asking, so keep it

    return (cur) => ({ youtubeMarksAt: now, ...remap(cur, (id, old) => {
      if (!asked.has(id)) return old
      const c = found.get(id)
      return c && (old.startsWith('@') && c.handle ? c.handle : c.title)
    }) })
  } catch {
    if (!s.youtubeMarksAt) return () => ({ youtubeMarksAt: now })
    return age < YOUTUBE_KEEP_MS ? null : (cur) => ({ ...remap(cur, () => undefined), youtubeMarksAt: 0 })
  }
}
