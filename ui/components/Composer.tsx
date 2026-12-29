import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type ReactNode } from 'react'
import { PLATFORMS, PLATFORM_LABEL, READ_ONLY, type ChatMessage, type Platform, type SendResult, type UserEntry } from '../../shared/types'
import { composerPlaceholder, plainText } from '../../shared/parts'
import { allCommands, COMMAND_GROUPS, findCommand, findSbAction, isSbCommand, isSpCommand, isTwitchCommand, matchCommands, parseSp, SB_PREFIX, type CommandGroup, type CommandInfo } from '../lib/commands'
import { StatusDock } from './StatusDock'
import { platformProblem } from './Connections'
import { SavedMessages } from './SavedMessages'
import { SbActions, SbActionsButton } from './SbActions'
import { Clock } from './Clock'
import { SupportIcons } from './SupportPill'
import { AppLogo, Icon, PlatformIcon, SpeakerbotLogo, StreamerbotLogo } from './Icons'
import { connected, updateSettings, useStore } from '../lib/store'
import { readable, useBackdrop } from '../lib/nameColor'
import { activeToken, candidates, handleFor, stillTagged, type MentionUser, type PickedMention } from '../lib/tagging'
import type { Tab } from './Tabs'

const GROUP_HEAD: Record<CommandGroup, { label: string; icon: ReactNode }> = {
  twitch: { label: 'Twitch', icon: <PlatformIcon platform="twitch" size={16} /> },
  app: { label: 'MultichatControl', icon: <AppLogo size={16} /> },
  streamerbot: { label: 'Streamer.bot', icon: <StreamerbotLogo size={16} /> },
  speakerbot: { label: 'Speaker.bot', icon: <SpeakerbotLogo size={16} /> }
}

// Everything sent this session, worked or not, for Up / Down recall. Outside the component so it survives
// remounting.
const HISTORY_MAX = 1000
const history: string[] = []
function remember(body: string): void {
  if (!body) return
  // the same text sent twice in a row is one entry; anything else keeps its place in the order
  if (history[history.length - 1] === body) return
  history.push(body)
  if (history.length > HISTORY_MAX) history.shift()
}

const NO_MESSAGES: ChatMessage[] = []

export type Pop = 'emotes' | 'actions' | 'rewards' | 'commands' | 'saved' | 'sbactions' | null

interface Props {
  tab: Tab
  pop: Pop
  setPop(p: Pop): void
  replyTo: ChatMessage | null
  clearReply(): void
  /** Set by the emote picker, consumed once. */
  insert: { text: string; n: number } | null
  onObsSettings(): void
  /** "/user name" opens their user card. */
  onOpenUser(user: UserEntry): void
}

