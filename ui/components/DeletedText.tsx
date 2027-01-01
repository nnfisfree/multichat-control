import { useState, type JSX, type ReactNode } from 'react'
import type { ChatMessage } from '../../shared/types'

// scrolling away unmounts the row, this keeps it open

const opened = new Set<string>()

export function DeletedText({ m, children }: { m: ChatMessage; children: ReactNode }): JSX.Element {
  const [open, setOpen] = useState(() => opened.has(m.id))

  // deleted text is never saved, so it's gone after a restart

  if (!m.parts.length) return <span className="deleted">[message deleted]</span>
  const toggle = (): void => {
    if (open) opened.delete(m.id)
    else opened.add(m.id)
    setOpen(!open)
  }
  if (!open) return <button className="deleted deleted-btn" aria-expanded={false} onClick={toggle}>[message deleted] <span>Click to show</span></button>
  return <>{children} <button className="deleted deleted-btn" aria-expanded onClick={toggle}>[deleted] <span>Hide</span></button></>
}
