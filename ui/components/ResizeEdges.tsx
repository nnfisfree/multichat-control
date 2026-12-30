import { useEffect, useState, type JSX, type PointerEvent } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'

// @tauri-apps/api doesn't export this

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>['startResizeDragging']>[0]

/** Without a frame, Windows only gives a few pixels to grab. Thin at the top for the buttons. */

const ZONES: { dir: ResizeDirection; cls: string }[] = [
  { dir: 'North', cls: 'n' }, { dir: 'South', cls: 's' }, { dir: 'West', cls: 'w' }, { dir: 'East', cls: 'e' },
  { dir: 'NorthWest', cls: 'nw' }, { dir: 'NorthEast', cls: 'ne' }, { dir: 'SouthWest', cls: 'sw' }, { dir: 'SouthEast', cls: 'se' }
]

export function ResizeEdges(): JSX.Element | null {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let off: (() => void) | undefined
    let alive = true
    const win = getCurrentWindow()
    const check = (): void => { win.isMaximized().then((m) => { if (alive) setMaximized(m) }, () => {}) }
    check()
    win.onResized(check).then((un) => { if (alive) off = un; else un() }, () => {})
    return () => { alive = false; off?.() }
  }, [])

  // Windows never rounds a maximized window

  useEffect(() => { document.documentElement.classList.toggle('maximized', maximized) }, [maximized])

  if (maximized) return null
  const start = (dir: ResizeDirection) => (e: PointerEvent): void => {
    if (e.button !== 0) return
    e.preventDefault()
    void getCurrentWindow().startResizeDragging(dir).catch(() => {})
  }
  return (
    <div className="resize-edges" aria-hidden="true">
      {ZONES.map((z) => <div key={z.cls} className={`resize-edge ${z.cls}`} onPointerDown={start(z.dir)} />)}
    </div>
  )
}
