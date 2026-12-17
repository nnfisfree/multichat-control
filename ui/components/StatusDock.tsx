import { useEffect, useRef, useState, type JSX } from 'react'
import { PLATFORM_LABEL, PLATFORMS, STREAM_APPS, type ObsStats } from '../../shared/types'
import { connected, useStore } from '../lib/store'
import { PlatformIcon, StreamAppLogo } from './Icons'
import { formatCount, Heart, shortCount, Star, useChannelStats, type ChannelNumbers } from './ChannelNumbers'
import { ObsGraph, recordObsSample } from './ObsGraph'

/** Ticks every second while we're live or recording. */
function useSecondTick(on: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    // poll at 250ms so the display flips right on the second boundary, never skips or stalls
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [on])
  return now
}

// OBS reports uptime every 2s and we keep counting locally in between. A fresh report can be a hair
// behind our local count, so never step backwards; a big drop means a new stream, so reset then.
let lastUptime = 0
const running = (durationMs: number, at: number, now: number): number => {
  const t = durationMs + Math.max(0, Math.min(now - at, 10000))
  if (t < lastUptime && lastUptime - t < 3000) return lastUptime
  lastUptime = t
  return t
}

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const pct = (part: number, total: number): string => (total ? `${((part / total) * 100).toFixed(1)}%` : '0.0%')
const mib = (bytes: number): string => `${(bytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 1 })} MiB`
const kbps = (n?: number): string => (n === undefined ? '…' : `${n.toLocaleString()} kb/s`)
// the hover card's small boxes: 6.38 Mb/s, like the graph
const mbps = (n?: number): string => (n === undefined ? '…' : `${(n / 1000).toFixed(2)} Mb/s`)

// Streamlabs gives the percentage itself, OBS gives the counts
const dropRatio = (s: ObsStats): number => (s.stream.droppedPct !== undefined ? s.stream.droppedPct / 100 : s.stream.total ? s.stream.dropped / s.stream.total : 0)
const dropText = (s: ObsStats): string => `${(dropRatio(s) * 100).toFixed(1)}%`
// >1% dropped is worth a look, >5% means the stream is struggling
const dropTone = (s: ObsStats): string => {
  const r = dropRatio(s)
  return s.stream.reconnecting || r > 0.05 ? 'bad' : r > 0.01 ? 'warn' : ''
}

/** "OBS Studio 33.0.3", or just the name when the version couldn't be read. */
const appName = (s: ObsStats): string => `${STREAM_APPS[s.app]}${s.version ? ` ${s.version}` : ''}`

const size = (r: { width: number; height: number }): string => `${r.width}×${r.height}`

/** Canvas, scaled output, and what actually goes to the stream if the encoder rescales again. */
function resolutionRows(s: ObsStats): [string, string][] {
  const o = s.output
  if (!o) return []
  const same = (a?: { width: number; height: number }, b?: { width: number; height: number }): boolean => !!a && !!b && a.width === b.width && a.height === b.height
  const rows: [string, string][] = []
  if (o.canvas) rows.push(['Canvas (base)', size(o.canvas)])
  rows.push(['Output (scaled)', `${size(o)} at ${o.fps} fps${same(o.canvas, o) ? ' (no scaling)' : ''}`])
  if (o.stream && !same(o.stream, o)) rows.push(['Sent to stream', `${size(o.stream)} (rescaled by the encoder)`])
  return rows
}

const liveText = (s: ObsStats, now: number): string =>
  s.stream.reconnecting ? 'Reconnecting' : !s.stream.active ? 'Inactive' : s.stream.durationKnown === false ? 'Live' : `Live ${clock(running(s.stream.durationMs, s.at, now))}`
const recText = (s: ObsStats, now: number): string =>
  s.record.paused ? 'Paused' : s.record.active ? `Recording ${clock(s.record.durationMs + Math.max(0, Math.min(now - s.at, 10000)))}` : 'Inactive'

