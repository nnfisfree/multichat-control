import { useEffect, useId, useRef, useState, type JSX } from 'react'

const two = (n: number): string => String(n).padStart(2, '0')

const time = (d: Date): string => {
  const h = d.getHours() % 12 || 12
  return `${two(h)}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}
const half = (d: Date): string => (d.getHours() < 12 ? 'AM' : 'PM')
const date = (d: Date): string => d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

/** right after every full second, so it never skips one */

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

/** the eight dots of a braille letter fill up over a minute */

// clockwise from the top left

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

/** only digits that change get a new span, so only those roll */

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
