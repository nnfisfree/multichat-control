import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type ReactNode } from 'react'
import { PLATFORMS, PLATFORM_LABEL, READ_ONLY, type ChatMessage, type Platform, type SendResult, type UserEntry } from '../../shared/types'
import { composerPlaceholder, plainText } from '../../shared/parts'
import { allCommands, COMMAND_GROUPS, findCommand, findSbAction, isSbCommand, isSpCommand, isTwitchCommand, matchCommands, parseSp, SB_PREFIX, type CommandGroup, type CommandInfo } from '../lib/commands'
import { ObsStrip } from './ObsStrip'
import { Clock } from './Clock'
import { SupportIcons } from './SupportPill'
import { AppLogo, Icon, PlatformIcon, SpeakerbotLogo, StreamerbotLogo } from './Icons'
import { connected, updateSettings, useStore } from '../lib/store'
import type { Tab } from './Tabs'

const GROUP_HEAD: Record<CommandGroup, { label: string; icon: ReactNode }> = {
  twitch: { label: 'Twitch', icon: <PlatformIcon platform="twitch" size={16} /> },
  app: { label: 'Multichat Control', icon: <AppLogo size={16} /> },
  streamerbot: { label: 'Streamer.bot', icon: <StreamerbotLogo size={16} /> },
  speakerbot: { label: 'Speaker.bot', icon: <SpeakerbotLogo size={16} /> }
}

// What was typed, for Up / Down recall. Lives in memory only, so it's gone on the next launch,
// and outside the component so it survives the composer remounting.
const HISTORY_MAX = 100
const history: string[] = []
function remember(body: string): void {
  if (!body) return
  // a repeat moves to the newest spot instead of piling up
  const i = history.lastIndexOf(body)
  if (i !== -1) history.splice(i, 1)
  history.push(body)
  if (history.length > HISTORY_MAX) history.shift()
}

export type Pop ='emotes' | 'actions' | 'rewards' | 'menu' | 'commands' | null

interface Props {
  tab: Tab
  pop: Pop
  setPop(p: Pop): void
  replyTo: ChatMessage | null
  clearReply(): void
  /** Set by the emote picker, consumed once. */
  insert: { text: string; n: number } | null
  onSettings(): void
  onObsSettings(): void
  /** "/user name" opens their user card. */
  onOpenUser(user: UserEntry): void
}

