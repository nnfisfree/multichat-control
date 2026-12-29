import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import { PLATFORMS, PLATFORM_LABEL, type ConnectionState, type Platform } from '../../shared/types'
import { Icon, PlatformIcon } from './Icons'
import { connected, useStore } from '../lib/store'
import { ConnectBar, platformProblem } from './Connections'

export type Tab = Platform | 'all'

const STATUS_TEXT: Record<ConnectionState['status'], string> = {
  'needs-setup': 'Not logged in', 'needs-login': 'Not logged in', authorizing: 'Logging in', connecting: 'Connecting',
  connected: 'Connected', reconnecting: 'Reconnecting', waiting: 'Waiting for broadcast', error: 'Error', disabled: 'Off'
}

export const statusText = (s?: ConnectionState): string => (s ? `${STATUS_TEXT[s.status]}${s.detail && s.status !== 'needs-setup' ? `: ${s.detail}` : ''}` : 'Off')

function dotClass(s?: ConnectionState): string {
  if (!s) return 'off'
  // waiting for a stream to go live still means logged in and ready, so count it as connected
  if (s.status === 'connected' || s.status === 'waiting') return 'good'
  if (s.status === 'error') return 'bad'
  if (s.status === 'reconnecting' || s.status === 'connecting' || s.status === 'authorizing') return 'warn'
  return 'off'
}

interface Props {
  tab: Tab
  eventsOpen: boolean
  onTab(t: Tab): void
  onEvents(): void
}

/** Steps of useFit, see .tabs.fit-* in theme.css. */
const TIGHTEST = 3

/**
 * How much the tabs squeeze: 0 in full, 1 only the open tab keeps its name, 2 Events down to its icon, 3 no
 * viewer numbers. Each step remembers the width it needed, so it only grows back once that fits (no flicker).
 */
function useFit(nav: React.RefObject<HTMLElement | null>, deps: unknown[]): number {
  const [fit, setFit] = useState(0)
  const needed = useRef<number[]>([])
  useLayoutEffect(() => {
    const el = nav.current
    if (!el) return
    let raf = 0
    const check = (): void => {
      setFit((level) => {
        if (el.scrollWidth > el.clientWidth + 1 && level < TIGHTEST) {
          needed.current[level] = el.scrollWidth
          return level + 1
        }
        if (level > 0 && el.clientWidth >= (needed.current[level - 1] ?? Infinity)) return level - 1
        return level
      })
    }
    const soon = (): void => { cancelAnimationFrame(raf); raf = requestAnimationFrame(check) }
    const ro = new ResizeObserver(soon)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    soon()
    return () => { ro.disconnect(); cancelAnimationFrame(raf) }
  }, deps)
  // a change of level changes the widths: check again right after
  useLayoutEffect(() => {
    const el = nav.current
    if (el && el.scrollWidth > el.clientWidth + 1 && fit < TIGHTEST) {
      needed.current[fit] = el.scrollWidth
      setFit(fit + 1)
    }
  }, [fit])
  return fit
}

export function Tabs({ tab, eventsOpen, onTab, onEvents }: Props): JSX.Element {
  const nav = useRef<HTMLElement>(null)
  const statuses = useStore((s) => s.statuses)
  const users = useStore((s) => s.users)
  const unread = useStore((s) => s.unreadEvents)
  // A platform's tab shows while it's connected, and stays when it needs fixing (an expired login). The open
  // tab also stays through a reconnect, so pressing Reconnect doesn't throw you back to All.
  const shown = PLATFORMS.filter((p) => connected(statuses, p) || platformProblem(p, statuses[p]) || (p === tab && statuses[p]?.status === 'connecting'))
  const tabGone = tab !== 'all' && !shown.includes(tab)
  useEffect(() => { if (tabGone) onTab('all') }, [tabGone])
  const fit = useFit(nav, [shown.join(), unread > 0])
  return (
    <nav className={`tabs fit-${fit}`} role="tablist" ref={nav}>
      <button data-tab="all" role="tab" aria-selected={tab === 'all' && !eventsOpen} className={tab === 'all' ? 'tab active' : 'tab'} aria-label="All" onClick={() => onTab('all')}>
        <Icon.all /> <span className="tab-label">All</span>
      </button>
      {shown.map((p) => {
        const dot = dotClass(statuses[p])
        const problem = platformProblem(p, statuses[p])
        // YouTube's API policy: its viewers are only ever shown on their own, never added to other platforms'
        const viewers = connected(statuses, p) ? users[p]?.viewers ?? 0 : 0
        const status = `${PLATFORM_LABEL[p]}: ${problem ?? statusText(statuses[p])}${viewers ? ` · ${viewers.toLocaleString()} watching` : ''}`
        return (
          <button key={p} data-tab={p} role="tab" aria-selected={tab === p && !eventsOpen} className={tab === p ? `tab pf-tab ${p} active` : `tab pf-tab ${p}`} title={status} aria-label={status} onClick={() => onTab(p)}>
            <PlatformIcon platform={p} /> <span className="tab-label">{PLATFORM_LABEL[p]}</span>
            {viewers > 0 && <span className="tab-viewers">{viewers > 9999 ? `${Math.round(viewers / 1000)}k` : viewers.toLocaleString()}</span>}
            {(problem || dot !== 'good') && <i className={`dot ${problem ? 'bad' : dot}`} />}
          </button>
        )
      })}
      <button className={eventsOpen ? 'tab-events on' : 'tab-events'} aria-expanded={eventsOpen} aria-label={unread ? `Events, ${unread} new` : 'Events'} title="Events" onClick={onEvents}>
        <Icon.events /> <span className="tab-label">Events</span>
        {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <ConnectBar />
    </nav>
  )
}
