import type { SbRun } from '../shared/types'
import { YOUTUBE_KEEP_MS } from '../shared/app-config'
import { core } from './core'

const FOLDER = 'logs/streamer.bot-actions-history'
const KEEP_STREAMS = 10
// same gap as the chat history: this long without an action, and the next one starts a new file
const GAP_MS = 2 * 60 * 60 * 1000
// a stream that comes back this soon (OBS restarted, connection dropped) stays in its file
const SAME_STREAM_MS = 30 * 60 * 1000
// a bot left running for days with timed actions still gets a new file now and then
const MAX_AGE_MS = 48 * 60 * 60 * 1000
// viewers' names are in here, YouTube's too, so it goes by the same limit as YouTube's chat
const KEEP_MS = YOUTUBE_KEEP_MS
const MAX_CHARS = 5_000_000
const FLUSH_MS = 3000
const EXPIRE_EVERY_MS = 24 * 60 * 60 * 1000

const NAME = /\/(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)(_live)?\.log$/
const HEAD = /^=== (\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) /gm
// these never belong in a readable file
const SECRET = /pass(word|wd)|secret|token|api_?key|stream_?key|authorization|cookie/i

const two = (n: number): string => String(n).padStart(2, '0')
const day = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const clock = (d: Date, sep: string): string => [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(sep)
const timeIn = (m: RegExpMatchArray): number => new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()
const length = (ms: number): string => (ms < 1000 ? `${Math.max(0, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`)

function entry(r: SbRun): string {
  const at = new Date(r.startedAt ?? r.queuedAt ?? Date.now())
  const lines = [`=== ${day(at)} ${clock(at, ':')} ${r.name.replace(/\s+/g, ' ')}`]
  const wait = r.queuedAt && r.startedAt ? ` (waited ${length(r.startedAt - r.queuedAt)})` : ''
  lines.push(`Queue: ${r.queue || 'unknown'}${wait}`)
  lines.push(r.status === 'lost' ? 'Ran for: unknown, its end was never reported' : `Ran for: ${r.durationMs === undefined ? 'unknown' : length(r.durationMs)}`)
  if (r.problem) lines.push('Streamer.bot reported a problem')
  if (r.trigger) lines.push(`Started by: ${r.trigger}`)
  if (r.user) lines.push(`Viewer: ${r.user}`)
  lines.push(`Variables: ${r.variables.length}`)
  for (const v of r.variables) lines.push(`  ${v.name} = ${SECRET.test(v.name) ? '(hidden)' : v.value.replace(/\r?\n/g, '\n    ')}`)
  lines.push(`Steps: ${r.steps.length}`)
  r.steps.forEach((s, i) => {
    const shown = SECRET.test(s) ? s.replace(/ to .*$/s, ' to (hidden)') : s
    lines.push(`  ${i + 1}. ${shown.replace(/\r?\n/g, '\n    ')}`)
  })
  return `${lines.join('\n')}\n\n`
}

/**
 * Finished Streamer.bot actions as plain text, one file per stream, in the logs folder: the last
 * ten streams, and nothing older than a month. Files written while the streaming app was live end
 * in "_live" and are counted on their own, so a bot busy off stream never pushes a stream out.
 */
export class SbLog {
  private names: string[] = []
  private current: { name: string; start: number; last: number; size: number; live: boolean } | null = null
  private live = false
  private liveAt = 0
  private buffer = ''
  private timer: ReturnType<typeof setTimeout> | null = null
  // one write at a time, or trimming a full file could lose what's appended meanwhile
  private writing: Promise<void> = Promise.resolve()

  constructor(private enabled: () => boolean) {}

  /** Continues the latest file if its last action was only a little while ago. */
  async init(): Promise<void> {
    this.names = (await core.listFolder(FOLDER).catch((): string[] => [])).filter((n) => NAME.test(n)).sort()
    if (!this.enabled()) return this.clear()
    this.tidy()
    setInterval(() => this.tidy(), EXPIRE_EVERY_MS)
    const name = this.names.at(-1)
    if (!name) return
    const text = (await core.readFile(name).catch(() => null)) ?? ''
    const times = [...text.matchAll(HEAD)].map(timeIn)
    const last = times.at(-1) ?? 0
    // an action that finished while the file was being read may have started one already
    if (!this.current && Date.now() - last < GAP_MS) this.current = { name, start: timeIn(name.match(NAME)!), last, size: text.length, live: name.endsWith('_live.log') }
  }

  /** Whether the streaming app is live, on every one of its updates. */
  setLive(live: boolean): void {
    const now = Date.now()
    if (live && !this.live && this.current) {
      const same = this.current.live && now - Math.max(this.current.last, this.liveAt) < SAME_STREAM_MS
      if (!same) this.close()
    }
    if (live) this.liveAt = now
    this.live = live
  }

  add(run: SbRun): void {
    if (!this.enabled()) return
    const now = Date.now()
    const c = this.current
    if (c && ((!this.live && now - c.last > GAP_MS) || now - c.start > MAX_AGE_MS)) this.close()
    if (!this.current) {
      const d = new Date(now)
      const name = `${FOLDER}/${day(d)}_${clock(d, '-')}${this.live ? '_live' : ''}.log`
      this.current = { name, start: now, last: now, size: 0, live: this.live }
      if (!this.names.includes(name)) this.names.push(name)
      this.tidy()
    }
    const text = entry(run)
    this.current!.last = now
    this.current!.size += text.length
    this.buffer += text
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const c = this.current
    if (!c || !this.buffer) return
    const text = this.buffer
    this.buffer = ''
    // the log is nice to have, the app keeps working if a write fails
    this.queue(() => core.appendFile(c.name, text))
    if (c.size > MAX_CHARS) {
      c.size = MAX_CHARS * 0.6
      this.queue(async () => {
        const all = (await core.readFile(c.name)) ?? ''
        const cut = all.indexOf('\n=== ', all.length - MAX_CHARS * 0.6)
        if (cut > 0) await core.writeFile(c.name, all.slice(cut + 1))
      })
    }
  }

  /** Turned off in Settings: everything saved goes too. */
  clear(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.buffer = ''
    this.current = null
    for (const name of this.names.splice(0)) this.queue(() => core.removeFile(name))
  }

  private close(): void {
    this.flush()
    this.current = null
  }

  private queue(write: () => Promise<void>): void {
    this.writing = this.writing.then(write).catch(() => {})
  }

  private tidy(): void {
    const old = (n: string): boolean => Date.now() - timeIn(n.match(NAME)!) > KEEP_MS
    const extra = (live: boolean): string[] => this.names.filter((n) => n.endsWith('_live.log') === live).slice(0, -KEEP_STREAMS)
    const gone = new Set([...this.names.filter(old), ...extra(true), ...extra(false)])
    if (!gone.size) return
    this.names = this.names.filter((n) => !gone.has(n))
    for (const name of gone) {
      if (this.current?.name === name) this.close()
      this.queue(() => core.removeFile(name))
    }
  }
}
