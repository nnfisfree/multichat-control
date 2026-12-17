import { useEffect, useId, useRef, useState, type JSX } from 'react'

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
 * Braille minute, after npm's terminal spinner: one braille cell (2 columns x 4 rows of dots, drawn
 * as SVG so it's crisp in every font) whose 8 dots light up one by one around the cell over each
 * minute, one every 7.5 s. The next dot to light pulses softly. Resets at :00. The icon sits in a
 * fixed box, so nothing it does moves the time beside it.
 */
// dot centres, clockwise round the cell from the top-left: the order they light up in
const DOTS: [number, number][] = [[4, 2.5], [11, 2.5], [11, 8.1], [11, 13.7], [11, 19.3], [4, 19.3], [4, 13.7], [4, 8.1]]

function BrailleMinute({ now }: { now: Date }): JSX.Element {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const lit = Math.floor(now.getSeconds() / 7.5)
  return (
    <span className="clock-icon" aria-hidden="true">
      <svg width="12" height="17" viewBox="0 0 15 22">
        <defs>
          <linearGradient id={`${id}dot`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--blue-2)' }} />
            <stop offset="1" style={{ stopColor: 'var(--purple-2)' }} />
          </linearGradient>
        </defs>
        {DOTS.map(([cx, cy], i) => (
          <circle key={i} className={i < lit ? 'on' : i === lit ? 'next' : undefined} cx={cx} cy={cy} r="2.4" fill={`url(#${id}dot)`} />
        ))}
      </svg>
    </span>
  )
}

/**
 * hh:mm:ss where each digit that changes rolls up into place, like an odometer. A digit's key is its
 * value, so React mounts a new span only for the digits that changed, and only those get the roll
 * class. Nothing rolls on the first paint.
 */
function RollingTime({ text }: { text: string }): JSX.Element {
  const prev = useRef('')
  const before = prev.current
  useEffect(() => { prev.current = text }, [text])
  return (
    <span className="clock-time">
      {text.split('').map((c, i) => (c === ':'
        ? <span key={i} className="clock-colon">:</span>
        : <span key={i} className="clock-digit"><span key={c} className={before && before[i] !== c ? 'roll' : undefined}>{c}</span></span>))}
    </span>
  )
}

/** Local time under the chat box, date on hover. Colours come from the skin. */
export function Clock(): JSX.Element {
  const now = useNow()
  return (
    <div className="clock" tabIndex={0} aria-label={`${time(now)} ${half(now)}, ${date(now)}`}>
      <BrailleMinute now={now} />
      <RollingTime text={time(now)} />
      <span className="clock-half">{half(now)}</span>
      <span className="clock-date" role="tooltip">{date(now)}</span>
    </div>
  )
}
