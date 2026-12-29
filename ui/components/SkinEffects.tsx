import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react'
import { startAurora, type Aurora as Lights } from '../lib/aurora'
import { useStore } from '../lib/store'
import { skinById } from '../styles/skins'

/* Decorations for skins that have them, all CSS animation and never catching the mouse. data-fx-anim: 'on'
   moves, 'paused' freezes (window minimized), 'off' is a still version. */

/**
 * True unless the window is minimized (hidden). Not tied to focus: streamers capture the window in
 * OBS while they play, and the background should keep moving on stream.
 */
function useAwake(): boolean {
  const check = (): boolean => document.visibilityState === 'visible'
  const [awake, setAwake] = useState(check)
  useEffect(() => {
    const update = (): void => setAwake(check())
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return awake
}

function useReducedMotion(): boolean {
  const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined
  const [reduced, setReduced] = useState(!!query?.matches)
  useEffect(() => {
    if (!query) return
    const update = (): void => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [query])
  return reduced
}

export function SkinEffects(): JSX.Element | null {
  const theme = useStore((s) => s.settings?.theme)
  const animate = useStore((s) => s.settings?.skinEffects ?? true)
  const fx = skinById(theme).effects
  const awake = useAwake()
  const reduced = useReducedMotion()
  const moving = !!fx && animate && !reduced
  const state = !moving ? 'off' : awake ? 'on' : 'paused'

  useEffect(() => {
    const root = document.documentElement
    if (fx) {
      root.dataset.fx = fx
      root.dataset.fxAnim = state
    } else {
      delete root.dataset.fx
      delete root.dataset.fxAnim
    }
  }, [fx, state])

  if (fx === 'night') return <NightSky moving={moving} />
  if (fx === 'aurora') return <Aurora state={state} light={!!skinById(theme).light} />
  return null
}

// The Nameless (assets/icon.svg), drawn here so its eyes can move
type Pose = 'hidden' | 'peek' | 'tilt' | 'up' | 'cheer'
const CHEER_MS = 4200
const between = (a: number, b: number): number => a + Math.random() * (b - a)

// still on purpose: twinkling would make the window redraw all the time
const SKY = (() => {
  let seed = 11
  const rnd = (): number => (seed = (seed * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: 46 }, () => ({
    left: `${(rnd() * 100).toFixed(2)}%`, top: `${(rnd() * 92).toFixed(2)}%`, '--s': rnd() > 0.8 ? '2px' : '1px', opacity: +(0.25 + rnd() * 0.5).toFixed(2)
  }) as CSSProperties)
})()

/** MCC Black / MCC Light: northern lights (lib/aurora.ts), and the logo peeking out from the bottom of the window. */
function Aurora({ state, light }: { state: 'on' | 'paused' | 'off'; light: boolean }): JSX.Element {
  const [pose, setPose] = useState<Pose>('hidden')
  // where it comes up, in % from the right; changes only while it's hidden
  const [spot, setSpot] = useState(6)
  // the newest sub or gift, so the logo can cheer for it
  const cheerFor = useStore((s) => s.events.findLast((e) => !e.history && (e.type === 'sub' || e.type === 'gift'))?.id ?? '')
  const canvas = useRef<HTMLCanvasElement>(null)
  const lights = useRef<Lights | null>(null)
  useEffect(() => {
    if (!canvas.current) return
    lights.current = startAurora(canvas.current, light)
    canvas.current.hidden = !lights.current
    return () => { lights.current?.stop(); lights.current = null }
  }, [light])
  // after the one above, so a new skin's lights start moving too
  useEffect(() => lights.current?.move(state === 'on'), [state, light])

  // subs from before the skin came on don't count
  const [cheered, setCheered] = useState(cheerFor)

  useEffect(() => {
    if (state !== 'on') return
    let t: ReturnType<typeof setTimeout>
    const go = (steps: [Pose, number][]): void => {
      const [first, ...rest] = steps
      if (!first) return hide()
      setPose(first[0])
      t = setTimeout(() => go(rest), first[1])
    }
    const hide = (): void => {
      setPose('hidden')
      t = setTimeout(() => {
        setSpot(between(4, 38))
        // a moment to move over before it comes up
        t = setTimeout(() => go([['peek', between(2500, 4000)], ['tilt', between(1200, 2200)], ['up', between(2500, 4500)]]), 100)
      }, between(9000, 18_000))
    }
    if (cheerFor && cheerFor !== cheered) {
      go([['cheer', CHEER_MS]])
      lights.current?.flare()
    } else hide()
    setCheered(cheerFor)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, cheerFor])

  // Animate Skin off: it just looks over the edge
  const shown = state === 'off' ? 'peek' : pose
  return (
    <div className="fx-aurora" aria-hidden="true">
      {/* a canvas keeps its light or dark for good, so each tone gets its own */}
      <canvas key={String(light)} ref={canvas} />
      {!light && <div className="fx-sky">{SKY.map((style, i) => <i key={i} style={style} />)}</div>}
      <div className={`fx-nameless ${shown}`} style={{ right: `${state === 'off' ? 6 : spot}%` }}>
        <svg viewBox="4 2.500 56 60">
          <defs>
            <linearGradient id="fx-hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="fx-hood-a" /><stop offset="1" className="fx-hood-b" /></linearGradient>
          </defs>
          <path d="M32 7C18 7 10 19 10 33c0 8 3 14 7 18l-4 7 11-4c2.500 1 5 1.300 8 1.300 14 0 22-10.500 22-22.300C54 19 46 7 32 7Z" fill="url(#fx-hood)" />
          <path className="fx-face" d="M32 18.500c-9.500 0-15 7.800-15 15.500 0 7.300 6.300 12 15 12s15-4.700 15-12c0-7.700-5.500-15.500-15-15.500Z" />
          <g className="fx-eyes">
            {shown === 'cheer'
              ? <path className="fx-smile" d="M22.500 34.500q3.500-5 7 0M34.500 34.500q3.500-5 7 0" />
              : <g className="fx-lids"><path d="M21.500 33.400 30.200 30.400v5h-6.600Z" /><path d="M42.500 33.400 33.800 30.400v5h6.600Z" /></g>}
          </g>
        </svg>
      </div>
    </div>
  )
}

/* Tokyo Moonlight: a moon, faint stars and slow clouds behind the chat. A fixed random layout, so it looks the
   same every time and never jumps on a re-render. */
const CLOUD = 'M30 70 C10 70 4 52 18 45 C14 27 36 18 51 28 C57 10 87 5 99 22 C111 8 141 12 143 32 C161 25 185 38 178 54 C193 57 191 70 176 70 Z'
const CLOUDS = (() => {
  let seed = 23
  const rnd = (): number => (seed = (seed * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: 9 }, (_, i) => {
    // the first two drift at the moon's height so they cross it now and then
    const near = i < 2
    const w = near ? 150 + rnd() * 60 : 140 + rnd() * 220
    return {
      top: near ? `${70 + i * 45}px` : `${(15 + rnd() * 75).toFixed(1)}%`,
      width: `${w.toFixed(0)}px`,
      opacity: +((near ? 0.55 : 0.22) + rnd() * 0.25).toFixed(2),
      // bigger clouds look closer, so they move a bit faster
      '--dur': `${(260 - w * 0.35 + rnd() * 60).toFixed(0)}s`,
      '--delay': `-${(rnd() * 260).toFixed(0)}s`,
      zIndex: near ? 2 : 0
    } as CSSProperties
  })
})()
const STARS = (() => {
  let seed = 5
  const rnd = (): number => (seed = (seed * 9301 + 49297) % 233280) / 233280
  return Array.from({ length: 34 }, () => ({
    left: `${(rnd() * 100).toFixed(2)}%`,
    // mostly near the top, where the sky is darkest
    top: `${(rnd() ** 1.6 * 70).toFixed(2)}%`,
    '--s': `${(1 + rnd() * 1.6).toFixed(1)}px`,
    '--tw': `${(2.5 + rnd() * 4).toFixed(1)}s`,
    '--tw-delay': `-${(rnd() * 6).toFixed(1)}s`
  }) as CSSProperties)
})()

function NightSky({ moving }: { moving: boolean }): JSX.Element {
  return (
    <div className="fx-night" aria-hidden="true">
      <div className="fx-stars">{STARS.map((style, i) => <i key={i} style={style} />)}</div>
      <div className="fx-moon">
        <svg viewBox="0 0 100 100">
          <defs>
            <radialGradient id="fx-moon-face" cx="38%" cy="35%" r="70%">
              <stop offset="0" stopColor="#fbf9ff" />
              <stop offset="0.6" stopColor="#e4dcfa" />
              <stop offset="1" stopColor="#b9a8e6" />
            </radialGradient>
          </defs>
          <circle cx="50" cy="50" r="40" fill="url(#fx-moon-face)" />
          {/* craters */}
          <g fill="#a593d6" opacity="0.35">
            <circle cx="36" cy="40" r="7" />
            <circle cx="60" cy="30" r="4" />
            <circle cx="62" cy="58" r="9" />
            <circle cx="40" cy="66" r="4.5" />
            <circle cx="72" cy="44" r="2.8" />
          </g>
        </svg>
      </div>
      <div className={moving ? 'fx-clouds' : 'fx-clouds still'}>
        {CLOUDS.map((style, i) => (
          <svg key={i} className="fx-cloud" style={style} viewBox="0 0 200 80"><path d={CLOUD} /></svg>
        ))}
      </div>
    </div>
  )
}
