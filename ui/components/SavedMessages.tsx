import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type PointerEvent } from 'react'
import { savedMessages, type SavedMessage } from '../../shared/types'
import { Icon } from './Icons'
import { updateSettings, useStore } from '../lib/store'

interface Props {
  /** What's in the message box now, for "Save what's in the box". */
  boxText: string
  /** Puts a saved message in the message box. */
  onInsert(text: string): void
  /** Sends a saved message straight away, leaving the message box as it is. */
  onSend(text: string): void
  /** Closes the list and gives the message box its focus back. */
  onClose(): void
}

const NAME_MAX = 40
const TEXT_MAX = 500

/** The first few words of the message, for one saved without a name. */
const nameFrom = (text: string): string => {
  const words = text.trim().split(/\s+/).slice(0, 3).join(' ')
  return words.length > NAME_MAX ? `${words.slice(0, NAME_MAX - 1)}…` : words
}

// Digit1-9 and Numpad1-9, read from the key's position so Shift+1 still counts as 1 (not "!")
const digitOf = (e: KeyboardEvent): number => {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
  return m ? Number(m[1]) : 0
}

/** The list with one message moved to another place. */
const moved = (list: SavedMessage[], id: string, to: number): SavedMessage[] => {
  const item = list.find((m) => m.id === id)
  if (!item) return list
  const rest = list.filter((m) => m.id !== id)
  return [...rest.slice(0, to), item, ...rest.slice(to)]
}

/**
 * Saved messages: the streamer's own ready-made lines (Discord link, schedule, rules…). Click or 1-9
 * puts one in the message box, Shift sends it right away. Dragging the handle (or Alt+Up / Down)
 * reorders them, and the numbers follow the order. Kept in settings, so they're in backups.
 */
