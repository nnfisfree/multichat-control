import type { ChatMessage, NameRole, Platform, PlatformPrefs, SevenTvLook } from '../../shared/types'
import { useStore } from './store'
import { backdropOf, skinById, type Backdrop } from '../styles/skins'

export const NAME_ROLES: { role: NameRole; label: string; youtube?: string }[] = [
  { role: 'broadcaster', label: 'Broadcaster' },
  { role: 'mod', label: 'Moderators' },
  { role: 'vip', label: 'VIPs' },
  { role: 'member', label: 'Subscribers', youtube: 'Members' }
]

/** Same as --twitch, --youtube... in theme.css, as values so they can be made readable. */
const BRAND: Record<Platform, string> = { twitch: '#a970ff', youtube: '#ff4d4d', kick: '#53fc18', tiktok: '#25f4ee' }

/** Highest role first, so a mod who is also a sub gets the mod colour. */
function roleOf(a: ChatMessage['author']): NameRole | undefined {
  if (a.isBroadcaster) return 'broadcaster'
  if (a.isMod) return 'mod'
  if (a.isVip) return 'vip'
  if (a.isMember) return 'member'
  return undefined
}

/** Same person, same colour, every time. Hue only, so it stays readable on every skin. */
export function hashHue(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return (h >>> 0) % 360
}

/** The colour a name is drawn in, after the platform's username colour options. */
export function nameColor(m: Pick<ChatMessage, 'platform' | 'author'>, prefs: PlatformPrefs | undefined, back: Backdrop): string | undefined {
  const c = pickColor(m, prefs)
  return c && readable(c, back)
}

function pickColor(m: Pick<ChatMessage, 'platform' | 'author'>, prefs: PlatformPrefs | undefined): string | undefined {
  const role = roleOf(m.author)
  const byRole = role && prefs?.roleColors?.[role]
  if (byRole) return byRole
  switch (prefs?.nameColor) {
    case 'platform': return BRAND[m.platform]
    case 'random': return `hsl(${hashHue(m.author.id || m.author.name)} 75% 66%)`
    case 'custom': return prefs.customColor || m.author.color
    default: return m.author.color
  }
}

// Readability: keep the hue, move the lightness until the name stands out from the skin.

export type HSL = [number, number, number] // h 0-360, s 0-1, l 0-1

// WCAG AA for text on the usual background, and for large text over a moon, cloud or aurora
const MIN_USUAL = 4.5
const MIN_WORST = 3
const isLight = (back: Backdrop): boolean => back[0] > 0.4
const reads = (l: number, back: Backdrop): boolean => contrast(l, back[0]) >= MIN_USUAL && contrast(l, back[1]) >= MIN_WORST

const cache = new Map<string, string>()

/** Lightens names that are too dark for a dark skin and darkens names too pale for a light one. */
export function readable(color: string, back: Backdrop): string {
  const key = back.join() + color
  let out = cache.get(key)
  if (out === undefined) {
    const hsl = parse(color.trim().toLowerCase())
    out = hsl ? fix(hsl, back) ?? color : color // var(--x) and named colours stay as they are
    if (cache.size > 2000) cache.clear()
    cache.set(key, out)
  }
  return out
}

function fix([h, s, l]: HSL, back: Backdrop): string | undefined {
  const light = isLight(back)
  const good = (y: number): boolean => reads(y, back) && (light ? y < back[1] : y > back[1])
  if (good(lum(h, s, l))) return undefined
  // Smallest move that reaches the contrast, in whole numbers so the colour checked is the colour shown.
  const hue = Math.round(h), sat = Math.round(s * 100), step = light ? -1 : 1
  let x = Math.round(l * 100)
  while (x !== (light ? 0 : 100) && !good(lum(hue, sat / 100, x / 100))) x += step
  return `hsl(${hue} ${sat}% ${x}%)`
}

export function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

export function lum(h: number, s: number, l: number): number {
  const [r, g, b] = hslToRgb(h, s, l).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number): number => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)]
}

export function rgbToHsl(r: number, g: number, b: number): HSL {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}

/** #rgb, #rrggbb, rgb(...) and hsl(...); anything else returns undefined. */
function parse(c: string): HSL | undefined {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c)
  if (m) {
    const hex = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
    const n = parseInt(hex, 16)
    return rgbToHsl(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(c)
  if (m) return rgbToHsl(+m[1] / 255, +m[2] / 255, +m[3] / 255)
  m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(c)
  if (m) return [+m[1] % 360, +m[2] / 100, +m[3] / 100]
  return undefined
}

/** A 7TV paint's shadows, plus a thin outline if parts of it would vanish into the skin. */
export function paintShadow(paint: NonNullable<SevenTvLook['paint']>, back: Backdrop): string | undefined {
  const hexes = paint.image?.match(/#[0-9a-f]{6}/gi) ?? []
  // a picture's colours aren't known, so it always gets the outline
  const lost = /url\(/.test(paint.image ?? '') || hexes.some((x) => {
    const c = parse(x.toLowerCase())
    return !!c && contrast(lum(...c), back[0]) < 2
  })
  if (!lost) return paint.shadow
  const edge = isLight(back) ? 'rgba(24, 16, 56, 0.9)' : 'rgba(255, 255, 255, 0.6)'
  return `drop-shadow(0 0 0.5px ${edge}) drop-shadow(0 0 0.5px ${edge})${paint.shadow ? ` ${paint.shadow}` : ''}`
}

/** What names sit on in the current skin; re-renders the caller when the skin changes. */
export const useBackdrop = (): Backdrop => useStore((s) => backdropOf(skinById(s.settings?.theme)))
