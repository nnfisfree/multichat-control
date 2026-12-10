import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import type { Pinata, PinataHitLevel, PinataReward } from '../../shared/types'
import { useStore } from '../lib/store'
import type { Tab } from './Tabs'

/*
 * Twitch's Piñata, the way twitch.tv draws it on top of chat. The goat, its cracks, the hit markers
 * and the break are Twitch's own files, loaded from Twitch's public image server like emotes and
 * badges are (nothing of Twitch's is shipped in the app). Sizes, colours, swing physics, timings and
 * wording follow twitch.tv's own code. Texts use the app's chat font, the timer its interface font.
 */

const CDN = 'https://static-cdn.jtvnw.net/twilight-static-assets/'
const STAGE_IMG = ['Pinata_Stage1', 'Pinata_Stage2', 'Pinata_Stage3']
const STAGE_CLASS = ['healthy', 'deteriorated', 'almost']
const HIT_TEXT: Record<PinataHitLevel, (n: string) => string> = { swing: (n) => `${n} swung`, whack: (n) => `${n} whacked`, slam: (n) => `${n} SLAMMED`, smash: (n) => `${n} SMASHED` }
const RANK: Record<PinataHitLevel, number> = { swing: 0, whack: 1, slam: 2, smash: 3 }
const PULSE: Record<PinataHitLevel, [number, number]> = { swing: [80, 0.4], whack: [110, 0.6], slam: [150, 0.8], smash: [200, 1] }
const MARKER_PX: Record<PinataHitLevel, number> = { swing: 52, whack: 68, slam: 88, smash: 116 }
const MARKERS = ['pinata-hit-marker-63', 'pinata-hit-marker-64', 'pinata-hit-marker-65']
const BITS: Record<PinataHitLevel, number> = { swing: 6, whack: 9, slam: 13, smash: 18 }
const IDLE = ['Sub, Gift, or use Bits to swing', 'Rally together to unleash rewards!']
const PAPER = ['#ffffff', '#f3ecf7', '#c9b2f5', '#9d7cf0', '#7b4fe0']
// past the timer by this much with no break reported: it ran out
const EXPIRE_GRACE_MS = 1500

// ---- swing physics, as twitch.tv does it ----
const EASE_IN_OUT = 'ease-in-out', STRIKE = 'cubic-bezier(0.36, 0.07, 0.19, 0.97)', LINEAR = 'linear'
const kf = (offset: number, deg: number, easing: string): Keyframe => ({ offset, transform: `rotate(${deg}deg)`, easing })
const steps = (decay: number, x: number): number => Math.max(1, Math.ceil(Math.log(x) / Math.log(1 - decay)))
interface SwingProfile { peak: number; samples: { ms: number; deg: number }[]; timelineMs: number }
function swingProfile(peak: number, decay: number, periodMs = 600): SwingProfile {
  const at = (r: number): number => { const n = 5 + (peak - 5) * Math.pow(1 - decay, r); return r % 2 === 0 ? n : -n }
  const t = Math.max(steps(decay, 0.05), steps(0.14, 0.45)), samples: SwingProfile['samples'] = []
  let i = 0
  for (let r = 0; r < t; r++) {
    const o = at(r), s = r === t - 1 ? (t % 2 === 0 ? 5 : -5) : at(r + 1)
    const l = (2800 + (periodMs - 2800) * Math.pow(0.86, r)) / 2
    for (let e = 15; e < l - 7.5; e += 15) samples.push({ ms: i + e, deg: o + (s - o) * (1 - Math.cos(Math.PI * e / l)) / 2 })
    i += l
    samples.push({ ms: i, deg: s })
  }
  return { peak, samples, timelineMs: 150 + samples[samples.length - 1].ms }
}
const SWINGS: Record<PinataHitLevel, SwingProfile> = {
  swing: swingProfile(46, 0.46), whack: swingProfile(46, 0.46), slam: swingProfile(62, 0.44), smash: swingProfile(78, 0.42)
}
// settling to still before it bursts: three shrinking half swings over 2.4 s
const SETTLE = ((): { offset: number; a: number }[] => {
  const w = [0, 1, 2].map((t) => Math.pow(1.25, t)), sum = w.reduce((a, b) => a + b, 0), amp = (t: number): number => (t % 2 === 0 ? 1 : -1) * Math.pow(0.5, t), out: { offset: number; a: number }[] = []
  let s = 0
  w.forEach((wt, t) => {
    const last = t === 2, a0 = amp(t), a1 = last ? 0 : amp(t + 1), frac = wt / sum, d = 2400 * frac
    for (let e = 15; e < d - 7.5; e += 15) { const n = e / d, r = t === 0 ? Math.sin(Math.PI / 2 * n) : (1 - Math.cos(Math.PI * n)) / 2; out.push({ offset: s + e / 2400, a: a0 + (a1 - a0) * r }) }
    s += frac
    out.push({ offset: last ? 1 : s, a: a1 })
  })
  return out
})()