/** Streamlabs and Meld share less than OBS, so their panels only show what they really send. */
function LimitedDetails({ s, now }: { s: ObsStats; now: number }): JSX.Element {
  const meld = s.app === 'meld'
  return (
    <div className={`popover obs-details ${meld ? 'meld' : ''}`} role="dialog" aria-label={`${STREAM_APPS[s.app]} stats`}>
      {!meld && (
        <div className="obs-top">
          <dl>
            <dt>Streaming app</dt><dd>{appName(s)}</dd>
            <dt>CPU usage</dt><dd>{s.cpu.toFixed(1)}%</dd>
            <dt>FPS</dt><dd>{s.fps.toFixed(2)}</dd>
            <dt>Dropped frames</dt><dd>{s.stream.dropped.toLocaleString()} ({dropText(s)})</dd>
            <dt>Bitrate</dt><dd>{s.stream.active ? kbps(s.stream.kbps) : '0 kb/s'}</dd>
          </dl>
          <ObsGraph s={s} />
        </div>
      )}
      <table>
        <thead><tr><th>Output</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>Stream</td><td>{liveText(s, now)}</td></tr>
          <tr><td>Recording</td><td>{recText(s, now)}</td></tr>
        </tbody>
      </table>
      <p className="obs-note">{meld
        ? "Meld Studio only shares whether you're live or recording, so there's no graph, bitrate, FPS or CPU here."
        : "Streamlabs Desktop doesn't share memory, disk, render times or the encoder."}</p>
    </div>
  )
}

function Details({ s, now }: { s: ObsStats; now: number }): JSX.Element {
  if (s.app && s.app !== 'obs') return <LimitedDetails s={s} now={now} />
  const rows: [string, string][] = [
    ['Streaming app', appName(s)],
    ...(s.encoder ? [['Encoder', s.encoder] as [string, string]] : []),
    ...resolutionRows(s),
    ['CPU usage', `${s.cpu.toFixed(1)}%`],
    ['Memory usage', `${s.memoryMb.toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`],
    ['Disk space available', `${(s.diskMb / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} GB`],
    ['FPS', s.fps.toFixed(2)],
    ['Average time to render a frame', `${s.renderMs.toFixed(1)} ms`],
    ['Frames missed (rendering lag)', `${s.renderMissed.toLocaleString()} / ${s.renderTotal.toLocaleString()} (${pct(s.renderMissed, s.renderTotal)})`],
    ['Frames skipped (encoding lag)', `${s.encodeSkipped.toLocaleString()} / ${s.encodeTotal.toLocaleString()} (${pct(s.encodeSkipped, s.encodeTotal)})`]
  ]
  return (
    <div className="popover obs-details" role="dialog" aria-label="OBS stats">
      <div className="obs-top">
        <dl>{rows.map(([k, v]) => [<dt key={`k${k}`}>{k}</dt>, <dd key={`v${k}`}>{v}</dd>])}</dl>
        <ObsGraph s={s} />
      </div>
      <table>
        <thead><tr><th>Output</th><th>Status</th><th>Dropped frames</th><th>Total data</th><th>Bitrate</th></tr></thead>
        <tbody>
          <tr>
            <td>Stream</td>
            <td>{liveText(s, now)}</td>
            <td>{s.stream.dropped.toLocaleString()} / {s.stream.total.toLocaleString()} ({pct(s.stream.dropped, s.stream.total)})</td>
            <td>{mib(s.stream.bytes)}</td>
            <td>{s.stream.active ? kbps(s.stream.kbps) : '0 kb/s'}</td>
          </tr>
          <tr>
            <td>Recording</td>
            <td>{recText(s, now)}</td>
            <td>–</td>
            <td>{mib(s.record.bytes)}</td>
            <td>{s.record.active ? kbps(s.record.kbps) : '0 kb/s'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** While no streaming app is connected yet, the supported apps' logos take turns, one flipping in after another. */
const APP_ORDER = Object.keys(STREAM_APPS) as (keyof typeof STREAM_APPS)[]
function WaitingLogos(): JSX.Element {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % APP_ORDER.length), 1800)
    return () => clearInterval(t)
  }, [])
  return <span className="app-cycle" aria-hidden="true"><span key={i} className="app-cycle-logo"><StreamAppLogo app={APP_ORDER[i]} size={13} /></span></span>
}

// how long the go-live animation of the app icon plays
const LAUNCH_MS = 2600

/**
 * Every connected platform's followers and subs, for the hover card. One real table, so the columns
 * size to the widest number and always line up; the icons sit in the headers, not on every row.
 */
