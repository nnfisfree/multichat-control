export interface Place { left: number; width: number; maxHeight: number; top?: number; bottom?: number }

const WIDTH = 420
const HEIGHT = 560
/** Shorter than this and the card sits beside the pointer instead of above or below the message. */
const ENOUGH = 420
/** In a window too narrow for that, a short card that scrolls still beats covering the message. */
const ENOUGH_NARROW = 240
const EDGE = 12
const NEAR = 6

/**
 * Where the user card opens: at the pointer, under the clicked message or above it, so the message stays
 * readable. Always inside the window and below the title bar (`from`).
 */
export function cardPlace(at: { x: number; y: number }, row: { top: number; bottom: number }, win: { width: number; height: number; from: number }): Place {
  const width = Math.min(WIDTH, win.width - 2 * EDGE)
  const lo = win.from + 6
  const hi = win.height - EDGE
  const height = Math.min(HEIGHT, hi - lo)
  const inside = (left: number): number => Math.max(EDGE, Math.min(left, win.width - EDGE - width))
  const left = inside(at.x - 40)
  const below = hi - (row.bottom + NEAR)
  const above = row.top - NEAR - lo
  const under: Place = { left, width, top: Math.max(lo, row.bottom + NEAR), maxHeight: Math.min(HEIGHT, below) }
  const over: Place = { left, width, bottom: Math.max(EDGE, win.height - row.top + NEAR), maxHeight: Math.min(HEIGHT, above) }
  if (below >= height) return under
  if (above >= height) return over
  const right = at.x + 16
  const beside = right + width <= win.width - EDGE || at.x - 16 - width >= EDGE
  if (Math.max(below, above) >= (beside ? ENOUGH : ENOUGH_NARROW)) return below >= above ? under : over
  return { left: inside(right + width <= win.width - EDGE ? right : at.x - 16 - width), width, top: Math.max(lo, Math.min(at.y - 60, hi - height)), maxHeight: height }
}
