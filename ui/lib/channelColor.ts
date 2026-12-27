import { useSyncExternalStore } from 'react'
import type { SharedChannel } from '../../shared/types'
import { contrast, hashHue, lum, rgbToHsl, type HSL } from './nameColor'

// The Shared Chat tag's gradient: the two main colours of the streamer's profile picture.

const WHITE = 1
const MIN_CONTRAST = 4.5
const BINS = 24

const gradients = new Map<string, string>()
const taken: [HSL, HSL][] = []
const started = new Set<string>()
const listeners = new Set<() => void>()

const apart = (a: number, b: number): number => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
/** Two colours people would take for the same one. */
const alike = (a: HSL, b: HSL): boolean => (a[1] < 0.15 && b[1] < 0.15 ? true : (a[1] < 0.15) === (b[1] < 0.15) && apart(a[0], b[0]) < 24)

/** Dark enough for the white text on it, but never black. */
function underText([h, s, l]: HSL): HSL {
  let x = Math.max(0.24, l)
  while (x > 0.12 && contrast(lum(h, s, x), WHITE) < MIN_CONTRAST) x -= 0.01
  return [h, s, x]
}

/** The picture's strongest colours, best first. Vivid ones count more, skin tones less. */
function mainColors(px: Uint8ClampedArray): HSL[] {
  const bins = Array.from({ length: BINS }, () => ({ w: 0, s: 0, l: 0, x: 0, y: 0 }))
  let grey = 0, greyL = 0, total = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const [h, s, l] = rgbToHsl(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255)
    total++
    const vivid = s * (1 - Math.abs(2 * l - 1))
    if (vivid < 0.12) { grey++; greyL += l; continue }
    const w = vivid * (h > 8 && h < 42 && s < 0.75 ? 0.25 : 1)
    const b = bins[Math.floor(h / (360 / BINS)) % BINS]
    const a = (h * Math.PI) / 180
    b.w += w; b.s += s * w; b.l += l * w; b.x += Math.cos(a) * w; b.y += Math.sin(a) * w
  }
  const out: HSL[] = []
  const best = [...bins].sort((a, b) => b.w - a.w)
  for (const b of best) {
    if (b.w < Math.max(best[0].w * 0.08, total * 0.004)) break
    const c: HSL = [((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360, b.s / b.w, b.l / b.w]
    if (!out.some((o) => alike(o, c))) out.push(c)
  }
  // a black and white picture: grey is its main colour
  if (total && !out.length) out.push([0, 0, grey ? greyL / grey : 0.4])
  return out
}

function assign(id: string, colors: HSL[]): void {
  const own: HSL = [hashHue(id), 0.65, 0.42]
  const list = (colors.length ? colors : [own]).map(underText)
  // a picture in one colour fades into a deeper shade of it
  const deeper = ([h, s, l]: HSL): HSL => [(h + 14) % 360, s, l * 0.55]
  const pairs: [HSL, HSL][] = [[list[0], list[1] ?? deeper(list[0])]]
  // someone has nearly that gradient already: the other way round, a third colour, then one of their own
  for (const a of list) for (const b of list) if (a !== b) pairs.push([a, b])
  for (let turn = 0; turn < 360; turn += 30) pairs.push([list[0], underText([(own[0] + turn) % 360, own[1], own[2]])])
  const pair = pairs.find(([a, b]) => !taken.some(([x, y]) => alike(a, x) && alike(b, y))) ?? pairs[0]
  taken.push(pair)
  const css = ([h, s, l]: HSL): string => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`
  gradients.set(id, `linear-gradient(90deg, ${css(pair[0])}, ${css(pair[1])})`)
  listeners.forEach((f) => f())
}

function load(c: SharedChannel): void {
  if (!c.avatar || started.has(c.id)) return
  started.add(c.id)
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    try {
      const size = 48
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const g = canvas.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0, size, size)
      assign(c.id, mainColors(g.getImageData(0, 0, size, size).data))
    } catch {
      assign(c.id, [])
    }
  }
  img.onerror = () => assign(c.id, [])
  // its own address: the copy cached for the <img> tags may lack the header that allows reading pixels
  img.src = c.avatar.startsWith('data:') ? c.avatar : `${c.avatar}?colors`
}

const subscribe = (f: () => void): (() => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** undefined until the picture is read: the tag keeps the banner's colours until then. */
export function useChannelGradient(c: SharedChannel | undefined): string | undefined {
  const gradient = useSyncExternalStore(subscribe, () => (c ? gradients.get(c.id) : undefined))
  if (c && !gradient) load(c)
  return gradient
}
