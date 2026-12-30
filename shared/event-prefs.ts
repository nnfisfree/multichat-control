import { chatEventGroup, standaloneSource } from './events'
import type { EventShow, EventType, Platform, Settings, StreamEvent } from './types'

/** TikTok is read-only and keeps the defaults. */

export const PREF_PLATFORMS = ['twitch', 'youtube', 'kick'] as const
export type PrefPlatform = (typeof PREF_PLATFORMS)[number]

export interface EventRowInfo { type: EventType; label: string; desc?: string }

/** in the order Settings shows them */

export const PLATFORM_EVENTS: Record<PrefPlatform, EventRowInfo[]> = {
  twitch: [
    { type: 'follow', label: 'Follows' },
    { type: 'sub', label: 'Subs and resubs' },
    { type: 'gift', label: 'Gift subs and gift bombs' },
    { type: 'cheer', label: 'Cheers and Bits badges', desc: 'Cheers already show as messages' },
    { type: 'redemption', label: 'Channel point rewards' },
    { type: 'powerup', label: 'Power-ups' },
    { type: 'raid', label: 'Raids' },
    { type: 'hypetrain', label: 'Hype Train', desc: 'The banner at the top always shows' },
    { type: 'poll', label: 'Polls' },
    { type: 'prediction', label: 'Predictions' },
    { type: 'goal', label: 'Goals' },
    { type: 'shoutout', label: 'Shoutouts' },
    { type: 'announcement', label: 'Announcements', desc: 'Already show as messages' },
    { type: 'paid', label: 'Charity donations' },
    { type: 'ad', label: 'Ad breaks' },
    { type: 'moderation', label: 'Moderation', desc: 'Bans, timeouts, mods and VIPs added or removed, chat modes' },
    { type: 'stream', label: 'Stream', desc: 'Going live or offline, title and category changes' }
  ],
  youtube: [
    { type: 'sub', label: 'New members and milestones' },
    { type: 'gift', label: 'Gifted memberships' },
    { type: 'paid', label: 'Super Chats and Super Stickers', desc: 'Super Chats already show as messages' },
    { type: 'moderation', label: 'Moderation', desc: 'Bans and timeouts' },
    { type: 'stream', label: 'Stream', desc: 'Going live or ending' }
  ],
  kick: [
    { type: 'follow', label: 'Follows' },
    { type: 'sub', label: 'Subs and resubs' },
    { type: 'gift', label: 'Gift subs' },
    { type: 'paid', label: 'KICKs' },
    { type: 'raid', label: 'Hosts' },
    { type: 'redemption', label: 'Channel point rewards' },
    { type: 'moderation', label: 'Moderation', desc: 'Bans and timeouts' },
    { type: 'stream', label: 'Stream', desc: 'Going live or offline, title and category changes' }
  ]
}

export const isPrefPlatform = (p: Platform): p is PrefPlatform => (PREF_PLATFORMS as readonly string[]).includes(p)

export const defaultShow = (type: EventType): EventShow => ({ chat: !!chatEventGroup(type), feed: true })

export function eventShow(s: Pick<Settings, 'platformPrefs'>, platform: PrefPlatform, type: EventType): EventShow {
  return { ...defaultShow(type), ...s.platformPrefs?.[platform]?.events?.[type] }
}

/** Tips and shops follow "Tips and Supporters", TikTok has its own switch. */

export function eventShown(s: Pick<Settings, 'platformPrefs' | 'chatEvents'>, e: Pick<StreamEvent, 'type' | 'platform' | 'source'>, where: keyof EventShow): boolean {
  const standalone = standaloneSource(e)
  if (standalone || !isPrefPlatform(e.platform)) {
    if (where === 'feed') return true
    const group = chatEventGroup(e.type) && (standalone ? 'donations' : chatEventGroup(e.type))
    return !!group && (s.chatEvents[group] ?? true)
  }
  return eventShow(s, e.platform, e.type)[where]
}

/** Everything is still saved, so switching one back on shows what came in. */

export function inEventsTab(s: Pick<Settings, 'platformPrefs' | 'chatEvents' | 'eventFilter'>, e: Pick<StreamEvent, 'type' | 'platform' | 'source'>): boolean {
  const f = s.eventFilter
  return (!!standaloneSource(e) || f.platforms[e.platform] !== false) && !f.hiddenTypes.includes(e.type) && eventShown(s, e, 'feed')
}
