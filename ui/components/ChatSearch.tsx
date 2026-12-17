import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
import { PLATFORMS, PLATFORM_LABEL, type ChatMessage, type Platform, type Settings } from '../../shared/types'
import { plainText } from '../../shared/parts'
import { eventShown } from '../../shared/event-prefs'
import { Icon, PlatformIcon } from './Icons'
import { searchable } from '../lib/store'
import { ChatRow } from './ChatRow'

/** More than this and only the newest show; typing more words narrows it down. */
const MAX_SHOWN = 300

export interface Hit { m: ChatMessage; stream: string }

/** `from:name` picks who wrote it; every other word has to be in the message (or the name). */
function parse(q: string): { from: string[]; words: string[] } {
  const from = [...q.matchAll(/(?:^|\s)from:(\S+)/gi)].map((x) => x[1].toLowerCase().replace(/^@/, ''))
  const words = q.replace(/(?:^|\s)from:\S*/gi, ' ').toLowerCase().split(/\s+/).filter(Boolean)
  return { from, words }
}

const nameOf = (m: ChatMessage): string => `${m.author.name} ${m.author.login ?? ''}`.toLowerCase()
const textOf = (m: ChatMessage): string => `${plainText(m.parts)} ${m.event?.text ?? ''}`.toLowerCase()

/**
 * The find bar's data and matching: loads every saved stream plus this session's chat when search
 * opens. Hidden things stay hidden: ignored chatters and events that don't go to chat.
 */
export function useChatSearch(open: boolean, query: string, platforms: Set<Platform>, settings: Settings): { all: Hit[] | null; hits: Hit[]; total: number } {
  const [all, setAll] = useState<Hit[] | null>(null)
  useEffect(() => {
    if (!open) { setAll(null); return }
    let live = true
    void searchable().then((h) => { if (live) setAll(h) })
    return () => { live = false }
  }, [open])
  return useMemo(() => {
    const { from, words } = parse(query)
    if (!all || (!from.length && !words.length)) return { all, hits: [], total: 0 }
    const ignored = settings.ignoredUsers ?? {}
    const found = all.filter(({ m }) => {
      if (!platforms.has(m.platform)) return false
      if (m.kind === 'system' && !m.event) return false
      if (!m.event && m.author.id && `${m.platform}:${m.author.id}` in ignored) return false
      if (m.event && !eventShown(settings, m.event, 'chat')) return false
      const name = nameOf(m)
      if (!from.every((f) => name.includes(f))) return false
      if (!words.length) return true
      const text = textOf(m)
      return words.every((w) => text.includes(w) || name.includes(w))
    })
    return { all, hits: found.slice(-MAX_SHOWN), total: found.length }
  }, [all, query, platforms, settings.ignoredUsers, settings.chatEvents, settings.platformPrefs])
}

interface BarProps {
  query: string
  setQuery(q: string): void
  platforms: Set<Platform>
  setPlatforms(p: Set<Platform>): void
  /** Platforms that have anything to search. */
  present: Platform[]
  count: number | null
  /** Changes when Ctrl+F is pressed again, to put the cursor back in the box. */
  focusKey: number
  onClose(): void
}

/** The bar under the tabs: search box, number found, platform filters. */
export function SearchBar({ query, setQuery, platforms, setPlatforms, present, count, focusKey, onClose }: BarProps): JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus(); input.current?.select() }, [focusKey])
  const toggle = (p: Platform): void => {
    const next = new Set(platforms)
    if (next.has(p)) next.delete(p)
    else next.add(p)
    // switching the last one off means "all of them" again
    setPlatforms(next.size ? next : new Set(PLATFORMS))
  }
  return (
    <div className="find-bar">
      <div className="find-row">
        <label className="users-filter find-box">
          <Icon.search />
          <input ref={input} placeholder="Search this stream and the last 5" aria-label="Search chat" spellCheck={false} value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }} />
        </label>
        {count !== null && <span className="find-count">{count === 0 ? 'None found' : `${count.toLocaleString()} found`}</span>}
        <button className="icon-btn find-close" aria-label="Close search" title="Close search (Esc)" onClick={onClose}><Icon.close /></button>
      </div>
      {present.length > 1 && (
        <div className="find-chips">
          {present.map((p) => (
            <button key={p} className={platforms.has(p) && platforms.size < PLATFORMS.length ? `find-chip ${p} on` : `find-chip ${p}`} aria-pressed={platforms.has(p)} onClick={() => toggle(p)}>
              <PlatformIcon platform={p} /> {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const noop = (): void => {}

/** Marks the words being searched for, without touching the rows (CSS Custom Highlight API). */
function useHighlight(box: React.RefObject<HTMLElement | null>, query: string, deps: unknown[]): void {
  useLayoutEffect(() => {
    const el = box.current
    const reg = typeof CSS !== 'undefined' ? CSS.highlights : undefined
    if (!el || !reg) return
    const { from, words } = parse(query)
    const needles = [...words, ...from].filter((w) => w.length > 0)
    const ranges: Range[] = []
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n && ranges.length < 2000; n = walk.nextNode()) {
      const text = (n.textContent ?? '').toLowerCase()
      if (n.parentElement?.closest('.history-divider, time, .ts')) continue
      for (const w of needles) {
        for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + w.length)) {
          const r = new Range()
          r.setStart(n, i)
          r.setEnd(n, i + w.length)
          ranges.push(r)
        }
      }
    }
    reg.set('chat-search', new Highlight(...ranges))
    return () => { reg.delete('chat-search') }
  }, deps)
}

interface ResultsProps {
  hits: Hit[]
  total: number
  loading: boolean
  query: string
  showTime: boolean
  onPick(m: ChatMessage): void
}

/** The matches, oldest at the top like chat, grouped by stream. A click jumps there in chat. */
export function SearchResults({ hits, total, loading, query, showTime, onPick }: ResultsProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [hits])
  useHighlight(box, query, [hits, query])
  if (loading) return <div className="chat find-results"><div className="empty">Searching…</div></div>
  if (!hits.length) return <div className="chat find-results"><div className="empty">Nothing found in this stream or the last 5.</div></div>
  const rows: JSX.Element[] = []
  let stream = ''
  for (const { m, stream: s } of hits) {
    if (s !== stream) {
      stream = s
      rows.push(<div key={`d-${s}`} className="history-divider" role="separator"><span>{s}</span></div>)
    }
    rows.push(
      <div key={m.id} className="find-hit" role="button" tabIndex={0} title="Show in chat"
        onClickCapture={(e) => { e.preventDefault(); e.stopPropagation(); onPick(m) }}
        onKeyDown={(e) => { if (e.key === 'Enter') onPick(m) }}>
        <ChatRow m={m} showPlatform showTime={showTime} onMenu={noop} onReply={noop} onQuick={noop} quickOpen={false} />
      </div>
    )
  }
  return (
    <div className="chat find-results" ref={box}>
      {total > hits.length && <div className="find-more">Showing the newest {hits.length} of {total.toLocaleString()}. Add words to narrow it down.</div>}
      {rows}
    </div>
  )
}
