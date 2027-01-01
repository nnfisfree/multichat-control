import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react'

/** One row that scrolls sideways. The arrows only show when there's more. */

export function ScrollRow({ className, label, children }: { className: string; label: string; children: ReactNode }): JSX.Element {
  const row = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  useEffect(() => {
    const el = row.current
    if (!el) return
    const check = (): void => setMore({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
    check()
    const size = new ResizeObserver(check)
    size.observe(el)
    el.addEventListener('scroll', check, { passive: true })
    return () => { size.disconnect(); el.removeEventListener('scroll', check) }
  }, [children])
  const move = (by: number) => (): void => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    row.current?.scrollBy({ left: by * row.current.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' })
  }
  return (
    <div className={`wg-strip${more.left ? ' more-left' : ''}${more.right ? ' more-right' : ''}`}>
      <div className={className} ref={row}>{children}</div>
      {more.left && <button className="wg-move left" aria-label={`Previous ${label}`} onClick={move(-1)}>‹</button>}
      {more.right && <button className="wg-move right" aria-label={`More ${label}`} onClick={move(1)}>›</button>}
    </div>
  )
}
