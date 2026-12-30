import { useEffect, useRef, useState, type JSX } from 'react'
import { animationPref, tipSourceOn, type AnimationKind, type Settings, type StreamEvent, type TipAnimationSource } from '../../shared/types'
import { inEventsTab } from '../../shared/event-prefs'
import { firstSighting } from '../../shared/events'
import { clearConfettiSides, confettiSides } from '../lib/confetti'
import { playDrop } from '../lib/drops'
import { getState, useStore } from '../lib/store'

// too old to celebrate, like after a reconnect

const FRESH_MS = 60000

// let it fall for a bit before the next one

const CONFETTI_SETTLE_MS = 3500

// or a busy stream would play for minutes

const MAX_WAITING = 12

// Twitch and an alert service can both report it

const SAME_EVENT_MS = 15000

interface Item { kind: AnimationKind; seconds: number; strength: number; symbol?: string }

const TWITCH_KINDS: AnimationKind[] = ['follow', 'bits', 'gifts']

const bitsOf = (e: StreamEvent): number => Number(/^([\d,.\s]+)/.exec(e.amount ?? '')?.[1]?.replace(/\D/g, '') || 0)
const giftsOf = (e: StreamEvent): number => Number(/^gifted (\d+) subs?\b/i.exec(e.text)?.[1] ?? 0)

/** "$10.00", "25,00 €", "1.234,56 €". The last sign is the decimal point if one or two digits follow. */

export function moneyOf(amount: string | undefined): number {
  const raw = /\d[\d.,\s  ]*/.exec(amount ?? '')?.[0].replace(/[\s  ]/g, '').replace(/[.,]$/, '')
  if (!raw) return 0
  const sep = Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(','))
  const decimals = sep >= 0 && raw.length - sep - 1 <= 2
  const whole = (decimals ? raw.slice(0, sep) : raw).replace(/\D/g, '')
  return Number(`${whole || '0'}${decimals ? `.${raw.slice(sep + 1)}` : ''}`) || 0
}

/** "$" for any dollar */

const symbolOf = (amount: string | undefined): string => {
  const sign = (amount ?? '').replace(/[\d.,\s  -]/g, '')
  return !sign || sign.includes('$') ? '$' : sign.slice(0, 3)
}

/** no shop sales */

const tipSource = (e: StreamEvent): TipAnimationSource | undefined =>
  e.type !== 'donation' ? undefined
    : (e.source === 'streamelements' || e.source === 'streamlabs' || e.source === 'fourthwall') && /^donated/i.test(e.text) ? e.source
      : e.source === 'buymeacoffee' && /^bought (a|\d+) coffees?$/i.test(e.text) ? 'buymeacoffee'
        : undefined

function itemFor(e: StreamEvent, s: Settings): Item | null {
  const make = (kind: AnimationKind, amount: number, strength: number, symbol?: string): Item | null => {
    const p = animationPref(s, kind)
    if (!p.on || (kind !== 'follow' && (amount <= 0 || amount < p.min))) return null
    return { kind, seconds: p.seconds, strength: Math.max(0, Math.min(1, strength)), symbol }
  }
  const tip = tipSource(e)
  if (tip) {
    if (!tipSourceOn(animationPref(s, 'tips'), tip)) return null
    const money = moneyOf(e.amount)

    // 1 is light, 100 is full

    return make('tips', money, Math.log10(Math.max(1, money)) / 2, symbolOf(e.amount))
  }

  // nothing from BMC or Fourthwall

  if (e.platform !== 'twitch' || e.type === 'donation' || e.source === 'buymeacoffee' || e.source === 'fourthwall') return null
  if (e.type === 'follow') return make('follow', 1, 1)
  if (e.type === 'cheer' || e.type === 'bits') {
    const bits = bitsOf(e)

    // 1 is light, 10,000 is full

    return make('bits', bits, Math.log10(Math.max(1, bits)) / 4)
  }
  if (e.type === 'gift') {

    // only gift bombs, never single gifts

    const subs = giftsOf(e)

    // 5 is light, 100 is full

    return make('gifts', subs, Math.log10(Math.max(1, subs / 5)) / Math.log10(20))
  }
  return null
}

