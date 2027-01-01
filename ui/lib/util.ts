import { useEffect, useState, type RefObject } from 'react'

/** 90000 becomes "1:30" */

export const countdown = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const rand = (a: number, b: number): number => a + Math.random() * (b - a)

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Rust throws plain strings, everyone else throws errors. */

export const errorLine = (e: any): string => String(e?.message ?? e)

/** Runs a button's action and keeps what went wrong. Closing a login window isn't wrong. */

export function useAct(): { err: string; setErr(text: string): void; act(fn: () => Promise<unknown>): () => void } {
  const [err, setErr] = useState('')
  const act = (fn: () => Promise<unknown>) => (): void => {
    setErr('')
    fn().catch((e) => { if (!/cancelled/i.test(errorLine(e))) setErr(errorLine(e)) })
  }
  return { err, setErr, act }
}

export function useClickAway(box: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => { if (!box.current?.contains(e.target as Node)) close() }
    window.addEventListener('mousedown', away)
    return () => window.removeEventListener('mousedown', away)
  }, [open])
}
