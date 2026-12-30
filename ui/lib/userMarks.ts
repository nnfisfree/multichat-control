import type { ChatMessage, Platform } from '../../shared/types'
import { getState, updateSettings } from './store'

export type UserMark = 'ignoredUsers' | 'highlightedUsers'

/** ids stay the same when someone renames */

export const userKey = (platform: Platform, id: string): string => `${platform}:${id}`

/** returns if they're on the list now */

export function toggleUserMark(list: UserMark, m: Pick<ChatMessage, 'platform' | 'author'>): boolean {
  const current = getState().settings?.[list] ?? {}
  const key = userKey(m.platform, m.author.id)
  const next = { ...current }
  const on = !(key in next)
  if (on) next[key] = m.author.name
  else delete next[key]
  void updateSettings({ [list]: next })
  return on
}

export const twitchViewerCardUrl = (channel: string, login: string): string =>
  `https://www.twitch.tv/popout/${encodeURIComponent(channel.toLowerCase())}/viewercard/${encodeURIComponent(login.toLowerCase())}`