function ChannelRows({ list }: { list: ChannelNumbers[] }): JSX.Element {
  const subs = list.some((n) => n.sub !== undefined)
  return (
    <section className="dock-section">
      <table className="dock-channels">
        <thead>
          <tr>
            <th scope="col">Channels</th>
            <th scope="col" title="Followers (on YouTube, its subscribers)"><Heart /> Followers</th>
            {subs && <th scope="col" title="Subscribers"><Star /> Subs</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((n) => (
            <tr key={n.platform} className={n.platform}>
              <th scope="row"><span className="dock-pf"><span className="dock-logo"><PlatformIcon platform={n.platform} size={14} /></span>{PLATFORM_LABEL[n.platform]}</span></th>
              <td title={n.platform === 'youtube' ? `Subscribers${n.rounded ? ' (YouTube rounds this number)' : ''}` : undefined}>
                {n.follow !== undefined ? formatCount(n.follow) : <span className="dock-none">–</span>}
              </td>
              {subs && (
                <td title={n.gifted ? `${n.gifted.toLocaleString('en-US')} gifted` : undefined}>
                  {n.sub !== undefined ? formatCount(n.sub) : <span className="dock-none">–</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** LIVE / RECONNECTING with the running time. */
function LiveState({ s, now }: { s: ObsStats; now: number }): JSX.Element {
  return (
    <span className={s.stream.reconnecting ? 'dock-state bad' : 'dock-state live'}>
      <span className="dock-dot" /> {s.stream.reconnecting ? 'RECONNECTING' : 'LIVE'}{s.stream.durationKnown === false ? '' : ` ${clock(running(s.stream.durationMs, s.at, now))}`}
    </span>
  )
}

/** The streaming app's part of the hover card: state, the four numbers you check most, the graph. */
function AppSummary({ s, now }: { s: ObsStats; now: number }): JSX.Element {
  const live = s.stream.active
  const full = s.app !== 'meld'
  return (
    <section className="dock-section">
      <h4>Streaming app</h4>
      <div className="dock-app">
        <StreamAppLogo app={s.app} size={14} />
        <b>{appName(s)}</b>
        <span className="dock-app-state">
          {live ? <LiveState s={s} now={now} /> : <span className="dock-muted">Connected, not live</span>}
          {s.record.active && <span className="dock-state rec"><span className="dock-dot" /> REC</span>}
        </span>
      </div>
      {full && (
        <div className="dock-grid">
          <div><small>Bitrate</small><b>{live ? mbps(s.stream.kbps) : '–'}</b></div>
          <div><small>Dropped</small><b className={`dock-drop ${live ? dropTone(s) : ''}`}>{live ? dropText(s) : '–'}</b></div>
          <div><small>FPS</small><b>{Math.round(s.fps)}</b></div>
          <div><small>CPU</small><b>{s.cpu.toFixed(1)}%</b></div>
        </div>
      )}
      {full && <ObsGraph s={s} />}
      <p className="dock-hint">Click for all the stats</p>
    </section>
  )
}

/**
 * One small pill under the message box for everything about the stream: the streaming app's state
 * (LIVE timer, REC) and the connected platforms' logos. Hover for a card with every channel's
 * followers and subs plus the stream's numbers and graph; click for the streaming app's full stats.
 * Before the streaming app connects, a click opens its settings instead.
 */
export function StatusDock({ onFix }: { onFix?(): void }): JSX.Element | null {
  const obs = useStore((s) => s.obs)
  const enabled = useStore((s) => s.settings?.obsEnabled ?? false)
  const demo = useStore((s) => !!s.boot?.demo)
  const app = useStore((s) => s.settings?.streamApp ?? 'obs')
  const showStats = useStore((s) => s.settings?.showStats ?? true)
  // the logos follow the connections; "Show Channel Stats" only turns the numbers off
  const statuses = useStore((s) => s.statuses)
  const platforms = PLATFORMS.filter((p) => connected(statuses, p))
  const channels = useChannelStats(showStats)
  const [open, setOpen] = useState(false)
  // the app icon plays its animation when the stream goes live (not when we join one already live)
  const [launch, setLaunch] = useState(false)
  // last reading's app and live state; null while there are no stats (connecting, reconnecting)
  const was = useRef<{ app: string; live: boolean } | null>(null)
  const statsApp = obs.stats?.app ?? null
  const isLive = !!obs.stats?.stream.active
  useEffect(() => {
    const prev = was.current
    was.current = statsApp ? { app: statsApp, live: isLive } : null
    // only a real "not live → live" on the same app counts, not connecting to a stream already running
    if (prev && statsApp && prev.app === statsApp && !prev.live && isLive) setLaunch(true)
  }, [statsApp, isLive])
  useEffect(() => {
    if (!launch) return
    const t = setTimeout(() => setLaunch(false), LAUNCH_MS)
    return () => clearTimeout(t)
  }, [launch])
  // hovering the pill shows the card; it stays while the mouse is on the pill or the card
  const [peek, setPeek] = useState(false)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // after a click closes the full stats, don't pop the card straight back until the mouse leaves
  const hush = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const now = useSecondTick(!!obs.stats && (obs.stats.stream.active || obs.stats.record.active))
  // keep the graph's history filling even while nothing is open
  useEffect(() => { if (obs.stats) recordObsSample(obs.stats) }, [obs.stats])
  useEffect(() => () => { if (peekTimer.current) clearTimeout(peekTimer.current) }, [])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const appShown = (enabled || demo) && obs.status !== 'off'
  if (!appShown && !platforms.length) return null
  const s = appShown && obs.status === 'connected' ? obs.stats : undefined
  const problem = appShown && !s && obs.status === 'error'
  const live = !!s?.stream.active
  // before the streaming app connects: a problem belongs to the chosen app, so it keeps that app's
  // logo; while waiting, the logos take turns
  const notYetLogo = (size: number): JSX.Element => (problem ? <StreamAppLogo app={app} size={size} /> : <WaitingLogos />)
  const notYetText = obs.detail ?? `Waiting for ${STREAM_APPS[app]}`
  const numbersOf = (p: (typeof platforms)[number]): ChannelNumbers | undefined => channels.find((n) => n.platform === p)

  const hover = (on: boolean): void => {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    if (!on) hush.current = false
    // short delays: no flash when the mouse just passes by, and time to cross the gap up to the card
    peekTimer.current = setTimeout(() => setPeek(on && !hush.current), on ? 120 : 220)
  }
  const click = (): void => {
    if (!s) {
      // not connected yet: the fix is in the streaming app settings
      if (appShown) {
        setPeek(false)
        onFix?.()
      }
      return
    }
    if (open) hush.current = true
    setPeek(false)
    setOpen(!open)
  }

  let appPart: JSX.Element | null = null
  if (s) {
    appPart = (
      <>
        <span className={`app-logo app-${s.app}${live ? ' on-air' : ''}${launch ? ' launch' : ''}`} aria-hidden="true"><StreamAppLogo app={s.app} size={14} /></span>
        {live ? <LiveState s={s} now={now} /> : <span className="dock-dot ready" />}
        {s.record.active && <span className="dock-state rec"><span className="dock-dot" /> REC</span>}
        {/* frames dropping is the one number worth seeing without hovering */}
        {live && s.app !== 'meld' && dropTone(s) && <span className={`dock-drop ${dropTone(s)}`}>{dropText(s)} dropped</span>}
      </>
    )
  } else if (appShown) {
    appPart = <>{notYetLogo(13)}<span className="dock-dot" /></>
  }
  const appText = s
    ? `${appName(s)}: ${live ? (s.stream.reconnecting ? 'reconnecting' : 'live') : 'connected, not live'}${s.record.active ? ', recording' : ''}`
    : appShown ? notYetText : ''
  const channelText = (n: ChannelNumbers): string => [
    n.follow !== undefined && `${n.follow.toLocaleString('en-US')} ${n.platform === 'youtube' ? 'subscribers' : 'followers'}`,
    n.sub !== undefined && `${n.sub.toLocaleString('en-US')} subscribers`
  ].filter(Boolean).join(', ')
  const label = [appText, ...channels.map((n) => `${PLATFORM_LABEL[n.platform]}: ${channelText(n)}`)].filter(Boolean).join('. ')

  return (
    <div className="dock" ref={box} onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      <button className={`dock-pill${s ? '' : appShown ? ' muted' : ''}${problem ? ' bad' : ''}`} aria-expanded={open} aria-label={label}
        onClick={click} onFocus={() => hover(true)} onBlur={() => hover(false)}>
        {appPart}
        {appPart && platforms.length > 0 && <span className="dock-sep" />}
        {platforms.map((p) => {
          const follow = numbersOf(p)?.follow
          return (
            <span key={p} className={`dock-logo ${p}`}>
              <PlatformIcon platform={p} size={13} />
              {/* no streaming app: there's room for the follower counts themselves */}
              {!appShown && follow !== undefined && <b>{shortCount(follow)}</b>}
            </span>
          )
        })}
      </button>
      {open && s ? <Details s={s} now={now} /> : peek && (
        <div className="popover dock-card" role="dialog" aria-label="Stream status">
          {channels.length > 0 && <ChannelRows list={channels} />}
          {s && <AppSummary s={s} now={now} />}
          {appShown && !s && (
            <section className="dock-section">
              <h4>Streaming app</h4>
              <div className="dock-app">
                {notYetLogo(14)}
                <span className={problem ? 'dock-problem' : 'dock-muted'}>{notYetText}{obs.detail ? '' : '…'}</span>
              </div>
              <p className="dock-hint">Click to open the streaming app settings</p>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