const sameKey = (e: StreamEvent, kind: AnimationKind): string | null =>
  kind === 'follow' ? null : `${kind}|${(e.actor ?? '').toLowerCase()}|${kind === 'tips' ? moneyOf(e.amount) : kind === 'bits' ? bitsOf(e) : giftsOf(e)}`

/** One at a time and only live ones. Twitch's only show on All and Twitch, tips everywhere. */

export function Celebrations({ twitchVisible, covered }: { twitchVisible: boolean; covered: boolean }): JSX.Element {
  const events = useStore((s) => s.events)
  const animations = useStore((s) => s.settings?.animations)
  const layer = useRef<HTMLDivElement>(null)
  const seen = useRef<Set<string> | null>(null)
  const queue = useRef<Item[]>([])
  const recent = useRef(new Map<string, number>())

  // what plays now and how to stop it

  const current = useRef<{ kind: AnimationKind; stop(): void } | null>(null)
  const [playing, setPlaying] = useState<AnimationKind | null>(null)
  const view = useRef({ twitchVisible, covered })
  view.current = { twitchVisible, covered }

  const next = useRef<() => void>(() => {})
  next.current = (): void => {
    if (current.current || !layer.current) return
    const item = queue.current.shift()
    if (!item) return
    const done = (): void => {
      current.current = null
      setPlaying(null)
      next.current()
    }
    if (item.kind === 'follow') {

      // it covers the whole window, so only when Twitch is on screen

      if (!view.current.twitchVisible || view.current.covered) return next.current()
      const stopVolleys = confettiSides(item.seconds)
      const t = setTimeout(done, Math.max(1, item.seconds) * 1000 + CONFETTI_SETTLE_MS)
      current.current = { kind: 'follow', stop: () => { clearTimeout(t); stopVolleys(); clearConfettiSides() } }
    } else {
      const stop = playDrop(layer.current, item.kind === 'tips' ? 'money' : item.kind, item, done)
      current.current = { kind: item.kind, stop }
    }
    setPlaying(item.kind)
  }

  useEffect(() => {
    if (!seen.current) {

      // nothing from before the start

      seen.current = new Set(events.map((e) => e.id))
      return
    }
    const now = Date.now()
    const settings = getState().settings!
    for (const e of events) {
      if (!firstSighting(seen.current, e)) continue
      if (e.history || now - e.ts > FRESH_MS || !inEventsTab(settings, e)) continue
      const item = itemFor(e, settings)
      if (!item) continue

      // follows share one burst

      if (item.kind === 'follow' && queue.current.at(-1)?.kind === 'follow') continue
      const key = sameKey(e, item.kind)
      if (key) {
        const before = recent.current.get(key)
        recent.current.set(key, now)
        if (before && now - before < SAME_EVENT_MS) continue
      }
      if (queue.current.length >= MAX_WAITING) continue
      queue.current.push(item)
    }
    for (const [k, t] of recent.current) if (now - t > SAME_EVENT_MS) recent.current.delete(k)
    next.current()
  }, [events])

  // switched off: stop it and forget the ones waiting

  useEffect(() => {
    const s = { animations } as Pick<Settings, 'animations'>
    queue.current = queue.current.filter((i) => animationPref(s, i.kind).on)
    const c = current.current
    if (c && !animationPref(s, c.kind).on) {
      c.stop()
      current.current = null
      setPlaying(null)
      next.current()
    }
  }, [animations])

  // no confetti over Settings

  useEffect(() => {
    if (covered) clearConfettiSides()
  }, [covered])

  // start where the chat starts, below the bars

  useEffect(() => {
    const el = layer.current
    const area = el?.parentElement?.querySelector<HTMLElement>('.chat-area')
    if (!el || !area) return
    const clip = (): void => { el.style.clipPath = `inset(${area.offsetTop}px 0 0 0)` }
    clip()
    const ro = new ResizeObserver(clip)
    ro.observe(area)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => () => current.current?.stop(), [])

  const hidden = covered || (playing !== null && TWITCH_KINDS.includes(playing) && !twitchVisible)
  return <div ref={layer} className={hidden ? 'drop-layer off' : 'drop-layer'} aria-hidden="true" />
}
