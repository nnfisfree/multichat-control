import type { ChatMessage, NameRole, PlatformPrefs } from '../../shared/types'
import { useStore } from './store'
import { skinById } from '../styles/skins'

export const NAME_ROLES: { role: NameRole; label: string; youtube?: string }[] = [
  { role: 'broadcaster', label: 'Broadcaster' },
  { role: 'mod', label: 'Moderators' },
  { role: 'vip', label: 'VIPs' },
  { role: 'member', label: 'Subscribers', youtube: 'Members' }
]

/** Highest role first, so a mod who is also a sub gets the mod colour. */
function roleOf(a: ChatMessage['author']): NameRole | undefined {
  if (a.isBroadcaster) return 'broadcaster'
  if (a.isMod) return 'mod'
  if (a.isVip) return 'vip'
  if (a.isMember) return 'member'
  return undefined
}

/** Same person, same colour, every time. Hue only, so it stays readable on every skin. */
function hashHue(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  return (h >>> 0) % 360
}

/** The colour a name is drawn in, after the platform's username colour options. */
export function nameColor(m: Pick<ChatMessage, 'platform' | 'author'>, prefs: PlatformPrefs | undefined, light = false): string | undefined {
  const c = pickColor(m, prefs)
  return c && readable(c, light)
}

function pickColor(m: Pick<ChatMessage, 'platform' | 'author'>, prefs: PlatformPrefs | undefined): string | undefined {
  const role = roleOf(m.author)
  const byRole = role && prefs?.roleColors?.[role]
  if (byRole) return byRole
  switch (prefs?.nameColor) {
    case 'platform': return `var(--${m.platform})`
    case 'random': return `hsl(${hashHue(m.author.id || m.author.name)} 75% 66%)`
    case 'custom': return prefs.customColor || m.author.color
    default: return m.author.color
  }
}

// ---- readability: keep the hue, move the lightness until the name stands out from the skin ----

type HSL = [number, number, number] // h 0-360, s 0-1, l 0-1

/** A typical window colour for each tone; skins in a tone are close enough to share it. */
const DARK_BG = 0.018 // relative luminance of about #20202e
const LIGHT_BG = 0.86 // about #eceff4
const MIN_CONTRAST = 4.5 // WCAG AA for text

const cache = new Map<string, string>()

/** Lightens names that are too dark for a dark skin and darkens names too pale for a light one. */
export function readable(color: string, light: boolean): string {
  const key = (light ? 'L' : 'D') + color
  let out = cache.get(key)
  if (out === undefined) {
    const hsl = parse(color.trim().toLowerCase())
    out = hsl ? fix(hsl, light) ?? color : color // var(--x) and named colours stay as they are
    if (cache.size > 2000) cache.clear()
    cache.set(key, out)
  }
  return out
}

function fix([h, s, l]: HSL, light: boolean): string | undefined {
  const bg = light ? LIGHT_BG : DARK_BG
  if (contrast(lum(h, s, l), bg) >= MIN_CONTRAST) return undefined
  // smallest move that reaches the contrast, so the name stays as close to its own colour as possible
  const step = light ? -0.01 : 0.01
  for (let x = l; x >= 0 && x <= 1; x += step) {
    if (contrast(lum(h, s, x), bg) >= MIN_CONTRAST) return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(x * 100)}%)`
  }
  return light ? `hsl(${Math.round(h)} ${Math.round(s * 100)}% 25%)` : `hsl(${Math.round(h)} ${Math.round(s * 100)}% 75%)`
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function lum(h: number, s: number, l: number): number {
  const [r, g, b] = hslToRgb(h, s, l).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number): number => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)]
}

function rgbToHsl(r: number, g: number, b: number): HSL {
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

/** True while a light skin is on; re-renders the caller when the skin changes. */
export const useLightSkin = (): boolean => useStore((s) => !!skinById(s.settings?.theme).light)
