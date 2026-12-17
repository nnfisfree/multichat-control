import { READ_ONLY, type ChatMessage, type Platform, type UserEntry } from '../../shared/types'

/** Someone who can be @-tagged, and the platform the message to them has to go to. */
export interface MentionUser {
  platform: Platform
  id: string
  /** Shown in the list. */
  name: string
  /** Written after the @. It's what each platform highlights for that user. */
  handle: string
  color?: string
}

/** A tag picked from the list, so the message can be sent to that user's platform. */
export interface PickedMention { platform: Platform; handle: string }

const MAX_SHOWN = 8

/**
 * Twitch highlights @login, Kick @username, YouTube @handle (its display name is the handle,
 * already starting with @). TikTok is read-only, so nobody there can be tagged.
 */
export function handleFor(platform: Platform, u: { name: string; login?: string }): string {
  const raw = platform === 'twitch' ? u.login ?? u.name : u.name
  return raw.replace(/^@/, '').trim()
}

/** The "@abc" being typed right before the caret, if any. */
export function activeToken(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret))
  return m ? { start: caret - m[2].length - 1, query: m[2].toLowerCase() } : null
}

/**
 * People to suggest: whoever chatted most recently first (like Twitch's own list), then the
 * platform's chatter list. One entry per person per platform; the streamer and TikTok are left out.
 */
export function candidates(messages: ChatMessage[], extra: Partial<Record<Platform, UserEntry[]>>, allowed: Platform[], query: string): MentionUser[] {
  const out: MentionUser[] = []
  const seen = new Set<string>()
  const add = (platform: Platform, u: { id: string; name: string; login?: string; color?: string }): void => {
    if (!allowed.includes(platform) || READ_ONLY.includes(platform) || !u.name) return
    const key = `${platform}:${u.id || u.name}`
    if (seen.has(key)) return
    const handle = handleFor(platform, u)
    if (!handle) return
    const hay = `${u.name} ${handle}`.toLowerCase()
    // like Twitch: the start of the name, or of any word in it
    if (query && !hay.split(/[\s@_.-]+/).some((w) => w.startsWith(query))) return
    seen.add(key)
    out.push({ platform, id: u.id, name: u.name.replace(/^@/, ''), handle, color: u.color })
  }
  for (let i = messages.length - 1; i >= 0 && out.length < MAX_SHOWN; i--) {
    const m = messages[i]
    if (m.held || m.kind === 'system' || m.kind === 'event' || m.author.isBroadcaster) continue
    add(m.platform, m.author)
  }
  for (const p of allowed) for (const u of extra[p] ?? []) {
    if (out.length >= MAX_SHOWN) break
    add(p, u)
  }
  return out
}

/** The picked tags still in the text, so deleting a tag also stops it from choosing the platform. */
export function stillTagged(text: string, picked: PickedMention[]): PickedMention[] {
  return picked.filter((p) => new RegExp(`(^|\\s)@${p.handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`, 'i').test(text))
}
