import { useEffect, useState, type JSX } from 'react'
import { BUNDLED_WIDGETS, WIDGETS_SITE, WIDGETS_URL, cleanWidgets, type StreamWidget } from '../../shared/widgets'
import { ScrollRow } from './ScrollRow'
import essentials from '../../assets/widgets/streamer-bot-essentials.webp'
import genius from '../../assets/widgets/genius-bot.webp'
import sheep from '../../assets/widgets/find-the-sheep.webp'
import alerts from '../../assets/widgets/stream-alerts.webp'
import ticket from '../../assets/widgets/ticket-bot.webp'

const BUNDLED_ART: Record<string, string> = {
  'streamer-bot-essentials': essentials, 'genius-bot': genius, 'find-the-sheep': sheep, 'stream-alerts': alerts, 'ticket-bot': ticket
}
const CACHE_KEY = 'nnf.widgets'
const RECHECK_MS = 5 * 60 * 1000
let checkedAt = 0

function saved(): StreamWidget[] {
  try {
    return cleanWidgets(JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')) ?? BUNDLED_WIDGETS
  } catch {
    return BUNDLED_WIDGETS
  }
}

// the saved list first, then the one from the website

function useWidgets(): StreamWidget[] {
  const [list, setList] = useState(saved)
  useEffect(() => {
    if (Date.now() - checkedAt < RECHECK_MS) return
    checkedAt = Date.now()
    let on = true
    void (async () => {
      try {
        const res = await fetch(WIDGETS_URL, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(8000) })
        const fresh = res.ok ? cleanWidgets(await res.json()) : null
        if (!fresh) return
        localStorage.setItem(CACHE_KEY, JSON.stringify(fresh))
        if (on) setList(fresh)
      } catch {

        // offline, the saved list stays

      }
    })()
    return () => { on = false }
  }, [])
  return list
}

function Art({ w }: { w: StreamWidget }): JSX.Element {
  const [failed, setFailed] = useState(false)
  const src = failed ? BUNDLED_ART[w.slug] : w.cover ?? BUNDLED_ART[w.slug]
  return (
    <span className="wg-art">
      {src ? <img src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={failed ? undefined : () => setFailed(true)} /> : <span className="wg-noart">{w.name.slice(0, 1)}</span>}
      <span className={w.premium ? 'wg-tag premium' : 'wg-tag'}>{w.premium ? 'Premium' : 'Free'}</span>
      {w.badge && <span className="wg-tag fresh">{w.badge === 'new' ? 'New' : 'Updated'}</span>}
    </span>
  )
}

export function WidgetStrip(): JSX.Element {
  const list = useWidgets()
  return (
    <section aria-label="My stream widgets">
      <div className="about-row">
        <span className="about-kicker">And then I kept building · my stream widgets</span>
        <button className="about-more" onClick={() => void window.nnf.openExternal(WIDGETS_SITE)}>See all {list.length} ↗</button>
      </div>
      <ScrollRow className="wg-row" label="widgets">
        {list.map((w) => (
          <button key={w.slug} className="wg-card" title={w.tagline} onClick={() => void window.nnf.openExternal(WIDGETS_SITE + w.slug)}>
            <Art key={w.cover} w={w} />
            <b>{w.name}</b>
            <small>{w.tagline}</small>
          </button>
        ))}
      </ScrollRow>
    </section>
  )
}