export function SavedMessages({ boxText, onInsert, onSend, onClose }: Props): JSX.Element {
  const saved = savedMessages(useStore((s) => s.settings!.savedMessages))
  // while a message is being dragged, the list shows it at the place it would land
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null)
  const list = drag ? moved(saved, drag.id, drag.to) : saved
  const listBox = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  // the message being written or changed: an id for an existing one, null for a new one
  const [editing, setEditing] = useState<{ id: string | null; name: string; text: string } | null>(null)
  const [armed, setArmed] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const editText = useRef<HTMLTextAreaElement>(null)

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = list.filter((m) => { const hay = `${m.name} ${m.text}`.toLowerCase(); return words.every((w) => hay.includes(w)) })

  useEffect(() => {
    if (!editing) requestAnimationFrame(() => search.current?.focus())
    else requestAnimationFrame(() => editText.current?.focus())
  }, [!!editing])

  const use = (m: SavedMessage, now: boolean): void => (now ? onSend(m.text) : onInsert(m.text))

  const save = (): void => {
    if (!editing) return
    const text = editing.text.trim().slice(0, TEXT_MAX)
    if (!text) return
    const name = editing.name.trim().slice(0, NAME_MAX) || nameFrom(text)
    const next = editing.id
      ? list.map((m) => (m.id === editing.id ? { ...m, name, text } : m))
      : [...list, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, text }]
    void updateSettings({ savedMessages: next })
    setEditing(null)
  }

  const remove = (id: string): void => {
    // first click arms the button, the second one deletes, so a stray click can't lose a message
    if (armed !== id) return setArmed(id)
    setArmed(null)
    void updateSettings({ savedMessages: list.filter((m) => m.id !== id) })
  }

  const startDrag = (e: PointerEvent<HTMLSpanElement>, m: SavedMessage): void => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: m.id, to: saved.indexOf(m) })
  }
  const dragMove = (e: PointerEvent<HTMLSpanElement>): void => {
    if (!drag) return
    // the new place = how many of the other rows have their middle above the pointer
    const others = [...(listBox.current?.querySelectorAll<HTMLElement>('.saved-item') ?? [])].filter((r) => r.dataset.id !== drag.id)
    const to = others.filter((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 < e.clientY }).length
    if (to !== drag.to) setDrag({ id: drag.id, to })
  }
  const endDrag = (): void => {
    if (!drag) return
    if (saved.findIndex((m) => m.id === drag.id) !== drag.to) void updateSettings({ savedMessages: list })
    setDrag(null)
  }
  // Alt+Up / Down on a focused row moves it one place, for anyone not using the mouse
  const nudge = (e: KeyboardEvent<HTMLButtonElement>, m: SavedMessage): void => {
    if (!e.altKey || query || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    const at = saved.indexOf(m)
    const to = at + (e.key === 'ArrowUp' ? -1 : 1)
    if (to < 0 || to >= saved.length) return
    void updateSettings({ savedMessages: moved(saved, m.id, to) })
    const btn = e.currentTarget
    requestAnimationFrame(() => btn.focus())
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    // Escape steps back one level here (editor, then search, then the list), so the app-wide
    // Escape that closes every pop-up mustn't see it
    if (e.key === 'Escape') e.stopPropagation()
    // Escape mid-drag puts the message back where it was
    if (drag) { if (e.key === 'Escape') setDrag(null); return }
    if (editing) {
      if (e.key === 'Escape') { e.preventDefault(); setEditing(null) }
      // Ctrl+Enter saves from the message field, where Enter makes a new line
      else if (e.key === 'Enter' && (e.ctrlKey || !(e.target instanceof HTMLTextAreaElement))) { e.preventDefault(); save() }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (query) setQuery('')
      else onClose()
      return
    }
    if (e.key === 'Enter' && shown[0]) {
      e.preventDefault()
      use(shown[0], e.shiftKey)
      return
    }
    // 1-9 pick from the list while the search is empty; once something's typed there, digits search
    const n = digitOf(e)
    if (n && !query && !e.ctrlKey && !e.altKey && !e.metaKey && shown[n - 1]) {
      e.preventDefault()
      use(shown[n - 1], e.shiftKey)
    }
  }

  return (
    <div className="popover saved" role="dialog" aria-label="Saved messages" onKeyDown={onKey}>
      <h3>Saved messages</h3>
      {editing ? (
        <div className="saved-editor">
          <input className="saved-name" placeholder='Name, like "Discord" (optional)' aria-label="Name" maxLength={NAME_MAX} spellCheck={false}
            value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          <textarea ref={editText} rows={3} placeholder="The message" aria-label="Message" maxLength={TEXT_MAX}
            value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
          <div className="saved-editor-row">
            <small>{editing.text.length}/{TEXT_MAX} · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> saves</small>
            <button className="btn sm ghost" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn sm" disabled={!editing.text.trim()} onClick={save}>Save</button>
          </div>
        </div>
      ) : (
        <>
          <p className="commands-hint">Click or press <kbd>1</kbd>–<kbd>9</kbd> to put it in the message box. Hold <kbd>Shift</kbd> to send it right away. Drag <span className="saved-grip-hint"><Icon.grip /></span> to change the order.</p>
          {list.length > 0 && (
            <label className="users-filter cmd-search">
              <Icon.search />
              <input ref={search} placeholder="Search saved messages" aria-label="Search saved messages" spellCheck={false} value={query}
                onChange={(e) => setQuery(e.target.value)} />
              {query && <button className="cmd-search-clear" aria-label="Clear search" title="Clear search" onClick={() => { setQuery(''); search.current?.focus() }}><Icon.close /></button>}
            </label>
          )}
          <div className={drag ? 'saved-list dragging' : 'saved-list'} ref={listBox}>
            {list.length === 0 && <p className="cmd-group-note">Nothing saved yet. Save the lines you post often, like your Discord link, schedule or chat rules, and they're one click away on every platform.</p>}
            {list.length > 0 && shown.length === 0 && <p className="cmd-group-note">No saved messages match "{query.trim()}".</p>}
            {shown.map((m, i) => (
              <div key={m.id} data-id={m.id} className={drag?.id === m.id ? 'saved-item lifted' : 'saved-item'} onMouseLeave={() => armed === m.id && setArmed(null)}>
                <button className="saved-pick" title={`${m.text}\n\nClick: put it in the message box · Shift+click: send now · Alt+Up / Down: move`}
                  onClick={(e) => use(m, e.shiftKey)} onKeyDown={(e) => nudge(e, m)}>
                  <span className="saved-num">{!query && i < 9 ? i + 1 : ''}</span>
                  <span className="saved-name-line">{m.name}</span>
                  <small>{m.text}</small>
                </button>
                {!query && list.length > 1 && (
                  <span className="saved-grip" title="Drag to change the order" aria-hidden
                    onPointerDown={(e) => startDrag(e, m)} onPointerMove={dragMove} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}><Icon.grip /></span>
                )}
                <div className="saved-acts">
                  <button className="saved-act go" aria-label={`Send ${m.name} now`} title="Send now" onClick={() => onSend(m.text)}><Icon.send /></button>
                  <button className="saved-act" aria-label={`Edit ${m.name}`} title="Edit" onClick={() => setEditing({ id: m.id, name: m.name, text: m.text })}><Icon.edit /></button>
                  <button className={armed === m.id ? 'saved-act armed' : 'saved-act'} aria-label={armed === m.id ? `Really delete ${m.name}?` : `Delete ${m.name}`}
                    title={armed === m.id ? 'Click again to delete' : 'Delete'} onClick={() => remove(m.id)}>{armed === m.id ? 'Delete?' : <Icon.trash />}</button>
                </div>
              </div>
            ))}
          </div>
          <div className="saved-foot">
            <button className="btn sm" onClick={() => setEditing({ id: null, name: '', text: '' })}>+ New</button>
            <button className="btn sm ghost" disabled={!boxText.trim()} title={boxText.trim() ? undefined : 'Type something in the message box first'}
              onClick={() => setEditing({ id: null, name: '', text: boxText.trim().slice(0, TEXT_MAX) })}>Save what's in the box</button>
          </div>
        </>
      )}
    </div>
  )
}
