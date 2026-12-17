import { useEffect, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import type { ActionResult, SbRun } from '../../shared/types'
import { Icon, StreamerbotMark } from './Icons'
import { useStore } from '../lib/store'

const active = (r: SbRun): boolean => r.status === 'running' || r.status === 'waiting'
const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const length = (ms: number): string => {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`
  const s = Math.round(ms / 1000)
  return s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}
const waited = (r: SbRun): number | undefined => (r.queuedAt && r.startedAt ? Math.max(0, r.startedAt - r.queuedAt) : undefined)
// a shorter wait isn't a queue holding the action back, just Streamer.bot getting to it
const WORTH_SHOWING_MS = 500

const asText = (r: SbRun): string => [
  r.name,
  ...r.variables.map((v) => `%${v.name}% = ${v.value}`),
  ...(r.steps.length ? ['', ...r.steps.map((s, i) => `${i + 1}. ${s}`)] : [])
].join('\n')

/** Opens the actions list. Its own component, so a busy Streamer.bot doesn't redraw the message box. */
export function SbActionsButton({ open, onToggle }: { open: boolean; onToggle(): void }): JSX.Element {
  const busy = useStore((s) => s.sbRuns.some((r) => r.status === 'running'))
  return (
    <button className={open ? 'icon-btn sb-btn on' : 'icon-btn sb-btn'} aria-label="Streamer.bot actions" title="Streamer.bot actions" data-pop-toggle onClick={onToggle}>
      <StreamerbotMark />
      <i className={busy ? 'sb-dot on' : 'sb-dot'} />
    </button>
  )
}

function Details({ run, now }: { run: SbRun; now: number }): JSX.Element {
  const [copied, setCopied] = useState<string | null>(null)
  const [result, setResult] = useState<ActionResult | null>(null)
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 1500)
    return () => clearTimeout(t)
  }, [copied])

  const copy = (key: string, text: string): void => void navigator.clipboard.writeText(text).then(() => setCopied(key), () => {})
  const again = async (): Promise<void> => {
    setStarting(true)
    setResult(await window.nnf.streamerbot.run(run.actionId, run.input).catch((e) => ({ ok: false, message: String(e?.message ?? e) })))
    setStarting(false)
  }

  const wait = waited(run)
  const facts: [string, string][] = [['Queue', run.queue || 'Unknown']]
  if (run.trigger) facts.push(['Started by', run.trigger])
  if (run.user) facts.push(['Viewer', run.user])
  if (run.startedAt) facts.push(['Started', clock(run.startedAt)])
  if (run.endedAt) facts.push(['Finished', clock(run.endedAt)])
  if (wait !== undefined) facts.push(['Waited', length(wait)])
  if (run.status === 'running' && run.startedAt) facts.push(['Running for', length(now - run.startedAt)])
  else if (run.durationMs !== undefined) facts.push(['Ran for', length(run.durationMs)])

  return (
    <div className="sb-details">
      {run.status === 'lost' && <p className="sb-note">Streamer.bot never said how this one ended.</p>}
      {run.problem && <p className="sb-note bad">Streamer.bot reported a problem with this run. Its log has the details.</p>}
      <dl className="sb-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="sb-btns">
        <button className="btn sm" disabled={starting} title="Starts it again with the same text, but without the viewer's details" onClick={() => void again()}>Run again</button>
        <button className="btn sm ghost" onClick={() => copy('all', asText(run))}>{copied === 'all' ? 'Copied' : 'Copy everything'}</button>
        {result && <small className={result.ok ? 'good' : 'bad'} role="status">{result.message}</small>}
      </div>
      <h4>Variables <span>{run.variables.length}</span></h4>
      {run.variables.length === 0 && <p className="sb-note">None.</p>}
      {run.variables.map((v) => (
        <div key={v.name} className="sb-var">
          <code>{v.name}</code>
          <span className={v.value ? undefined : 'empty'}>{v.value || 'empty'}</span>
          <button aria-label={`Copy ${v.name}`} title={copied === v.name ? 'Copied' : 'Copy value'} onClick={() => copy(v.name, v.value)}>{copied === v.name ? <Icon.check /> : <Icon.copy />}</button>
        </div>
      ))}
      <h4>Steps <span>{run.steps.length}</span></h4>
      {run.steps.length === 0 ? <p className="sb-note">None.</p> : <ol className="sb-steps">{run.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
    </div>
  )
}

/**
 * What Streamer.bot is doing: running actions on top, what ran since the app connected below. Each
 * one opens to its variables and steps. Streamer.bot doesn't announce actions waiting in a queue,
 * so only the ones started from this app show up before they run.
 */
export function SbActions({ onClose }: { onClose(): void }): JSX.Element {
  const runs = useStore((s) => s.sbRuns)
  const keepLogs = useStore((s) => s.settings!.sbKeepLogs)
  const noRuns = useStore((s) => s.streamerbot.noRuns)
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  // where the opened action sits on screen, so new ones arriving above don't push it away
  const anchor = useRef<{ id: string; top: number } | null>(null)

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = !words.length ? runs : runs.filter((r) => {
    const hay = [r.name, r.queue, r.user, r.trigger, ...r.variables.flatMap((v) => [v.name, v.value])].join(' ').toLowerCase()
    return words.every((w) => hay.includes(w))
  })
  // running first, then the waiting ones in the order their queue will take them
  const going = [...shown.filter((r) => r.status === 'running'), ...shown.filter((r) => r.status === 'waiting').reverse()]
  const done = shown.filter((r) => !active(r))
  const ticking = going.length > 0

  // focus goes inside, so Escape works here even while the list is still empty
  useEffect(() => { requestAnimationFrame(() => (search.current ?? panel.current)?.focus()) }, [])
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [ticking])

  const topOf = (id: string): number | null => {
    const box = list.current
    const row = [...(box?.querySelectorAll<HTMLElement>('.sb-run') ?? [])].find((r) => r.dataset.id === id)
    return box && row ? row.getBoundingClientRect().top - box.getBoundingClientRect().top : null
  }
  const keepPlace = (): void => {
    const top = openId ? topOf(openId) : null
    anchor.current = openId && top !== null ? { id: openId, top } : null
  }
  useLayoutEffect(() => {
    const a = anchor.current
    const top = a && a.id === openId ? topOf(a.id) : null
    if (a && top !== null && list.current && Math.abs(top - a.top) > 0.5) list.current.scrollTop += top - a.top
    keepPlace()
  }, [runs, openId])
  useLayoutEffect(keepPlace, [query])

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Escape') return
    // one level at a time: the search, the opened action, then the list itself
    e.preventDefault()
    e.stopPropagation()
    if (query) setQuery('')
    else if (openId) setOpenId(null)
    else onClose()
  }

  const row = (r: SbRun): JSX.Element => {
    const open = r.id === openId
    const wait = waited(r)
    const extra = [r.queue, r.user, r.status === 'lost' ? 'end unknown' : r.status === 'done' && r.durationMs !== undefined ? length(r.durationMs) : ''].filter(Boolean).join(' · ')
    return (
      <div key={r.id} data-id={r.id} className={open ? 'sb-run open' : 'sb-run'}>
        <button className="sb-row" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)}>
          <span className={`sb-state ${r.problem ? 'problem' : r.status}`} aria-hidden="true">{r.problem ? '!' : r.status === 'done' ? <Icon.check /> : null}</span>
          <b>{r.name}</b>
          <time>{r.status === 'waiting' ? 'waiting' : r.status === 'running' ? length(now - (r.startedAt ?? now)) : r.startedAt ? clock(r.startedAt) : ''}</time>
          <span className="sb-chev" aria-hidden="true">›</span>
          <small>{extra}{wait !== undefined && wait >= WORTH_SHOWING_MS && <em> · waited {length(wait)}</em>}</small>
        </button>
        {open && <Details run={r} now={now} />}
      </div>
    )
  }

  return (
    <div className="popover sb-actions" role="dialog" aria-label="Streamer.bot actions" tabIndex={-1} ref={panel} onKeyDown={onKey}>
      <header>
        <StreamerbotMark size={18} />
        <h3>Streamer.bot actions</h3>
        {keepLogs && <button className="btn sm ghost" title="Opens the folder with the logs of your last 10 streams" onClick={() => void window.nnf.streamerbot.openLogs()}>Open logs</button>}
        {runs.length > 0 && <button className="btn sm ghost" title="Empties this list. The saved logs and Streamer.bot's own history stay." onClick={() => { setOpenId(null); void window.nnf.streamerbot.clearRuns() }}>Clear</button>}
      </header>
      {runs.length > 0 && (
        <label className="users-filter cmd-search">
          <Icon.search />
          <input ref={search} placeholder="Search actions, viewers and variables" aria-label="Search actions, viewers and variables" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="cmd-search-clear" aria-label="Clear search" title="Clear search" onClick={() => { setQuery(''); search.current?.focus() }}><Icon.close /></button>}
        </label>
      )}
      <div className="sb-list" ref={list} onScroll={keepPlace}>
        {noRuns && <p className="cmd-group-note">This version of Streamer.bot doesn't share what its actions are doing. Updating Streamer.bot should fix that.</p>}
        {!noRuns && runs.length === 0 && <p className="cmd-group-note">Nothing has run yet. Actions show up here as Streamer.bot runs them, and the list starts over when you restart the app.</p>}
        {runs.length > 0 && shown.length === 0 && <p className="cmd-group-note">No actions match "{query.trim()}".</p>}
        {going.length > 0 && <section aria-label="Running now"><h4 className="sb-sec">Running now</h4>{going.map(row)}</section>}
        {done.length > 0 && <section aria-label="History"><h4 className="sb-sec">History</h4>{done.map(row)}</section>}
      </div>
    </div>
  )
}
