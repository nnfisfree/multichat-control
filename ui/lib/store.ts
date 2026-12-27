import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { standaloneSource } from '../../shared/events'
import { eventShown, inEventsTab } from '../../shared/event-prefs'
import { PLATFORMS } from '../../shared/types'
import { isReloginNotice, reloginDone } from '../../shared/relogin'
import type { SbRun, AlertSource, HistorySession, ObsState, StreamerbotState, SpeakerbotState, PinnedMessage, PlatformUsers, RaidInfo, SharedChat, Bootstrap, ChatMessage, ConnectionState, HubBatch, HypeTrain, IntegrationState, Pinata, Platform, Settings, StreamEvent, SecretState, SevenTvLook, UpdateState } from '../../shared/types'

const MAX_MESSAGES = 3000
const MAX_EVENTS = 1500
// hard cap even while paused, in case someone pauses and forgets
const MAX_HELD = 20000

export interface State {
  ready: boolean
  boot: Bootstrap | null
  settings: Settings | null
  secrets: SecretState
  messages: ChatMessage[]
  events: StreamEvent[]
  statuses: Partial<Record<Platform, ConnectionState>>
  unreadEvents: number
  pronouns: Record<string, string>
  cosmetics: Record<string, SevenTvLook>
  hype: HypeTrain | null
  pinata: Pinata | null
  actionsVersion: Partial<Record<Platform, number>>
  update: UpdateState | null
  integrations: Partial<Record<AlertSource, IntegrationState>>
  panelSignedIn: boolean | null
  /** Past streams' chat, oldest first, with a divider before each stream. */
  history: ChatMessage[]
  historySessions: HistorySession[]
  /** How many saved streams are loaded, counting back from the newest. */
  historyShown: number
  /** A message chat should scroll to and flash (from the search). n changes on every jump. */
  focus: { id: string; n: number } | null
  /** Refreshed every minute, and more often while the Users drawer is open. */
  users: Partial<Record<Platform, PlatformUsers>>
  obs: ObsState
  streamerbot: StreamerbotState
  /** Streamer.bot's running and finished actions, newest first. */
  sbRuns: SbRun[]
  speakerbot: SpeakerbotState
  pinned: PinnedMessage | null
  raid: RaidInfo | null
  sharedChat: SharedChat | null
  /** When the streamer last triggered one of their own rewards or Power-ups. */
  selfRedeemAt: number
}

let state: State = { ready: false, boot: null, settings: null, secrets: { obsPassword: false, sbPassword: false, spPassword: false, slToken: false, tiktokKey: false }, messages: [], events: [], statuses: {}, unreadEvents: 0, pronouns: {}, cosmetics: {}, hype: null, pinata: null, actionsVersion: {}, update: null, integrations: {}, panelSignedIn: null, history: [], historySessions: [], historyShown: 0, focus: null, users: {}, obs: { status: 'off' }, streamerbot: { status: 'off', actions: [], commands: [] }, sbRuns: [], speakerbot: { status: 'off' }, pinned: null, raid: null, sharedChat: null, selfRedeemAt: 0 }
const listeners = new Set<() => void>()
let eventsOpen = false
// while the user is scrolled up reading, keep old rows so their scroll position doesn't jump
let holdHistory = false

