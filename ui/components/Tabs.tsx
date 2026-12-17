import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react'
import { PLATFORMS, PLATFORM_LABEL, type ConnectionState, type Platform } from '../../shared/types'
import { Icon, PlatformIcon } from './Icons'
import { connected, useStore } from '../lib/store'
import { ConnectBar, ConnectionsMenu } from './Connections'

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
  usersOpen: boolean
  onUsers(): void
  onTab(t: Tab): void
  onEvents(): void
  onSettings(): void
  searchOpen: boolean
  onSearch(): void
}

/**
 * How much the tab bar has to squeeze to fit, whatever is connected: 0 everything in full, 1 the
 * status button down to its count, 2 platform tabs down to their logos. Each step remembers how
 * wide the bar needed to be, so it only grows back once that fits again (no flicker).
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
        if (el.scrollWidth > el.clientWidth + 1 && level < 2) {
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
    if (el && el.scrollWidth > el.clientWidth + 1 && fit < 2) {
      needed.current[fit] = el.scrollWidth
      setFit(fit + 1)
    }
  }, [fit])
  return fit
}

export function Tabs({ tab, eventsOpen, usersOpen, onUsers, onTab, onEvents, onSettings, searchOpen, onSearch }: Props): JSX.Element {
  const nav = useRef<HTMLElement>(null)
  const statuses = useStore((s) => s.statuses)
  // YouTube's API policy doesn't allow adding its numbers to other platforms', so its viewers never
  // go into the total: the badge shows them only when YouTube is the only one, the tooltip lists each.
  const users = useStore((s) => s.users)
  const unread = useStore((s) => s.unreadEvents)
  // a platform's tab only shows while it's connected. The open tab stays through a reconnect, so
  // pressing Reconnect doesn't throw you back to All.
  const shown = PLATFORMS.filter((p) => connected(statuses, p) || (p === tab && statuses[p]?.status === 'connecting'))
  const counts = PLATFORMS.flatMap((p) => (connected(statuses, p) && users[p]?.viewers ? [{ p, n: users[p]!.viewers! }] : []))
  const others = counts.filter((c) => c.p !== 'youtube')
  const watching = (others.length ? others : counts).reduce((n, c) => n + c.n, 0)
  const tabGone = tab !== 'all' && !shown.includes(tab)
  useEffect(() => { if (tabGone) onTab('all') }, [tabGone])
  const fit = useFit(nav, [shown.join(), unread > 0])
  return (
    <nav className={`tabs fit-${fit}`} role="tablist" ref={nav}>
      <button data-tab="all" role="tab" aria-selected={tab === 'all' && !eventsOpen} className={tab === 'all' ? 'tab active' : 'tab'} aria-label="All" onClick={() => onTab('all')}>
        <Icon.all /> <span className="tab-label">All</span>
      </button>
      {shown.map((p) => (
        <button key={p} data-tab={p} role="tab" aria-selected={tab === p && !eventsOpen} className={tab === p ? `tab pf-tab ${p} active` : `tab pf-tab ${p}`} title={`${PLATFORM_LABEL[p]}: ${statusText(statuses[p])}`} aria-label={PLATFORM_LABEL[p]} onClick={() => onTab(p)}>
          <PlatformIcon platform={p} /> <span className="tab-label">{PLATFORM_LABEL[p]}</span>
          <i className={`dot ${dotClass(statuses[p])}`} aria-label={statusText(statuses[p])} />
        </button>
      ))}
      <button className={eventsOpen ? 'tab events active' : 'tab events'} aria-expanded={eventsOpen} aria-label="Events" onClick={onEvents}>
        <Icon.events /> <span className="tab-label">Events</span>
        {unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
        <span className={eventsOpen ? 'chev open' : 'chev'}><Icon.chevron /></span>
      </button>
      <div className="grow" />
      <ConnectionsMenu />
      <button className={searchOpen ? 'icon-btn search-btn on' : 'icon-btn search-btn'} aria-label="Search chat" aria-expanded={searchOpen} title="Search chat (Ctrl+F)" onClick={onSearch}><Icon.search /></button>
      <button className={usersOpen ? 'icon-btn users-btn on' : 'icon-btn users-btn'} aria-label="Users in chat" aria-expanded={usersOpen}
        title={counts.length ? `Users in chat · watching: ${counts.map((c) => `${PLATFORM_LABEL[c.p]} ${c.n.toLocaleString()}`).join(' · ')}` : 'Users in chat'} onClick={onUsers}>
        <Icon.users />
        {watching > 0 && <span className="users-badge">{watching > 9999 ? `${Math.round(watching / 1000)}k` : watching.toLocaleString()}</span>}
      </button>
      <button className="icon-btn" aria-label="Settings" title="Settings" onClick={onSettings}><Icon.gear /></button>
      <ConnectBar />
    </nav>
  )
}