export function Composer({ tab, pop, setPop, replyTo, clearReply, insert, onSettings, onObsSettings, onOpenUser }: Props): JSX.Element {
  const input = useRef<HTMLTextAreaElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const [results, setResults] = useState<SendResult[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  // while stepping through history: which entry is shown, and the unsent text to come back to
  const browse = useRef<{ at: number; draft: string } | null>(null)
  const statuses = useStore((s) => s.statuses)
  const targets = useStore((s) => s.settings!.sendTargets)
  const sb = useStore((s) => s.streamerbot)
  const sbEnabled = useStore((s) => s.settings!.sbEnabled)
  const sp = useStore((s) => s.speakerbot)
  const spEnabled = useStore((s) => s.settings!.spEnabled)
  const showClock = useStore((s) => s.settings!.showClock)
  const obsOn = useStore((s) => (s.settings!.obsEnabled || !!s.boot?.demo) && s.obs.status !== 'off')
  // Row under the message box: support pill on the left, OBS stats in the middle, clock on the right.
  // The support pill is always there, so the row always shows.

  // TikTok is read-only: never a destination, and on its tab (or replying to it) sending is off
  const readOnly = (replyTo && READ_ONLY.includes(replyTo.platform)) || (tab !== 'all' && READ_ONLY.includes(tab))
  const destinations: Platform[] = readOnly ? []
    : replyTo ? [replyTo.platform]
    : tab === 'all' ? PLATFORMS.filter((p) => !READ_ONLY.includes(p) && targets[p] && connected(statuses, p))
    : [tab]

  useEffect(() => {
    if (!insert) return
    const el = input.current
    const at = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    const pre = text.slice(0, at)
    const piece = `${pre && !pre.endsWith(' ') ? ' ' : ''}${insert.text} `
    browse.current = null
    setText(pre + piece + text.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + piece.length, at + piece.length)
    })
    // only a new pick should insert; reads the text as it is at that moment
  }, [insert?.n])

  useEffect(() => {
    if (replyTo) input.current?.focus()
  }, [replyTo])

  // opening the command list starts a fresh search, focused and ready to type
  useEffect(() => {
    if (pop !== 'commands') return
    setQuery('')
    requestAnimationFrame(() => search.current?.focus())
  }, [pop])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 5000)
    return () => clearTimeout(t)
  }, [note])

  useEffect(() => {
    if (!results.length) return
    const t = setTimeout(() => setResults([]), results.some((r) => !r.ok) ? 9000 : 2500)
    return () => clearTimeout(t)
  }, [results])

  const send = async (): Promise<void> => {
    const body = text.trim()
    // app commands run locally and never reach a platform
    const command = findCommand(body)
    if (command) {
      remember(body)
      browse.current = null
      setText('')
      setPop(null)
      setNote(await command.run().then((t) => ({ ok: true, text: t }), (e) => ({ ok: false, text: String(e?.message ?? e) })))
      input.current?.focus()
      return
    }
    // /sb runs in Streamer.bot no matter which tab is open
    if (isSbCommand(body)) {
      const found = findSbAction(body, sb.actions)
      if (!found) {
        const name = body.slice(SB_PREFIX.length).trim()
        setNote({ ok: false, text: sb.status !== 'connected' ? 'Streamer.bot is not connected. Turn it on in Settings → Connections.' : name ? `No Streamer.bot action called "${name}".` : 'Type the name of a Streamer.bot action after /sb.' })
        return
      }
      remember(body)
      browse.current = null
      setBusy(true)
      const r = await window.nnf.streamerbot.run(found.action.id, found.input).catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      setNote({ ok: r.ok, text: r.message ?? (r.ok ? 'Done.' : 'Failed.') })
      if (r.ok) setText('')
      input.current?.focus()
      return
    }
    // /tts reads text aloud in Speaker.bot (or controls it) no matter which tab is open
    if (isSpCommand(body)) {
      const asked = parseSp(body)
      if (sp.status !== 'connected') {
        setNote({ ok: false, text: spEnabled ? (sp.detail ?? 'Speaker.bot is not connected yet.') : 'Speaker.bot is off. Turn it on in Settings → Connections.' })
        return
      }
      if ('say' in asked && !asked.say) {
        setNote({ ok: false, text: 'Type what Speaker.bot should say after /tts.' })
        return
      }
      remember(body)
      browse.current = null
      setBusy(true)
      const r = await ('control' in asked ? window.nnf.speakerbot.control(asked.control) : window.nnf.speakerbot.speak(asked.say))
        .catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      setNote({ ok: r.ok, text: r.message ?? (r.ok ? 'Done.' : 'Failed.') })
      if (r.ok) setText('')
      input.current?.focus()
      return
    }
    // Twitch commands go through Helix no matter which tab is open
    if (isTwitchCommand(body)) {
      remember(body)
      browse.current = null
      setBusy(true)
      const r = await window.nnf.twitchCommand(body).catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      if ('openUser' in r && r.openUser) onOpenUser(r.openUser)
      if (r.message) setNote({ ok: r.ok, text: r.message })
      if (r.ok) setText('')
      input.current?.focus()
      return
    }
    if (body.startsWith('/') && /^\/[a-z]+$/i.test(body.split(/\s+/)[0])) {
      setNote({ ok: false, text: `Unknown command: ${body.split(/\s+/)[0]}. Click the / button to see the list.` })
      return
    }
    if (!body || busy || !destinations.length) return
    remember(body)
    browse.current = null
    setBusy(true)
    const r = await window.nnf.send(destinations, body, replyTo ? { platform: replyTo.platform, messageId: replyTo.id } : undefined)
    setBusy(false)
    setResults(r)
    // keep the text if nothing went out, so a failed send doesn't eat it
    if (r.some((x) => x.ok)) {
      setText('')
      clearReply()
    }
    input.current?.focus()
  }

  // Up / Down walk through what was sent this session. Only from the first line going up and the
  // last line going down, so moving around inside a multi-line message still works.
  // Returns false when the key should keep its normal caret behaviour.
  const recall = (dir: -1 | 1, el: HTMLTextAreaElement): boolean => {
    const value = el.value
    const caret = el.selectionStart
    if (caret !== el.selectionEnd) return false
    if (dir < 0 ? value.slice(0, caret).includes('\n') : value.slice(caret).includes('\n')) return false
    const cur = browse.current
    let next: string
    if (dir < 0) {
      const at = (cur ? cur.at : history.length) - 1
      if (at < 0) return false
      browse.current = { at, draft: cur ? cur.draft : value }
      next = history[at]
    } else {
      if (!cur) return false
      const at = cur.at + 1
      // past the newest entry: back to what was being typed before
      if (at >= history.length) { browse.current = null; next = cur.draft }
      else { browse.current = { at, draft: cur.draft }; next = history[at] }
    }
    setText(next)
    requestAnimationFrame(() => el.setSelectionRange(next.length, next.length))
    return true
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void send()
    } else if (e.key === 'Escape' && replyTo) clearReply()
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !readOnly) {
      if (recall(e.key === 'ArrowUp' ? -1 : 1, e.currentTarget)) e.preventDefault()
    }
  }

  const pick = (c: CommandInfo): void => {
    browse.current = null
    setText(`${c.insert ?? c.name} `)
    setPop(null)
    requestAnimationFrame(() => input.current?.focus())
  }
  const full = pop === 'commands'
  // every word in the search has to show up in the name, usage or description
  const words = full ? query.toLowerCase().split(/\s+/).filter(Boolean) : []
  const commandList = full
    ? allCommands(sb, spEnabled).filter((c) => { const hay = `${c.usage} ${c.description}`.toLowerCase(); return words.every((w) => hay.includes(w)) })
    : matchCommands(text, sb, spEnabled)
  // in the full list the SB group shows even when empty, to explain why
  const sbNote = !full || words.length || commandList.some((c) => c.group === 'streamerbot') ? null
    : !sbEnabled ? 'Connect Streamer.bot in Settings → Connections to run its actions from here.'
    : sb.status === 'connected' ? 'No actions or chat commands are turned on in Streamer.bot yet.'
    : sb.status === 'error' ? (sb.detail ?? 'Streamer.bot needs attention. See Settings → Connections.')
    : 'Waiting for Streamer.bot…'
  // same for Speaker.bot: off, or not connected yet (its commands still show, so they can be learned)
  const spNote = !full || words.length ? null
    : !spEnabled ? 'Connect Speaker.bot in Settings → Connections to read text aloud from here.'
    : sp.status === 'connected' ? null
    : sp.status === 'error' ? (sp.detail ?? 'Speaker.bot needs attention. See Settings → Connections.')
    : 'Waiting for Speaker.bot…'
  const groups = COMMAND_GROUPS.map((g) => ({ g, items: commandList.filter((c) => c.group === g) }))
    .filter(({ g, items }) => items.length > 0 || (g === 'streamerbot' && sbNote) || (g === 'speakerbot' && spNote))
  const onSearchKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (query) return setQuery('')
      setPop(null)
      input.current?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const first = groups.find((g) => g.items.length)?.items[0]
      if (first) pick(first)
    }
  }

  const placeholder = readOnly ? `${PLATFORM_LABEL[replyTo?.platform ?? (tab as Platform)]} is read-only for now. Use the All tab to message your other platforms`
    : replyTo ? `Reply to ${replyTo.author.name}…`
    : composerPlaceholder(tab, destinations, PLATFORMS.some((p) => connected(statuses, p)))

  return (
    <footer className="composer-wrap">
      {replyTo && (
        <div className="replying">
          <Icon.reply /> Replying to <b>{replyTo.author.name}</b>: <span>{plainText(replyTo.parts)}</span>
          <button className="icon-btn" aria-label="Cancel reply" onClick={clearReply}><Icon.close /></button>
        </div>
      )}
      {note && <div className="send-results" role="status"><span className={note.ok ? 'chip good' : 'chip bad'}>{note.text}</span></div>}
      {results.length > 0 && (
        <div className="send-results" role="status">
          {results.map((r) => (
            <span key={r.platform} className={r.ok ? 'chip good' : 'chip bad'} title={r.error}>
              <PlatformIcon platform={r.platform} size={14} /> {r.ok ? 'Sent' : r.error}
            </span>
          ))}
        </div>
      )}
      <div className="composer">
        <button className={pop === 'menu' ? 'icon-btn on' : 'icon-btn'} aria-label="Menu" data-pop-toggle onClick={() => setPop(pop === 'menu' ? null : 'menu')}><Icon.menu /></button>
        <button className={pop === 'commands' ? 'icon-btn on' : 'icon-btn'} aria-label="Commands" title="Commands" data-pop-toggle onClick={() => setPop(pop === 'commands' ? null : 'commands')}><Icon.slash /></button>
        <button className={pop === 'rewards' ? 'icon-btn on' : 'icon-btn'} aria-label="Twitch rewards and Power-ups" title="Twitch Rewards & Power-ups" data-pop-toggle onClick={() => setPop(pop === 'rewards' ? null : 'rewards')}><Icon.gem /></button>
        <textarea ref={input} rows={1} aria-label="Message" placeholder={placeholder} value={text} onChange={(e) => { browse.current = null; setText(e.target.value) }} onKeyDown={onKey} />
        {tab === 'all' && !replyTo && (
          <div className="targets">
            {PLATFORMS.filter((p) => !READ_ONLY.includes(p)).map((p) => (
              <button key={p} className={targets[p] ? `pf-toggle on ${p}` : `pf-toggle ${p}`} aria-pressed={targets[p]} disabled={!connected(statuses, p)}
                title={connected(statuses, p) ? `${targets[p] ? 'Sending to' : 'Not sending to'} ${PLATFORM_LABEL[p]}` : `${PLATFORM_LABEL[p]} is not connected`}
                onClick={() => void updateSettings({ sendTargets: { ...targets, [p]: !targets[p] } })}><PlatformIcon platform={p} size={16} /></button>
            ))}
          </div>
        )}
        <button className={pop === 'emotes' ? 'icon-btn on' : 'icon-btn'} aria-label="Emotes" title="Emotes" data-pop-toggle onClick={() => setPop(pop === 'emotes' ? null : 'emotes')}><Icon.smile /></button>
        <button className={pop === 'actions' ? 'icon-btn on' : 'icon-btn'} aria-label="Actions" title="Quick actions" data-pop-toggle onClick={() => setPop(pop === 'actions' ? null : 'actions')}><Icon.bolt /></button>
        <button className="send" aria-label="Send" disabled={!text.trim() || (!findCommand(text) && (busy || (!isSbCommand(text) && !destinations.length)))} onClick={() => void send()}><Icon.send /></button>
      </div>
      <div className="clock-row">
        <span className="support-cell"><SupportIcons /></span>
        <span className="stats-cell">{obsOn && <ObsStrip onFix={onObsSettings} />}</span>
        <span className="clock-cell">{showClock && <Clock />}</span>
      </div>
      {(full || groups.length > 0) && (
        <div className="popover commands" role="menu" aria-label="Commands">
          <h3>Commands</h3>
          {full && <p className="commands-hint">Type them in the message box, or click one. Twitch and app commands are never posted as chat text, /sb runs a Streamer.bot action, /tts reads text aloud in Speaker.bot, and ! commands are sent to chat for Streamer.bot to pick up.</p>}
          {full && (
            <label className="users-filter cmd-search">
              <Icon.search />
              <input ref={search} placeholder="Search commands" aria-label="Search commands" spellCheck={false} value={query}
                onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
              {query && <button className="cmd-search-clear" aria-label="Clear search" title="Clear search" onClick={() => { setQuery(''); search.current?.focus() }}><Icon.close /></button>}
            </label>
          )}
          <div className="commands-list">
            {full && groups.length === 0 && <p className="cmd-group-note">No commands match "{query.trim()}".</p>}
            {groups.map(({ g, items }) => (
              <section key={g} className="cmd-group" aria-label={GROUP_HEAD[g].label}>
                <h4 className={`cmd-group-head cmd-group-${g}`}>{GROUP_HEAD[g].icon}<span>{GROUP_HEAD[g].label}</span></h4>
                {items.map((c) => (
                  <button key={`${g}:${c.usage}`} role="menuitem" onClick={() => pick(c)}>
                    <code>{c.usage}</code>
                    <small>{c.description}</small>
                  </button>
                ))}
                {g === 'streamerbot' && sbNote && <p className="cmd-group-note">{sbNote}</p>}
                {g === 'speakerbot' && spNote && <p className="cmd-group-note">{spNote}</p>}
              </section>
            ))}
          </div>
        </div>
      )}
      {pop === 'menu' && (
        <div className="popover menu" role="menu">
          <button role="menuitem" onClick={() => { setPop(null); onSettings() }}>Settings &amp; accounts</button>
          <button role="menuitem" onClick={() => setPop('rewards')}>Twitch Rewards &amp; Power-ups</button>
          <button role="menuitem" onClick={() => setPop('actions')}>Quick actions</button>
        </div>
      )}
    </footer>
  )
}
