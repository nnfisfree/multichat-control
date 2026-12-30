import { plainNote } from '../shared/events'
import type { StreamEvent } from '../shared/types'
import { core } from './core'

const KEEP = 500
const KEEP_REMOVED = 5000

async function readList(name: string): Promise<unknown[]> {
  try {
    const list = JSON.parse((await core.readFile(name)) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/** Recent events, so the list isn't empty at the start. */

export async function loadEvents(): Promise<StreamEvent[]> {
  const list = (await readList('events.json')) as any[]

  // Fulfil and Refund would act on old redemptions

  return list.filter((e) => e && typeof e.id === 'string' && typeof e.ts === 'number' && !e.test && e.type !== 'clip').map(({ actions: _old, ...e }) => cleanBmc({ ...e, history: true }))
}

/** older notes still have BMC's HTML in them */

export function cleanBmc<T extends Pick<StreamEvent, 'source' | 'message' | 'actor'>>(e: T): T {
  return e.source === 'buymeacoffee' && e.message ? { ...e, message: plainNote(e.message, e.actor) } : e
}

export function saveEvents(events: StreamEvent[]): void {
  const recent = events.filter((e) => !e.test).sort((a, b) => a.ts - b.ts).slice(-KEEP)

  // live events don't need this

  void core.writeFile('events.json', JSON.stringify(recent)).catch(() => {})
}

/** or the platforms' history would bring them back */

export async function loadRemoved(): Promise<string[]> {
  return (await readList('events-removed.json')).filter((x): x is string => typeof x === 'string')
}

export function saveRemoved(ids: string[]): void {
  void core.writeFile('events-removed.json', JSON.stringify(ids.slice(-KEEP_REMOVED))).catch(() => {})
}
