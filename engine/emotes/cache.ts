import type { Emote } from '../../shared/types'
import { core } from '../core'

const file = (key: string): string => `emote-cache/${key.replace(/[^\w-]/g, '_')}.json`

/** The picker opens right away with last session's list. */

export async function loadEmoteCache(key: string): Promise<Emote[] | null> {
  try {
    const text = await core.readFile(file(key))
    const list = text ? JSON.parse(text) : null
    return Array.isArray(list) && list.length ? list : null
  } catch {
    return null
  }
}

export function saveEmoteCache(key: string, list: Emote[]): void {

  // only a speed-up

  void core.writeFile(file(key), JSON.stringify(list)).catch(() => {})
}
