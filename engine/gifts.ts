import type { StreamEvent } from '../shared/types'

// A gift bomb is one row with its single gifts inside. Every service words them differently.

// "gifted a sub to X" from SE and SL, "gifted a Tier 1 sub to" from Twitch

const SINGLE_GIFT = /^gifted an? (tier \S+ )?(sub|membership) to\b/i

// "gifted 5 subs to the community", "gifted 10 memberships", "gifted 3 subs"

const GIFT_BOMB = /^gifted (\d+|some) (subs?|memberships?)\b/i

// singles follow within seconds, the next bomb can be a minute away

const BOMB_MS = 2 * 60_000
const LOOK_BACK = 800

/** undefined if it isn't a single gift */

export function giftRecipient(e: StreamEvent): string | undefined {
  if (e.type !== 'gift' || e.test) return undefined
  if (e.giftTo) return e.giftTo
  if (!SINGLE_GIFT.test(e.text)) return undefined
  return e.subject ?? /\bto (.+)$/i.exec(e.text)?.[1]?.trim()
}

/** Infinity for "some", 0 if it isn't a bomb */

export function bombSize(e: StreamEvent): number {
  if (e.type !== 'gift' || e.test || e.giftTo) return 0
  const m = GIFT_BOMB.exec(e.text)
  return m ? Number(m[1]) || Infinity : 0
}

function belongs(bomb: StreamEvent, single: StreamEvent): boolean {
  if (single.partOf) return bomb.id === single.partOf
  return bombSize(bomb) > 0 && bomb.platform === single.platform && !!bomb.actor
    && bomb.actor.toLowerCase() === single.actor?.toLowerCase() && Math.abs(bomb.ts - single.ts) < BOMB_MS
}

const sameRecipient = (a: StreamEvent, b: StreamEvent): boolean => giftRecipient(a)?.toLowerCase() === giftRecipient(b)?.toLowerCase()

/** The bomb that already has this name, or else the newest with room left. */

export function bombFor(list: StreamEvent[], single: StreamEvent): StreamEvent | undefined {
  if (!giftRecipient(single)) return undefined
  let open: StreamEvent | undefined
  for (let i = list.length - 1, n = 0; i >= 0 && n < LOOK_BACK; i--, n++) {
    const b = list[i]
    if (!belongs(b, single)) continue
    if (b.gifts?.some((g) => sameRecipient(g, single))) return b
    if (!open && (b.gifts?.length ?? 0) < bombSize(b)) open = b
  }
  return open
}

export function singlesOf(list: StreamEvent[], bomb: StreamEvent): StreamEvent[] {
  const size = bombSize(bomb)
  if (!size) return []
  const out: StreamEvent[] = []
  let count = bomb.gifts?.length ?? 0
  for (const e of list) {
    if (e === bomb || !giftRecipient(e) || !belongs(bomb, e)) continue
    const known = [...(bomb.gifts ?? []), ...out].some((g) => sameRecipient(g, e))
    if (!known && count >= size) continue
    if (!known) count++
    out.push(e)
  }
  return out
}

/** each name once, oldest first */

export function withGifts(bomb: StreamEvent, singles: StreamEvent[]): StreamEvent {
  const gifts = [...(bomb.gifts ?? [])]
  for (const s of singles) {
    if (gifts.some((g) => sameRecipient(g, s))) continue
    const { gifts: _g, actions: _a, ...plain } = s
    gifts.push(plain)
  }
  if (gifts.length === (bomb.gifts?.length ?? 0)) return bomb
  return { ...bomb, gifts: gifts.sort((a, b) => a.ts - b.ts) }
}

/** older saves still have the singles as rows */

export function foldGifts(sorted: StreamEvent[]): StreamEvent[] {
  const out = sorted.filter((e) => !giftRecipient(e))
  const loose: StreamEvent[] = []
  for (const s of sorted.filter((e) => giftRecipient(e))) {
    const bomb = bombFor(out, s)
    if (bomb) out[out.indexOf(bomb)] = withGifts(bomb, [s])
    else loose.push(s)
  }
  return out.concat(loose).sort((a, b) => a.ts - b.ts)
}

/** with the singles inside bombs */

export function idsOf(events: StreamEvent[]): string[] {
  return events.flatMap((e) => [e.id, ...(e.gifts ?? []).map((g) => g.id)])
}
