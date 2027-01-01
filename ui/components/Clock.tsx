import { useEffect, useState, type JSX } from 'react'

const MINUTE_MS = 60000
const show = (d: Date, o: Intl.DateTimeFormatOptions): string => d.toLocaleDateString('en-US', o)

/** checks every second, but only draws when the minute changes */

function useMinute(): Date {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / MINUTE_MS))
  useEffect(() => {
    const t = setInterval(() => setMinute(Math.floor(Date.now() / MINUTE_MS)), 1000)
    return () => clearInterval(t)
  }, [])
  return new Date(minute * MINUTE_MS)
}

export function Clock(): JSX.Element {
  const now = useMinute()
  const hours = now.getHours() % 12 || 12
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const half = now.getHours() < 12 ? 'AM' : 'PM'
  const full = show(now, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  return (
    <div className="clock" tabIndex={0} aria-label={`${hours}:${minutes} ${half}, ${full}`}>
      <span className="clock-day">{show(now, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
      <span className="clock-time">{hours}<span className="clock-colon">:</span>{minutes}<small>{half}</small></span>
      <span className="clock-date" role="tooltip">{full}</span>
    </div>
  )
}
