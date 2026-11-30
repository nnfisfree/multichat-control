import { useEffect, useId, useState, type CSSProperties, type JSX } from 'react'

const two = (n: number): string => String(n).padStart(2, '0')

// hh:mm:ss AM/PM from the PC's clock
const time = (d: Date): string => {
  const h = d.getHours() % 12 || 12
  return `${two(h)}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}
const half = (d: Date): string => (d.getHours() < 12 ? 'AM' : 'PM')
const date = (d: Date): string => d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

/** Ticks just after each second boundary so it never lags or skips a second. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const tick = (): void => {
      const d = new Date()
      setNow(d)
      t = setTimeout(tick, 1000 - d.getMilliseconds() + 5)
    }
    t = setTimeout(tick, 1000 - new Date().getMilliseconds() + 5)
    return () => clearTimeout(t)
  }, [])
  return now
}

/**
 * A tiny smartwatch-style clock: a gradient ring in the skin's colours fills up smoothly over each
 * minute with a glowing dot at its head, and two slim hands show the real hour and minute. The ring is
 * one CSS animation kept in step with the PC clock through its (negative) delay, so it sweeps smoothly
 * instead of jumping once a second. The hand angles count up from local seconds since 1970 instead of
 * wrapping at 360, so they never spin backwards at the top. The icon sits in a fixed box and only
 * things inside the SVG move, so the time next to it never shifts.
 */
const RING = 2 * Math.PI * 9.5

function ClockFace({ now }: { now: Date }): JSX.Element {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const sec = Math.floor(now.getTime() / 1000) - now.getTimezoneOffset() * 60
  const turn = (deg: number): CSSProperties => ({ transform: `rotate(${deg}deg)` })
  const sweep = { animationDelay: `${-(now.getSeconds() + now.getMilliseconds() / 1000)}s` } as CSSProperties
  return (
    <span className="clock-icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24">
        <defs>
          <linearGradient id={`${id}ring`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--blue-2)' }} />
            <stop offset="1" style={{ stopColor: 'var(--purple-2)' }} />
          </linearGradient>
        </defs>
        <circle className="clock-track" cx="12" cy="12" r="9.5" />
        <circle className="clock-ring" cx="12" cy="12" r="9.5" stroke={`url(#${id}ring)`}
          strokeDasharray={RING} style={{ ...sweep, ['--ring' as string]: RING } as CSSProperties} />
        <g className="clock-head" style={sweep}><circle cx="12" cy="2.5" r="1.9" /></g>
        <line className="clock-hand hour" x1="12" y1="12" x2="12" y2="8" style={turn(sec / 120)} />
        <line className="clock-hand min" x1="12" y1="12" x2="12" y2="5.6" style={turn(sec / 10)} />
        <circle className="clock-pin" cx="12" cy="12" r="1.6" />
      </svg>
    </span>
  )
}

/** Local time under the chat box, date on hover. Colours come from the skin. */
export function Clock(): JSX.Element {
  const now = useNow()
  return (
    <div className="clock" tabIndex={0} aria-label={`${time(now)} ${half(now)}, ${date(now)}`}>
      <ClockFace now={now} />
      <span className="clock-time">{time(now)}</span>
      <span className="clock-half">{half(now)}</span>
      <span className="clock-date" role="tooltip">{date(now)}</span>
    </div>
  )
}
