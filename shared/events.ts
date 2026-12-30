import type { AlertSource, ChatEventGroup, ChatMessage, EventType, StreamEvent } from './types'

/** Tips belong to no platform, so they show on every tab. */

export const standaloneSource = (e: Pick<StreamEvent, 'type' | 'source'>): AlertSource | undefined =>
  e.source && (e.type === 'donation' || e.source === 'buymeacoffee' || e.source === 'fourthwall') ? e.source : undefined

/** older events only have it in their text */

export function subMonths(e: Pick<StreamEvent, 'type' | 'months' | 'text' | 'amount'>): number | undefined {
  if (e.type !== 'sub') return undefined
  const n = e.months ?? Number(/\((\d+) months?\)/.exec(e.text)?.[1] ?? /^(\d+) months?$/.exec(e.amount ?? '')?.[1] ?? 0)
  return n > 1 ? n : undefined
}

// the short badge on the right

export const EVENT_BADGE: Record<EventType, string> = {
  redemption: 'CP', sub: 'SUB', gift: 'GIFT', cheer: 'BITS', bits: 'BITS', raid: 'RAID', powerup: 'PWR', follow: 'FLW',
  paid: 'TIP', hypetrain: 'HYPE', poll: 'POLL', prediction: 'PRED', goal: 'GOAL', ad: 'AD', shoutout: 'SO',
  moderation: 'MOD', stream: 'LIVE', donation: 'TIP', announcement: 'ANN', other: 'INFO'
}

/** The badge already says Bits, so only the number. */

export const shownAmount = (e: Pick<StreamEvent, 'type' | 'amount' | 'text'> & Partial<Pick<StreamEvent, 'platform' | 'details'>>): string | undefined => {
  if (e.type === 'cheer' || e.type === 'bits') return e.amount?.replace(/\s*bits?$/i, '')
  const n = e.type === 'gift' ? Number(/^gifted (\d+) (subs?|memberships?)\b/i.exec(e.text ?? '')?.[1] ?? 0) : 0
  if (n < 2) return e.amount

  // "Tier 1 x5" becomes "Tier 1"

  const tier = /^(tier \d|prime)/i.exec(e.amount ?? '')?.[0]
  if (tier) return `${n}x ${tier.replace(/^tier/i, 'Tier').replace(/^prime/i, 'Prime')}`
  if (e.platform === 'youtube' || /membership/i.test(e.text)) return `${n}x ${e.details?.Level || 'Membership'}`
  return `${n}x Sub`
}

/** They all read "<buyer> bought <product>", a BMC coffee reads "bought a coffee". */

export const isPurchase = (e: Pick<StreamEvent, 'type' | 'text'>): boolean => e.type === 'donation' && e.text === 'bought'

/** YouTube, BMC and Fourthwall say memberships */

export const isMembership = (e: Partial<Pick<StreamEvent, 'type' | 'source' | 'platform'>>): boolean =>
  e.type === 'sub' && (e.source === 'buymeacoffee' || e.source === 'fourthwall' || e.platform === 'youtube')

// Every kind gets a row, so switching one on later shows the old ones too.

export const eventBadge = (e: Pick<StreamEvent, 'type' | 'text'> & Partial<Pick<StreamEvent, 'source' | 'platform'>>): string =>
  e.type === 'stream' && /offline|ended/i.test(e.text) ? 'OFF'
    : isMembership(e) ? 'MEM'
    : EVENT_BADGE[e.type]

const GROUP: Partial<Record<EventType, ChatEventGroup>> = {
  sub: 'subs', gift: 'gifts', cheer: 'cheers', raid: 'raids', redemption: 'redemptions',
  powerup: 'powerups', follow: 'follows', paid: 'paid', donation: 'donations', hypetrain: 'hype'
}

export const chatEventGroup = (type: EventType): ChatEventGroup | undefined => GROUP[type]

/** BMC sends HTML with the name at the end. Only real tags go, so "<3" stays. */

export function eventToMessage(e: StreamEvent): ChatMessage | null {
  if (e.noChat || e.history) return null
  return {
    id: `event:${e.id}`,
    platform: e.platform,
    ts: e.ts,
    kind: 'event',
    event: e,
    parts: [],
    author: { id: '', name: e.actor ?? '', badges: [] }
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function plainNote(note: string | undefined, name?: string): string | undefined {
  if (!note) return undefined
  const lines = note
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
      const code = e[0] === '#' ? (e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : NaN
      if (!Number.isNaN(code)) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
      return ENTITIES[e.toLowerCase()] ?? all
    })
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const who = name?.trim().toLowerCase()
  if (who && lines.length > 1 && lines[lines.length - 1].toLowerCase() === who) lines.pop()
  return lines.join(' ') || undefined
}

/** True only the first time, also when the platform's own version comes later. */

export function firstSighting(seen: Set<string>, e: Pick<StreamEvent, 'id' | 'replaces'>): boolean {
  if (seen.has(e.id)) return false
  seen.add(e.id)
  return !(e.replaces && seen.has(e.replaces))
}
