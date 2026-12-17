import { YOUTUBE_KEEP_MS } from '../../../shared/app-config'
import type { Settings } from '../../../shared/types'
import type { YouTubeConnector } from './connector'

type Marks = Pick<Settings, 'ignoredUsers' | 'highlightedUsers'>

const PREFIX = 'youtube:'
// refreshed a few days early, so a few days offline don't cost anyone their list
const REFRESH_MS = YOUTUBE_KEEP_MS - 7 * 24 * 60 * 60 * 1000

const keysOf = (s: Marks): string[] => [...new Set([...Object.keys(s.ignoredUsers ?? {}), ...Object.keys(s.highlightedUsers ?? {})])].filter((k) => k.startsWith(PREFIX))

/** The lists with every YouTube entry renamed, or dropped when `name` returns undefined. */
function remap(s: Marks, name: (id: string, old: string) => string | undefined): Marks {
  const list = (l: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(l ?? {}).flatMap(([k, old]) => {
    const next = k.startsWith(PREFIX) ? name(k.slice(PREFIX.length), old) : old
    return next ? [[k, next]] : []
  }))
  return { ignoredUsers: list(s.ignoredUsers), highlightedUsers: list(s.highlightedUsers) }
}

/** Logging out of YouTube: its people leave the ignore and highlight lists too. */
export const withoutYoutube = (s: Settings): Partial<Settings> => (keysOf(s).length ? remap(s, () => undefined) : {})

/**
 * YouTube's API policy: names and IDs kept longer than 30 days must be refreshed or deleted. Once a
 * month the people on the ignore and highlight lists are looked up again. If that isn't possible
 * (logged out, offline) until the 30 days are over, they are removed. null = nothing to change.
 */
export async function refreshMarks(s: Settings, youtube: Pick<YouTubeConnector, 'names'>, now = Date.now()): Promise<((s: Settings) => Partial<Settings>) | null> {
  const ids = keysOf(s).map((k) => k.slice(PREFIX.length))
  if (!ids.length) return s.youtubeMarksAt ? () => ({ youtubeMarksAt: 0 }) : null
  // never refreshed (the first one on the list, or a list from before this check existed): do it now
  const age = s.youtubeMarksAt ? now - s.youtubeMarksAt : REFRESH_MS
  if (age < REFRESH_MS) return null
  try {
    const found = await youtube.names(ids)
    const asked = new Set(ids)
    // marked while the lookup ran: keep as is. Chat shows people by @handle, older entries by name.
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
