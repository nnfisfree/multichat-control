import { DEFAULT_SETTINGS, type Settings } from '../../shared/types'

/**
 * Settings backup: a small JSON file with how the app looks and behaves, to bring to another PC or
 * a fresh install. Never logins or keys (those aren't in settings, they're encrypted separately),
 * and nothing that only makes sense on this PC.
 */

/** Left out: which accounts are connected, what's been seen or dismissed here, and the saved chat. */
const SKIP = new Set<keyof Settings>([
  'tiktokUsername', 'alertService', 'seenVersion', 'setupDismissed', 'obsTipSeen', 'youtubeNoticeSeen',
  // turning these off deletes what's saved, so a backup never does that
  'keepChatHistory', 'sbKeepLogs'
])

/** Lists of people: a backup's list replaces the one here instead of being mixed in. */
const REPLACE = new Set<keyof Settings>(['ignoredUsers', 'highlightedUsers', 'savedMessages'])

const KIND = 'MultichatControl settings backup'

interface BackupFile { kind: string; format: number; appVersion: string; savedAt: string; settings: Partial<Settings> }

export function makeBackup(settings: Settings, appVersion: string): { name: string; text: string } {
  const kept = Object.fromEntries(Object.entries(settings).filter(([k]) => !SKIP.has(k as keyof Settings)))
  const file: BackupFile = { kind: KIND, format: 1, appVersion, savedAt: new Date().toISOString(), settings: kept }
  const day = new Date().toLocaleDateString('en-CA')
  return { name: `MultichatControl-settings-${day}.json`, text: JSON.stringify(file, null, 2) }
}

export interface ReadBackup { patch: Partial<Settings>; count: number; savedAt: Date | null; appVersion: string }

const kindOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)

/**
 * Checks a backup file and turns it into settings to apply. Only settings this version knows, each
 * with the right kind of value; anything else is quietly left out, so an older or newer backup works.
 */
export function readBackup(text: string): ReadBackup {
  let file: Partial<BackupFile>
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error("That file isn't a settings backup.")
  }
  if (file?.kind !== KIND || kindOf(file.settings) !== 'object') throw new Error("That file isn't a MultichatControl settings backup.")
  const patch: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(file.settings!)) {
    const k = key as keyof Settings
    if (!(k in DEFAULT_SETTINGS) || SKIP.has(k)) continue
    const def = DEFAULT_SETTINGS[k]
    if (kindOf(value) !== kindOf(def)) continue
    if (typeof value === 'number' && !Number.isFinite(value)) continue
    // groups of switches: start from the defaults, so a switch the backup doesn't have yet still works
    patch[k] = kindOf(value) === 'object' && !REPLACE.has(k) ? { ...(def as object), ...(value as object) } : value
  }
  const count = Object.keys(patch).length
  if (!count) throw new Error('That backup has no settings this version can use.')
  const saved = file.savedAt ? new Date(file.savedAt) : null
  return { patch: patch as Partial<Settings>, count, savedAt: saved && !isNaN(saved.getTime()) ? saved : null, appVersion: String(file.appVersion ?? '') }
}

type Picker = { suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }
const TYPES = [{ description: 'Settings backup', accept: { 'application/json': ['.json'] } }]

/** Windows' own Save dialog. False when it was closed without saving. */
export async function saveFile(name: string, text: string): Promise<boolean> {
  const w = window as unknown as { showSaveFilePicker(o: Picker): Promise<FileSystemFileHandle> }
  let handle: FileSystemFileHandle
  try {
    handle = await w.showSaveFilePicker({ suggestedName: name, types: TYPES })
  } catch (e) {
    if ((e as Error).name === 'AbortError') return false
    throw e
  }
  const out = await handle.createWritable()
  await out.write(text)
  await out.close()
  return true
}

/** Windows' own Open dialog. Null when it was closed without picking a file. */
export async function openFile(): Promise<string | null> {
  const w = window as unknown as { showOpenFilePicker(o: Picker): Promise<FileSystemFileHandle[]> }
  try {
    const [handle] = await w.showOpenFilePicker({ types: TYPES })
    const file = await handle.getFile()
    if (file.size > 2 * 1024 * 1024) throw new Error("That file is too big to be a settings backup.")
    return await file.text()
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null
    throw e
  }
}