export function Composer({ tab, pop, setPop, replyTo, clearReply, insert, onObsSettings, onOpenUser }: Props): JSX.Element {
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
  // the list goes with its button when Streamer.bot disconnects
  useEffect(() => { if (pop === 'sbactions' && sb.status !== 'connected') setPop(null) }, [pop, sb.status])
  const sbEnabled = useStore((s) => s.settings!.sbEnabled)
  const sp = useStore((s) => s.speakerbot)
  const spEnabled = useStore((s) => s.settings!.spEnabled)
  const showClock = useStore((s) => s.settings!.showClock)
  // Bar under the message box: stream stats on the left, clock and support icons on the right.
  // The support icons are always there, so the bar always shows.

  // TikTok is read-only: never a destination, and on its tab (or replying to it) sending is off
  const readOnly = (replyTo && READ_ONLY.includes(replyTo.platform)) || (tab !== 'all' && READ_ONLY.includes(tab))

  // @-tags: typing @ lists people from every chat that can be written to, each with its platform.
  // A tag picked from the list decides where the message goes, so they actually see it.
  const [caret, setCaret] = useState(0)
  const [picked, setPicked] = useState<PickedMention[]>([])
  const [sel, setSel] = useState(0)
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  const [chatters, setChatters] = useState<Partial<Record<Platform, UserEntry[]>>>({})
  const mentionable: Platform[] = readOnly ? []
    : replyTo ? [replyTo.platform]
    : tab === 'all' ? PLATFORMS.filter((p) => !READ_ONLY.includes(p) && connected(statuses, p))
    : [tab]
  const token = mentionable.length && !pop ? activeToken(text, caret) : null
  const mentionOpen = !!token && token.start !== dismissedAt
  const messages = useStore((s) => (mentionOpen ? s.messages : NO_MESSAGES))
  const suggestions: MentionUser[] = mentionOpen ? candidates(messages, chatters, mentionable, token.query) : []
  const tagged = stillTagged(text, picked).filter((t) => mentionable.includes(t.platform))
  const taggedPlatforms = [...new Set(tagged.map((t) => t.platform))]

  // its login expired: nothing can be sent there until it's fixed
  const problem = tab === 'all' ? null : platformProblem(tab, statuses[tab])
  // A saved message sent straight from its list ignores the @-tags in the box: they belong to the draft.
  const destinationsFor = (useTags: boolean): Platform[] => readOnly ? []
    : replyTo ? [replyTo.platform]
    : useTags && taggedPlatforms.length ? taggedPlatforms
    : tab === 'all' ? PLATFORMS.filter((p) => !READ_ONLY.includes(p) && targets[p] && connected(statuses, p))
    : problem ? [] : [tab]
  const destinations = destinationsFor(true)

  // the platforms' own chatter lists (Twitch has one), loaded once each time the list opens
  useEffect(() => {
    if (!mentionOpen) return
    let live = true
    void Promise.all(mentionable.map((p) => window.nnf.users(p).then((u) => [p, Object.values(u.groups).flat()] as const).catch(() => [p, []] as const)))
      .then((lists) => { if (live) setChatters(Object.fromEntries(lists)) })
    return () => { live = false }
  }, [mentionOpen, mentionable.join()])

  useEffect(() => setSel(0), [token?.query, token?.start])

  const pickMention = (u: MentionUser): void => {
    if (!token) return
    const before = text.slice(0, token.start)
    const after = text.slice(caret).replace(/^\S*/, '')
    const piece = `@${u.handle} `
    const next = before + piece + after.replace(/^ /, '')
    browse.current = null
    setText(next)
    setPicked((list) => [...list.filter((t) => !(t.platform === u.platform && t.handle === u.handle)), { platform: u.platform, handle: u.handle }])
    const at = before.length + piece.length
    setCaret(at)
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(at, at) })
  }

  // Puts text in at the caret (replacing a selection), with a space on either side where needed.
  const putIn = (piece: string): void => {
    const el = input.current
    const at = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    const pre = text.slice(0, at)
    const add = `${pre && !pre.endsWith(' ') ? ' ' : ''}${piece} `
    browse.current = null
    setText(pre + add + text.slice(end))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + add.length, at + add.length)
    })
  }

  useEffect(() => {
    if (insert) putIn(insert.text)
    // only a new pick should insert; reads the text as it is at that moment
  }, [insert?.n])

  // YouTube's API can't attach a message to the one it answers, so a reply there starts with the
  // person's @handle, in the box where it can be seen and edited. Cancelling takes it out again.
  useEffect(() => {
    if (!replyTo) return
    input.current?.focus()
    const handle = replyTo.platform === 'youtube' ? handleFor('youtube', replyTo.author) : ''
    if (!handle) return
    const tag = `@${handle} `
    setText((t) => (t.startsWith(tag) ? t : tag + t))
    return () => setText((t) => (t.startsWith(tag) ? t.slice(tag.length) : t))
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

  // Sends what's in the box, or `other` (a saved message) without touching the box's draft.
  const send = async (other?: string): Promise<void> => {
    const fromBox = other === undefined
    const body = (other ?? text).trim()
    const clear = (): void => { if (fromBox) setText('') }
    // remembered before anything can fail: a typo'd command or a message that couldn't go out is
    // exactly what Up should bring back to fix
    if (body && !busy) {
      remember(body)
      browse.current = null
    }
    // app commands run locally and never reach a platform
    const command = findCommand(body)
    if (command) {
      clear()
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
      setBusy(true)
      const r = await window.nnf.streamerbot.run(found.action.id, found.input).catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      setNote({ ok: r.ok, text: r.message ?? (r.ok ? 'Done.' : 'Failed.') })
      if (r.ok) clear()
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
      setBusy(true)
      const r = await ('control' in asked ? window.nnf.speakerbot.control(asked.control) : window.nnf.speakerbot.speak(asked.say))
        .catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      setNote({ ok: r.ok, text: r.message ?? (r.ok ? 'Done.' : 'Failed.') })
      if (r.ok) clear()
      input.current?.focus()
      return
    }
    // Twitch commands go through Helix no matter which tab is open
    if (isTwitchCommand(body)) {
      setBusy(true)
      const r = await window.nnf.twitchCommand(body).catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
      setBusy(false)
      setPop(null)
      if ('openUser' in r && r.openUser) onOpenUser(r.openUser)
      if (r.message) setNote({ ok: r.ok, text: r.message })
      if (r.ok) clear()
      input.current?.focus()
      return
    }
    if (body.startsWith('/') && /^\/[a-z]+$/i.test(body.split(/\s+/)[0])) {
      setNote({ ok: false, text: `Unknown command: ${body.split(/\s+/)[0]}. Click the / button to see the list.` })
      return
    }
    const to = destinationsFor(fromBox)
    if (!body || busy || !to.length) return
    setBusy(true)
    const r = await window.nnf.send(to, body, replyTo ? { platform: replyTo.platform, messageId: replyTo.id } : undefined)
    setBusy(false)
    setResults(r)
    // keep the text if nothing went out, so a failed send doesn't eat it
    if (r.some((x) => x.ok)) {
      if (fromBox) {
        setText('')
        setPicked([])
      }
      clearReply()
    }
    input.current?.focus()
  }

  // Up / Down walk through what was sent, only from the first or last line so multi-line editing still works.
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
    if (mentionOpen && suggestions.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setSel((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length)
        return
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault()
        pickMention(suggestions[Math.min(sel, suggestions.length - 1)])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setDismissedAt(token!.start)
        return
      }
    }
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

  const backdrop = useBackdrop()
  // Twitch always sends to all of them, an app can't choose just ours
  const toShared = useStore((s) => !!s.sharedChat) && (tab === 'twitch' || (tab === 'all' && destinations.includes('twitch')))
  const placeholder = readOnly ? `${PLATFORM_LABEL[replyTo?.platform ?? (tab as Platform)]} is read-only for now. Use the All tab to message your other platforms`
    : replyTo ? `Reply to ${replyTo.author.name}…`
    : problem && tab !== 'all' ? `${PLATFORM_LABEL[tab]}: ${problem.replace(/\.$/, '').toLowerCase()}. Fix it in Connections (the plug icon at the top).`
    : composerPlaceholder(tab, destinations, PLATFORMS.some((p) => connected(statuses, p))) + (toShared ? tab === 'twitch' ? ' (every channel in the Shared Chat)' : ' (Twitch goes to every channel in the Shared Chat)' : '')

  return (
    <footer className="composer-wrap">
      {replyTo && (
        <div className="replying">
          <Icon.reply /> Replying to <b>{replyTo.author.name}</b>: <span>{plainText(replyTo.parts)}</span>
          <button className="icon-btn" aria-label="Cancel reply" onClick={clearReply}><Icon.close /></button>
        </div>
      )}
      {tagged.length > 0 && !replyTo && (
        <div className="replying tagging">
          <Icon.reply /> Tagging {tagged.map((t) => (
            <b key={`${t.platform}:${t.handle}`} className="tag-chip"><span className={`pf ${t.platform}`}><PlatformIcon platform={t.platform} size={14} /></span>@{t.handle}</b>
          ))}
          <span>· sends only to {taggedPlatforms.map((p) => PLATFORM_LABEL[p]).join(' and ')}</span>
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
        <button className={pop === 'commands' ? 'icon-btn on' : 'icon-btn'} aria-label="Commands" title="Commands" data-pop-toggle onClick={() => setPop(pop === 'commands' ? null : 'commands')}><Icon.slash /></button>
        <button className={pop === 'rewards' ? 'icon-btn on' : 'icon-btn'} aria-label="Twitch rewards and Power-ups" title="Twitch Rewards & Power-ups" data-pop-toggle onClick={() => setPop(pop === 'rewards' ? null : 'rewards')}><Icon.gem /></button>
        <button className={pop === 'saved' ? 'icon-btn on' : 'icon-btn'} aria-label="Saved messages" title="Saved messages" data-pop-toggle onClick={() => setPop(pop === 'saved' ? null : 'saved')}><Icon.saved /></button>
        {sb.status === 'connected' && <SbActionsButton open={pop === 'sbactions'} onToggle={() => setPop(pop === 'sbactions' ? null : 'sbactions')} />}
        <textarea ref={input} rows={1} aria-label="Message" placeholder={placeholder} value={text}
          onChange={(e) => { browse.current = null; setText(e.target.value); setCaret(e.target.selectionStart); setDismissedAt(null) }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)} onKeyDown={onKey} />
        {tab === 'all' && !replyTo && (
          // a tag picks the platform by itself, so the toggles step back while one is in the text
          <div className={taggedPlatforms.length ? 'targets overridden' : 'targets'}>
            {PLATFORMS.filter((p) => !READ_ONLY.includes(p)).map((p) => (
              <button key={p} className={targets[p] ? `pf-toggle on ${p}` : `pf-toggle ${p}`} aria-pressed={targets[p]} disabled={!connected(statuses, p)}
                title={taggedPlatforms.length ? `Tagged message: goes only to ${taggedPlatforms.map((x) => PLATFORM_LABEL[x]).join(' and ')}`
                  : connected(statuses, p) ? `${targets[p] ? 'Sending to' : 'Not sending to'} ${PLATFORM_LABEL[p]}` : `${PLATFORM_LABEL[p]} is not connected`}
                onClick={() => void updateSettings({ sendTargets: { ...targets, [p]: !targets[p] } })}><PlatformIcon platform={p} size={16} look={targets[p] && connected(statuses, p) && !taggedPlatforms.length ? undefined : 'off'} /></button>
            ))}
          </div>
        )}
        <button className={pop === 'emotes' ? 'icon-btn on' : 'icon-btn'} aria-label="Emotes" title="Emotes" data-pop-toggle onClick={() => setPop(pop === 'emotes' ? null : 'emotes')}><Icon.smile /></button>
        <button className={pop === 'actions' ? 'icon-btn on' : 'icon-btn'} aria-label="Actions" title="Quick actions" data-pop-toggle onClick={() => setPop(pop === 'actions' ? null : 'actions')}><Icon.bolt /></button>
        <button className="send" aria-label="Send" disabled={!text.trim() || (!findCommand(text) && (busy || (!isSbCommand(text) && !destinations.length)))} onClick={() => void send()}><Icon.send /></button>
      </div>
      <div className="clock-row">
        <span className="stats-cell"><StatusDock onFix={onObsSettings} /></span>
        {showClock && <><Clock /><span className="dock-sep" /></>}
        <SupportIcons />
      </div>
      {mentionOpen && suggestions.length > 0 && (
        <div className="popover mentions" role="listbox" aria-label="Tag someone">
          {suggestions.map((u, i) => (
            <button key={`${u.platform}:${u.id || u.name}`} role="option" aria-selected={i === sel} className={i === sel ? 'on' : undefined}
              title={`Tag ${u.name} on ${PLATFORM_LABEL[u.platform]}`}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setSel(i)} onClick={() => pickMention(u)}>
              <span className={`pf ${u.platform}`}><PlatformIcon platform={u.platform} size={16} /></span>
              <span className="mention-name" style={u.color ? { color: readable(u.color, backdrop) } : undefined}>{u.name}</span>
              {u.handle.toLowerCase() !== u.name.toLowerCase() && <small>@{u.handle}</small>}
              <kbd>{i === sel ? 'Enter' : ''}</kbd>
            </button>
          ))}
        </div>
      )}
      {pop === 'saved' && (
        <SavedMessages boxText={text} onClose={() => { setPop(null); input.current?.focus() }}
          onInsert={(t) => { setPop(null); if (text.trim()) putIn(t); else { browse.current = null; setText(t); requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(t.length, t.length) }) } }}
          onSend={(t) => { setPop(null); void send(t) }} />
      )}
      {pop === 'sbactions' && <SbActions onClose={() => { setPop(null); input.current?.focus() }} />}
      {pop !== 'saved' && pop !== 'sbactions' && (full || groups.length > 0) && (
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
    </footer>
  )
}
