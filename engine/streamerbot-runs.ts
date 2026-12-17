import type { SbRun, SbVariable } from '../shared/types'

/** Streamer.bot's own names for "an action started / did a step / finished" (category "raw"). */
export const RUN_EVENTS = ['Action', 'SubAction', 'ActionCompleted']

const KEEP = 200
const MAX_STEPS = 300
const MAX_VALUE = 5000
const SEND_MS = 150
// a run that sends nothing for this long has most likely been aborted, so stop showing it as running
const SILENT_MS = 30 * 60000
// viewers' names sit in the variables; nothing here needs to outlive the week
const KEEP_MS = 7 * 86400000
// already shown above the variables, so they go to the bottom of that list
const HOUSEKEEPING = ['actionId', 'actionName', 'queueName', 'runningActionId', 'actionQueuedAt']

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const time = (v: unknown): number | undefined => {
  const t = Date.parse(text(v))
  return Number.isFinite(t) ? t : undefined
}
const ended = (r: SbRun): boolean => r.status === 'done' || r.status === 'lost'

function variables(args: object): SbVariable[] {
  const last = (name: string): number => (HOUSEKEEPING.includes(name) ? 1 : 0)
  return Object.entries(args)
    .map(([name, v]) => {
      const value = typeof v === 'string' ? v : v === undefined ? '' : JSON.stringify(v, null, 1)
      return { name, value: value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}… (${value.length} characters)` : value }
    })
    .sort((a, b) => last(a.name) - last(b.name) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }))
}

/**
 * What Streamer.bot's actions are doing: running now, and what ran since the app connected. This is
 * memory only (streamerbot-log.ts saves the finished ones). Signals can arrive out of order (a step before its action's start),
 * so everything goes by the run's id. An action waiting in a queue sends nothing until it starts;
 * only the ones this app started are known before that.
 */
export class SbRuns {
  private runs = new Map<string, SbRun>()
  private seenAt = new Map<string, number>()
  // actions set to stay out of Streamer.bot's own history; it only says so when one finishes
  private excluded = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private sentAt = 0

  /** `over` gets each action once it's finished (or can't be followed any more). */
  constructor(private send: (runs: SbRun[]) => void, private over: (run: SbRun) => void = () => {}) {}

  /** Newest first. */
  list(): SbRun[] {
    return [...this.runs.values()].sort((a, b) => (b.startedAt ?? b.queuedAt ?? 0) - (a.startedAt ?? a.queuedAt ?? 0))
  }

  /** Takes the reply to "run this action": it's in its queue now. */
  queued(args: any): void {
    const id = text(args?.runningActionId)
    if (!id || this.excluded.has(text(args.actionId))) return
    this.touch(id, args.actionId, args.actionName, args)
    this.changed()
  }

  event(type: string, data: any): void {
    const id = text(data?.id)
    if (!id) return
    const kind = type.toLowerCase()
    const actionId = text(kind === 'subaction' ? data.parentId : data.actionId)
    if (kind === 'actioncompleted') {
      if (data.excludeFromHistory === true) {
        this.excluded.add(actionId)
        if (this.runs.has(id)) {
          this.drop(id)
          this.changed()
        }
        return
      }
      this.excluded.delete(actionId)
    }
    if (this.excluded.has(actionId)) return
    const run = this.touch(id, actionId, kind === 'subaction' ? data.parentName : data.name, data.arguments)
    if (kind === 'subaction') {
      const step = text(data.name)
      if (step && run.steps.length < MAX_STEPS) run.steps = [...run.steps, step]
    }
    if (kind === 'actioncompleted') {
      run.status = 'done'
      run.startedAt = time(data.startedAt) ?? run.startedAt
      run.endedAt = time(data.completedAt) ?? Date.now()
      run.durationMs = typeof data.duration === 'number' ? data.duration : run.startedAt ? run.endedAt - run.startedAt : undefined
      if (data.success === false) run.problem = true
      this.over(run)
    } else if (run.status !== 'done') {
      run.status = 'running'
      run.startedAt ??= Date.now()
    }
    this.changed()
  }

  /** Finds or adds a run. Always a new object, so the list notices the change. */
  private touch(id: string, actionId: unknown, name: unknown, args: any): SbRun {
    const old = this.runs.get(id)
    const run: SbRun = old ? { ...old } : { id, actionId: text(actionId), name: text(name) || 'Unnamed action', queue: '', status: 'waiting', variables: [], steps: [] }
    // a late step can't take away what the finished action reported
    if (args && typeof args === 'object' && run.status !== 'done') {
      run.variables = variables(args)
      run.queue = text(args.queueName) || run.queue
      run.queuedAt = time(args.actionQueuedAt) ?? run.queuedAt
      run.user = text(args.user) || text(args.userName) || run.user
      run.trigger = text(args.triggerName) || text(args.triggeredBy) || run.trigger
      run.input = text(args.rawInput) || run.input
    }
    this.runs.set(id, run)
    this.seenAt.set(id, Date.now())
    return run
  }

  /** Streamer.bot went away (or stayed silent for `silentFor`): these can't be followed any more. */
  lost(silentFor = 0): void {
    let any = false
    for (const [id, run] of this.runs) {
      if (ended(run) || Date.now() - (this.seenAt.get(id) ?? 0) < silentFor) continue
      any = true
      if (run.status === 'waiting') this.drop(id)
      else {
        const gone: SbRun = { ...run, status: 'lost' }
        this.runs.set(id, gone)
        this.over(gone)
      }
    }
    if (any) this.changed()
  }

  /** Runs once a minute. */
  tidy(): void {
    this.lost(SILENT_MS)
    const old = [...this.seenAt].filter(([, at]) => Date.now() - at > KEEP_MS)
    for (const [id] of old) this.drop(id)
    if (old.length) this.changed()
  }

  clear(): void {
    if (!this.runs.size) return
    this.runs.clear()
    this.seenAt.clear()
    this.changed()
  }

  private drop(id: string): void {
    this.runs.delete(id)
    this.seenAt.delete(id)
  }

  // sent straight away, then at most once per SEND_MS while a busy bot keeps going
  private changed(): void {
    for (const [id, run] of this.runs) {
      if (this.runs.size <= KEEP) break
      if (ended(run)) this.drop(id)
    }
    if (this.timer) return
    const push = (): void => {
      this.timer = null
      this.sentAt = Date.now()
      this.send(this.list())
    }
    const wait = this.sentAt + SEND_MS - Date.now()
    if (wait <= 0) push()
    else this.timer = setTimeout(push, wait)
  }
}