function set(next: Partial<State>): void {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

// stuff in the startup snapshot can show up again in the first live batch
let snapshotIds = new Set<string>()

function apply(b: HubBatch): void {
  const incoming = { messages: b.messages.filter((m) => !snapshotIds.has(m.id)), events: b.events.filter((e) => !snapshotIds.has(e.id)) }
  let messages = state.messages
  if (incoming.messages.length) {
    messages = messages.concat(incoming.messages)
    const limit = holdHistory ? MAX_HELD : MAX_MESSAGES
    if (messages.length > limit) messages = messages.slice(messages.length - limit)
  }
  if (b.updated?.length) {
    const changed = new Map(b.updated.map((m) => [m.id, m]))
    messages = messages.map((m) => changed.get(m.id) ?? m)
  }
  let history = state.history
  if (b.deleted.length || b.purged.length) {
    const ids = new Set(b.deleted)
    // No `!m.deleted` check here: the engine runs in this page and sets `deleted` on the same objects
    // before the batch arrives, so the flag is already true. A new object is what makes the row redraw.
    const hit = (m: ChatMessage): boolean => ids.has(m.id) || b.purged.some((p) => p.platform === m.platform && (!p.userId || p.userId === m.author?.id))
    messages = messages.map((m) => (hit(m) ? { ...m, deleted: true } : m))
    // earlier messages of the same stream, loaded back after a restart, get removed too
    if (history.some(hit)) history = history.map((m) => (hit(m) ? { ...m, deleted: true } : m))
  }
  if (b.forgotten?.length) {
    const gone = new Set(b.forgotten)
    const keep = (m: ChatMessage): boolean => !!m.divider || !gone.has(m.platform)
    messages = messages.filter(keep)
    history = history.filter(keep)
  }
  let events = incoming.events.length ? state.events.concat(incoming.events).slice(-MAX_EVENTS) : state.events
  if (b.replacedEvents?.length) {
    const swap = new Map(b.replacedEvents.map((e) => [e.replaces, e]))
    events = events.map((e) => swap.get(e.id) ?? e)
  }
  if (b.updatedEvents?.length) {
    const swap = new Map(b.updatedEvents.map((e) => [e.id, e]))
    events = events.map((e) => swap.get(e.id) ?? e)
  }
  if (b.foldedEvents?.length) {
    const gone = new Set(b.foldedEvents)
    events = events.filter((e) => !gone.has(e.id))
  }
  if (b.forgotten?.length) events = events.filter((e) => e.source || !b.forgotten!.includes(e.platform))
  const statuses = { ...state.statuses }
  for (const s of b.statuses) statuses[s.platform] = s
  retireRelogin(b.statuses.map((s) => s.platform))
  const pronouns = Object.keys(b.pronouns).length ? { ...state.pronouns, ...b.pronouns } : state.pronouns
  const cosmetics = b.cosmetics ? { ...state.cosmetics, ...b.cosmetics } : state.cosmetics
  const hype = b.hype === undefined ? state.hype : b.hype
  const pinata = b.pinata === undefined ? state.pinata : b.pinata
  let actionsVersion = state.actionsVersion
  for (const p of b.actionsChanged ?? []) actionsVersion = { ...actionsVersion, [p]: (actionsVersion[p] ?? 0) + 1 }
  const pinned = b.pinned === undefined ? state.pinned : b.pinned
  const raid = b.raid === undefined ? state.raid : b.raid
  const sharedChat = b.sharedChat === undefined ? state.sharedChat : b.sharedChat
  const selfRedeemAt = b.selfRedeem ?? state.selfRedeemAt
  const integrations = b.integrations?.length ? { ...state.integrations, ...Object.fromEntries(b.integrations.map((i) => [i.source, i])) } : state.integrations
  set({ messages, history, events, statuses, pronouns, cosmetics, hype, pinata, actionsVersion, integrations, pinned, raid, sharedChat, selfRedeemAt, unreadEvents: eventsOpen ? 0 : state.unreadEvents + incoming.events.filter((e) => !e.history && (!state.settings || inEventsTab(state.settings, e))).length })
}

// must match the .relogin-done transition in theme.css
const RELOGIN_FADE_MS = 600
let reloginTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Fades out and removes a platform's "log in again" notices once it has every scope. The timer is here and not
 * in the row, so notices scrolled out of view go away too.
 */
function retireRelogin(platforms: Platform[]): void {
  if (!platforms.length || reloginTimer) return
  reloginTimer = setTimeout(() => {
    reloginTimer = null
    const gone = (m: ChatMessage): boolean => isReloginNotice(m) && reloginDone(state.statuses[m.platform])
    if (state.messages.some(gone)) set({ messages: state.messages.filter((m) => !gone(m)) })
  }, RELOGIN_FADE_MS)
}

async function init(): Promise<void> {
  window.nnf.onBatch(apply)
  window.nnf.onSettings((settings) => set({ settings }))
  window.nnf.onUpdate((update) => set({ update }))
  window.nnf.onPanelSignedIn((panelSignedIn) => set({ panelSignedIn }))
  window.nnf.onObs((obs) => set({ obs }))
  window.nnf.onStreamerbot((streamerbot) => set({ streamerbot }))
  window.nnf.onSbRuns((sbRuns) => set({ sbRuns }))
  window.nnf.onSpeakerbot((speakerbot) => set({ speakerbot }))
  const boot = await window.nnf.bootstrap()
  snapshotIds = new Set([...boot.messages, ...boot.events].map((x) => x.id))
  set({
    ready: true, boot, settings: boot.settings, secrets: boot.secrets, messages: boot.messages, events: boot.events, pronouns: boot.pronouns, cosmetics: boot.cosmetics ?? {}, hype: boot.hype, pinata: boot.pinata ?? null, update: boot.update,
    statuses: Object.fromEntries(boot.statuses.map((s) => [s.platform, s])),
    integrations: Object.fromEntries(boot.integrations.map((i) => [i.source, i])),
    panelSignedIn: boot.panelSignedIn,
    obs: boot.obs,
    streamerbot: boot.streamerbot,
    sbRuns: boot.sbRuns,
    speakerbot: boot.speakerbot,
    pinned: boot.pinned,
    raid: boot.raid,
    sharedChat: boot.sharedChat ?? null
  })
  // only the latest past stream up front, older ones load on request
  const sessions = await window.nnf.history.sessions().catch((): HistorySession[] => [])
  set({ historySessions: sessions })
  if (sessions.length) await loadOlderHistory()
  // keep the viewer count next to the Users button fresh even with the drawer closed
  setTimeout(() => void refreshUsers(), 8000)
  setInterval(() => void refreshUsers(), 60000)
}

const when = (ts: number): string => new Date(ts).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const divider = (id: string, ts: number, text: string): ChatMessage => ({
  id: `divider-${id}`, platform: 'twitch', ts, kind: 'system', divider: text, author: { id: '', name: '', badges: [] }, parts: []
})

/** Loads one more past stream above the ones already shown. */
export async function loadOlderHistory(): Promise<void> {
  const sessions = state.historySessions
  const next = sessions[sessions.length - 1 - state.historyShown]
  if (!next) return
  const live = new Set(state.messages.map((m) => m.id))
  const msgs = (await window.nnf.history.load(next.id)).filter((m) => !live.has(m.id))
  const count = `${next.count.toLocaleString()} message${next.count === 1 ? '' : 's'}`
  const rows = [divider(next.id, next.start, `Stream of ${when(next.start)} · ${count}`), ...msgs]
  // first time: also add a divider marking where this session starts
  const now = state.historyShown === 0 ? [divider('now', Date.now(), 'This session')] : []
  set({ history: [...rows, ...state.history, ...now], historyShown: state.historyShown + 1 })
}

/**
 * Everything the search looks through: every saved stream plus this session's chat, oldest first,
 * each with the stream it belongs to. Saved streams are read from the engine's memory, not disk.
 */
export async function searchable(): Promise<{ m: ChatMessage; stream: string }[]> {
  const sessions = await window.nnf.history.sessions().catch((): HistorySession[] => [])
  const byId = new Map<string, { m: ChatMessage; stream: string }>()
  for (const s of sessions) {
    const label = `Stream of ${when(s.start)}`
    for (const m of await window.nnf.history.load(s.id).catch((): ChatMessage[] => [])) byId.set(m.id, { m, stream: label })
  }
  // live copies are newer (deletions), but keep the stream they were saved under
  for (const m of state.messages) byId.set(m.id, { m, stream: byId.get(m.id)?.stream ?? 'This session' })
  return [...byId.values()].filter(({ m }) => !m.divider && !m.deleted).sort((a, b) => a.m.ts - b.m.ts)
}

/** Scrolls chat to a message, first loading older streams until it's in the list. */
export async function jumpTo(id: string): Promise<boolean> {
  const has = (): boolean => state.messages.some((m) => m.id === id) || state.history.some((m) => m.id === id)
  while (!has() && state.historyShown < state.historySessions.length) await loadOlderHistory()
  if (!has()) return false
  set({ focus: { id, n: (state.focus?.n ?? 0) + 1 } })
  return true
}

let usersBusy = false
export async function refreshUsers(): Promise<void> {
  if (usersBusy) return
  usersBusy = true
  try {
    const live = PLATFORMS.filter((p) => connected(state.statuses, p))
    const results = await Promise.all(live.map((p) => window.nnf.users(p).catch(() => null)))
    const users: State['users'] = {}
    for (const r of results) if (r) users[r.platform] = r
    set({ users })
  } finally {
    usersBusy = false
  }
}

/** Clears chat in the app and deletes saved history. Doesn't touch the actual platform chat. */
export async function clearHistory(): Promise<void> {
  await window.nnf.history.clear()
  set({ history: [], historySessions: [], historyShown: 0, messages: [], focus: null })
}

/** Removes events for good, in the UI and in the saved list. */
export async function removeEvents(ids: string[]): Promise<void> {
  if (!ids.length) return
  await window.nnf.removeEvents(ids)
  const gone = new Set(ids)
  set({ events: state.events.filter((e) => !gone.has(e.id)) })
}

export const setEventsOpen = (open: boolean): void => {
  eventsOpen = open
  if (open) set({ unreadEvents: 0 })
}

export const setHoldHistory = (hold: boolean): void => {
  holdHistory = hold
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  set({ settings: { ...state.settings!, ...patch } })
  set({ settings: await window.nnf.saveSettings(patch) })
}

/** Current state, for code outside React components. */
export const getState = (): State => state

export const setSecrets = (secrets: SecretState): void => set({ secrets })

export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, () => pick(state))
}

export function useInit(): void {
  useEffect(() => {
    void init()
  }, [])
}

export function useFiltered(items: ChatMessage[], tab: Platform | 'all', s: Pick<Settings, 'chatEvents' | 'platformPrefs' | 'ignoredUsers'>): ChatMessage[] {
  const { chatEvents, platformPrefs, ignoredUsers } = s
  const ignored = ignoredUsers ?? {}
  return useMemo(() => items.filter((m) => {
    if (m.divider) return true
    if (m.shared && platformPrefs?.twitch?.showShared === false) return false
    if (tab !== 'all' && m.platform !== tab && !(m.event && standaloneSource(m.event))) return false
    // ignored chatters: their messages leave chat, their events (subs, gifts...) still show
    if (!m.event && m.kind !== 'system' && m.author.id && `${m.platform}:${m.author.id}` in ignored) return false
    return !m.event || eventShown({ chatEvents, platformPrefs }, m.event, 'chat')
  }), [items, tab, chatEvents, platformPrefs, ignored])
}

export function connected(s: Partial<Record<Platform, ConnectionState>>, p: Platform): boolean {
  const st = s[p]?.status
  return st === 'connected' || st === 'reconnecting' || st === 'waiting'
}