const reducedMotion = (): boolean => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const clock = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}s` }
const mmss = (ms: number): string => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

function video(className: string, name: string, hevc = `${name}-hevc.mov`): HTMLVideoElement {
  const v = document.createElement('video')
  v.className = className
  v.muted = true
  v.autoplay = true
  v.playsInline = true
  v.setAttribute('aria-hidden', 'true')
  v.innerHTML = `<source src="${CDN}${hevc}" type='video/mp4; codecs="hvc1"'><source src="${CDN}${name}.webm" type="video/webm">`
  return v
}

type Phase = 'live' | 'breaking' | 'expiring' | 'done'
type Panel = { big?: string; name?: string; action?: string; sub?: string; emote?: PinataReward; ms?: number }
type Line = { kind: 'hit'; text: string; level: PinataHitLevel } | { kind: 'note'; text: string }

/** On top of chat while a Twitch Piñata is up; hides the Hype Train and pinned bars meanwhile. */
export function PinataBanner({ tab }: { tab: Tab }): JSX.Element | null {
  const pinata = useStore((s) => s.pinata)
  // once its ending has played it slides away, even while the engine still holds on to it
  const [endedId, setEndedId] = useState<string | null>(null)
  const visible = !!pinata && pinata.id !== endedId && (tab === 'all' || tab === pinata.platform)
  // like the event pop-ups: slides down from the top when it appears and back up when it goes
  const [shown, setShown] = useState<Pinata | null>(visible ? pinata : null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (visible) {
      setShown(pinata)
      setLeaving(false)
      return
    }
    if (!shown) return
    setLeaving(true)
    const t = setTimeout(() => { setShown(null); setLeaving(false) }, reducedMotion() ? 0 : 650)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pinata])
  if (!shown) return null
  // the banner keeps playing its ending even if the state goes away; a new Piñata starts fresh
  return (
    <div className={leaving ? 'pinata-slot leaving' : 'pinata-slot'}>
      <div className="pinata-slot-inner"><Banner key={shown.id} pinata={shown} onDone={() => setEndedId(shown.id)} /></div>
    </div>
  )
}

function Banner({ pinata, onDone }: { pinata: Pinata; onDone: () => void }): JSX.Element | null {
  const latest = useRef(pinata)
  latest.current = pinata
  const swingEl = useRef<HTMLDivElement>(null)
  const band = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const fx = useRef<HTMLDivElement>(null)
  const lift = useRef<HTMLDivElement>(null)
  const anim = useRef<Animation | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const [now, setNow] = useState(Date.now())
  // what was left when it broke stays on the clock instead of jumping to 0:00
  const left = useRef(0)
  const [phase, setPhase] = useState<Phase>('live')
  const [line, setLine] = useState(IDLE[0])
  const [swap, setSwap] = useState(false)
  const [headGone, setHeadGone] = useState(false)
  const [goatGone, setGoatGone] = useState(false)
  // the break video took the goat's place
  const [burst, setBurst] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [stage, setStage] = useState(pinata.stage)
  const [extend, setExtend] = useState<{ text: string; n: number } | null>(null)

  const later = useCallback((ms: number, f: () => void) => { timers.current.push(setTimeout(f, ms)) }, [])
  useEffect(() => () => { timers.current.forEach(clearTimeout); anim.current?.cancel() }, [])

  // ---- swinging ----
  const angleNow = (): number => {
    const el = swingEl.current
    const m = el ? /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform) : null
    if (!m) return 0
    const [a, b] = m[1].split(',').map(Number.parseFloat)
    return Math.atan2(b, a) * 180 / Math.PI
  }
  const run = (frames: Keyframe[], opts: KeyframeAnimationOptions): Animation | null => {
    if (!swingEl.current || reducedMotion()) return null
    anim.current?.cancel()
    anim.current = swingEl.current.animate(frames, opts)
    return anim.current
  }
  const idle = (from: number): void => {
    const n = Math.min(5, Math.max(-5, from)), to = n <= 0 ? 5 : -5
    run([kf(0, n, EASE_IN_OUT), kf(0.5, to, EASE_IN_OUT), kf(1, n, EASE_IN_OUT)], { duration: 2800, iterations: Infinity })
  }
  const swingGen = useRef(0)
  const swing = (level: PinataHitLevel): void => {
    const p = SWINGS[level], dir = Math.random() < 0.5 ? -1 : 1
    const frames = [kf(0, angleNow(), STRIKE), kf(150 / p.timelineMs, p.peak * dir, STRIKE), ...p.samples.map((s) => kf((150 + s.ms) / p.timelineMs, Math.round(s.deg * dir * 100) / 100, LINEAR))]
    const gen = ++swingGen.current
    const a = run(frames, { duration: Math.round(p.timelineMs), fill: 'both' })
    if (a) a.onfinish = () => { if (gen === swingGen.current && phaseRef.current === 'live') idle(angleNow()) }
  }
  const phaseRef = useRef<Phase>('live')
  phaseRef.current = phase
  useEffect(() => { idle(-5) }, [])
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => { if (phase === 'done') done.current() }, [phase])

  // ---- effects ----
  const add = (parent: HTMLElement | null, el: HTMLElement, ms: number): void => {
    if (!parent) return
    parent.appendChild(el)
    later(ms, () => el.remove())
  }
  const paper = (count: number, firework: boolean): void => {
    if (reducedMotion()) return
    for (let i = 0; i < count; i++) {
      const b = document.createElement('i')
      b.className = 'pinata-bit'
      const a = firework ? Math.random() * Math.PI * 2 : Math.PI * (0.55 + Math.random() * 0.9), d = (firework ? 80 : 40) + Math.random() * (firework ? 140 : 90), w = 4 + Math.random() * 6
      b.style.cssText = `width:${w}px;height:${w * 0.6}px;background:${PAPER[i % PAPER.length]};--o:${0.7 + Math.random() * 0.3};--d:${900 + Math.random() * 700}ms;--oy:${firework ? 0 : 50}px;--mx:${Math.cos(a) * d * 0.5}px;--my:${Math.sin(a) * d * 0.5 + (firework ? 0 : 50)}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d + 90}px;--rot:${(Math.random() - 0.5) * 900}deg`
      add(fx.current, b, 1700)
    }
  }
  const hitEffects = (level: PinataHitLevel): void => {
    swing(level)
    const [size, op] = PULSE[level], p = document.createElement('i')
    p.className = 'pinata-pulse'
    p.style.cssText = `width:${size}px;height:${size}px;--op:${op}`
    add(band.current, p, 1000)
    if (!reducedMotion()) {
      const m = video('pinata-marker', MARKERS[Math.floor(Math.random() * MARKERS.length)]), px = MARKER_PX[level]
      m.style.cssText = `width:${px}px;height:${px}px;left:calc(50% + ${(Math.random() - 0.5) * 70}px);top:${70 + Math.random() * 40}px`
      add(fx.current, m, 900)
    }
    paper(BITS[level], false)
  }

  // ---- the line in the header: hits queue (2 s each, quicker when busy), otherwise two texts take turns ----
  const queue = useRef<Line[]>([])
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showingIdle = useRef(true)
  const idleIdx = useRef(1)
  const hitDelay = useRef(2000)
  const show = (text: string): void => {
    setSwap(true)
    later(150, () => { setLine(text); setSwap(false) })
  }
  const next = (): void => {
    if (msgTimer.current) clearTimeout(msgTimer.current)
    msgTimer.current = null
    if (phaseRef.current !== 'live') return
    const item = queue.current.shift()
    if (!item) {
      hitDelay.current = 2000
      showingIdle.current = true
      show(IDLE[idleIdx.current])
      idleIdx.current = (idleIdx.current + 1) % IDLE.length
      msgTimer.current = setTimeout(next, 10_000)
      return
    }
    showingIdle.current = false
    show(item.text)
    if (item.kind === 'hit') hitEffects(item.level)
    msgTimer.current = setTimeout(next, item.kind === 'hit' ? hitDelay.current : 2000)
  }
  const enqueue = (item: Line, front = false): void => {
    if (front) queue.current.unshift(item)
    else queue.current.push(item)
    const hits = queue.current.filter((q) => q.kind === 'hit') as Extract<Line, { kind: 'hit' }>[]
    if (hits.length > 20) {
      const low = hits.reduce((a, b) => (RANK[b.level] < RANK[a.level] ? b : a))
      queue.current.splice(queue.current.indexOf(low), 1)
    }
    const n = Math.min(hits.length, 20)
    hitDelay.current = Math.min(hitDelay.current, n >= 10 ? 500 : n >= 5 ? 1000 : 2000)
    if (showingIdle.current || !msgTimer.current) next()
  }
  useEffect(() => {
    msgTimer.current = setTimeout(next, 10_000)
    return () => { if (msgTimer.current) clearTimeout(msgTimer.current) }
  }, [])

  // new hits since the last update (the ones already there when the banner opened don't replay)
  const played = useRef(new Set(pinata.hits.map((h) => h.id)))
  useEffect(() => {
    if (phase !== 'live') return
    for (const h of pinata.hits) {
      if (played.current.has(h.id)) continue
      played.current.add(h.id)
      enqueue({ kind: 'hit', text: HIT_TEXT[h.level](h.name), level: h.level })
    }
  }, [pinata.hits])

  // a bigger crack: Twitch's crack flash over the band and a burst of paper
  useEffect(() => {
    if (pinata.stage <= stage || phase !== 'live') return
    setStage(pinata.stage)
    if (!reducedMotion()) add(band.current, video('pinata-cracks', 'pinata-damage-cracks-v1'), 2000)
    paper(26, true)
  }, [pinata.stage])

  // time added: a green "+0:15" pops next to the timer
  const lastExpiry = useRef(pinata.expiresAt)
  useEffect(() => {
    const added = pinata.expiresAt - lastExpiry.current
    lastExpiry.current = pinata.expiresAt
    if (added >= 1000 && phase === 'live') setExtend((e) => ({ text: `+${mmss(added)}`, n: (e?.n ?? 0) + 1 }))
  }, [pinata.expiresAt])

  // the clock, plus "Time's running out" for the last 10 seconds
  const runningOut = useRef(false)
  useEffect(() => {
    if (phase !== 'live') return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [phase])
  useEffect(() => {
    const left = pinata.expiresAt - now
    if (phase !== 'live') return
    if (left <= 10_000 && left > 0 && !runningOut.current) {
      runningOut.current = true
      enqueue({ kind: 'note', text: "Time's running out to swing!" }, true)
    }
    if (left > 10_000) runningOut.current = false
  }, [now])

  // ---- endings ----
  const panels = (): Panel[] => {
    const p = latest.current, list: Panel[] = []
    if (p.breaker) list.push({ name: p.breaker, action: 'landed the final swing!' })
    if (p.contributors >= 3) list.push({ big: `${p.contributors} Viewers swung together!` })
    // the emote everyone in chat gets for 24 hours: the channel's own, or Twitch's default
    const win = p.rewards?.win
    list.push({ big: 'Look what fell out!', emote: win, sub: win ? (win.name ? `${win.name} for everyone for 24 hours!` : 'An emote for everyone for 24 hours!') : undefined, ms: win ? 5000 : 3000 })
    if (p.followUpTrain) list.push({ big: 'Keep the hype up!', sub: "The Piñata's kicking off a Hype Train!" })
    return list
  }
  const playPanels = (i: number): void => {
    // the follow-up train can be reported while the panels play, so the list is read each time
    const list = panels()
    if (i >= list.length) return setPhase('done')
    setPanel(list[i])
    later(list[i].ms ?? 3000, () => playPanels(i + 1))
  }
  const startBreak = (): void => {
    setPhase('breaking')
    if (msgTimer.current) clearTimeout(msgTimer.current)
    queue.current = []
    if (stage < 2) setStage(2)
    const burstOpen = (): void => {
      const v = video('', 'Pinata_Stage4', 'Pinata_Stage4.mov')
      v.addEventListener('playing', () => { setBurst(true); setHeadGone(true) }, { once: true })
      v.addEventListener('error', () => setHeadGone(true), { once: true })
      box.current?.appendChild(v)
      later(4200, () => playPanels(0))
    }
    const from = angleNow()
    const a = run([kf(0, from, LINEAR), ...SETTLE.map((s) => kf(s.offset, Math.round(from * s.a * 100) / 100, LINEAR))], { duration: 2400, fill: 'both' })
    if (a) a.onfinish = () => later(400, burstOpen)
    else burstOpen()
  }
  const startExpire = (): void => {
    setPhase('expiring')
    if (msgTimer.current) clearTimeout(msgTimer.current)
    queue.current = []
    run([kf(0, angleNow(), 'ease-out'), kf(1, 0, 'ease-out')], { duration: 900, fill: 'both' })
    later(500, () => lift.current?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-165px)' }], { duration: reducedMotion() ? 0 : 500, easing: 'ease-in', fill: 'forwards' }))
    later(1000, () => setGoatGone(true))
    later(1500, () => {
      setHeadGone(true)
      const n = latest.current.contributors, lose = latest.current.rewards?.lose
      // what the swingers get for trying
      setPanel({ big: "Time's up", sub: n >= 3 ? `${n} of you swung together!` : lose ? `${lose.name} for everyone who swung` : undefined, emote: lose })
    })
    later(7500, () => setPhase('done'))
  }
  useLayoutEffect(() => {
    if (phase !== 'live') return
    if (pinata.outcome === 'broken') startBreak()
    else if (pinata.outcome === 'expired' || now > pinata.expiresAt + EXPIRE_GRACE_MS) startExpire()
  }, [pinata.outcome, now])

  const showGoat = !collapsed && !goatGone
  return (
    <section className={`pinata ${STAGE_CLASS[stage]}${collapsed ? ' collapsed' : ''}${showGoat ? ' with-goat' : ''}`} aria-label="Piñata">
      <div className="pinata-band" ref={band} />
      <div className="pinata-goat-clip" aria-hidden="true">
        <div className="pinata-goat-lift" ref={lift}>
          <div className="pinata-goat-swing" ref={swingEl} hidden={!showGoat}>
            <div className="pinata-goat" ref={box}>
              {!burst && (
                <picture key={stage}>
                  <source srcSet={`${CDN}${STAGE_IMG[stage]}.avif`} type="image/avif" />
                  <img src={`${CDN}${STAGE_IMG[stage]}.png`} alt="" />
                </picture>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="pinata-fx" ref={fx} aria-hidden="true" />
      <div className={`pinata-head${headGone ? ' gone' : ''}`}>
        <div className={`pinata-line${swap ? ' swap' : ''}`} role="status" aria-live="polite">{phase === 'live' ? line : ''}</div>
        <span className="pinata-timer">
          {extend && <span key={extend.n} className="pinata-extend">{extend.text}</span>}
          <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5 2h10v3.2c0 1.6-1 2.9-2.6 4.8 1.6 1.9 2.6 3.2 2.6 4.8V18H5v-3.2c0-1.6 1-2.9 2.6-4.8C6 8.1 5 6.8 5 5.2zm2 2v1.2c0 .8.7 1.8 2.3 3.5h1.4C12.3 7 13 6 13 5.2V4z" /></svg>
          {clock(phase === 'live' && pinata.outcome === 'live' ? (left.current = pinata.expiresAt - now) : pinata.outcome === 'broken' ? left.current : 0)}
        </span>
        <button className="pinata-chev" title={collapsed ? 'Show the Piñata' : 'Hide the Piñata'} aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>
          <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true" style={{ transform: collapsed ? 'rotate(180deg)' : undefined }}><path d="M10 12.6 4.7 7.3l1.4-1.4L10 9.8l3.9-3.9 1.4 1.4z" /></svg>
        </button>
      </div>
      {panel && (
        <div className="pinata-ending" key={`${panel.big ?? ''}${panel.name ?? ''}`}>
          <img className="pinata-aura" src={`${CDN}Pinata_EndingPanelAura.png`} alt="" onError={(e) => e.currentTarget.remove()} />
          {panel.emote && <Reward emote={panel.emote} />}
          <div className="pinata-ending-body">
            {panel.name && <div className="pinata-e-name">{panel.name}</div>}
            {panel.action && <div className="pinata-e-action">{panel.action}</div>}
            {panel.big && <div className="pinata-e-big">{panel.big}</div>}
            {panel.sub && <div className="pinata-e-sub">{panel.sub}</div>}
          </div>
        </div>
      )}
    </section>
  )
}

/** The reward emote at the side of an ending panel; gone if it won't load. */
function Reward({ emote }: { emote: PinataReward }): JSX.Element | null {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <img className="pinata-reward" src={emote.url} alt={emote.name} title={emote.name || undefined} onError={() => setFailed(true)} />
}
