import { Socket as WebSocket } from './socket'
import type { ActionResult, SpeakerbotControl, SpeakerbotState } from '../shared/types'
import { core } from './core'
import { log } from './log'
import { backoff } from './net'
import { store } from './store'

// Speaker.bot is by Streamer.bot's developer and its WebSocket server speaks the same protocol: a
// Hello (with a password challenge when Authentication is on), then { request, id, ... } messages.
// Its documented requests: Speak, Stop, Enable, Disable, Events, Mode, Pause, Resume, Clear.
const HELLO_WAIT_MS = 1500
// Speaker.bot's docs say 7680, but it really listens on 7580 by default. Both are tried after the
// port in Settings, and whichever answers is saved.
const KNOWN_PORTS = [7580, 7680]
// longer text is cut, so one wall of text can't hold up the TTS queue for minutes
const MAX_SPEAK = 500

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
// Speaker.bot's replies aren't documented: any answer that isn't an error counts as done
const answered = (r: any): boolean => !!r && !r.error && String(r.status ?? 'ok').toLowerCase() === 'ok'

const CONTROL: Record<SpeakerbotControl, { request: string; data?: Record<string, string>; done: string }> = {
  stop: { request: 'Stop', done: 'Stopped what Speaker.bot was saying.' },
  pause: { request: 'Pause', done: 'Speaker.bot queue paused.' },
  resume: { request: 'Resume', done: 'Speaker.bot queue resumed.' },
  clear: { request: 'Clear', done: 'Speaker.bot queue cleared.' },
  enable: { request: 'Enable', done: 'Speaker.bot text-to-speech turned on.' },
  disable: { request: 'Disable', done: 'Speaker.bot text-to-speech turned off.' },
  'events-on': { request: 'Events', data: { state: 'on' }, done: 'Speaker.bot now reads events.' },
  'events-off': { request: 'Events', data: { state: 'off' }, done: "Speaker.bot no longer reads events." },
  'mode-all': { request: 'Mode', data: { mode: 'all' }, done: 'Speaker.bot now reads every message.' },
  'mode-command': { request: 'Mode', data: { mode: 'command' }, done: 'Speaker.bot now reads only its TTS commands.' }
}

/** Talks to Speaker.bot's WebSocket server on this PC: reads text aloud and controls its queue. */
export class SpeakerbotLink {
  private ws: WebSocket | null = null
  private run = 0
  private attempt = 0
  private seq = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private helloTimer: ReturnType<typeof setTimeout> | null = null
  private pending = new Map<string, (msg: any) => void>()
  private state: SpeakerbotState = { status: 'off' }

  /** `onPort` saves the port Speaker.bot was found on, when it isn't the one in Settings. */
  constructor(private send: (s: SpeakerbotState) => void, private onPort: (port: number) => void = () => {}) {}

  get(): SpeakerbotState {
    return this.state
  }

  private set(next: Partial<SpeakerbotState>): void {
    this.state = { ...this.state, ...next }
    this.send(this.state)
  }

  start(): void {
    this.stop()
    const run = ++this.run
    if (!store.settings.spEnabled) return this.set({ status: 'off', detail: undefined, version: undefined })
    this.set({ status: 'connecting', detail: undefined })
    this.open(run)
  }

  stop(): void {
    this.run++
    if (this.helloTimer) clearTimeout(this.helloTimer)
    if (this.timer) clearTimeout(this.timer)
    this.helloTimer = this.timer = null
    for (const done of this.pending.values()) done(null)
    this.pending.clear()
    this.ws?.close()
    this.ws = null
  }

  /** The port in Settings first, then Speaker.bot's usual ones. */
  private ports(): number[] {
    const saved = Number(store.settings.spPort)
    return [...new Set([...(saved > 0 && saved < 65536 ? [saved] : []), ...KNOWN_PORTS])]
  }

  /** `tries` = which of ports() to try now; a full round without an answer waits before the next. */
  private open(run: number, tries = 0): void {
    const ports = this.ports()
    const port = ports[tries % ports.length]
    const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { handshakeTimeout: 5000 })
    this.ws = ws
    // set once retrying is pointless (missing or wrong password)
    let refused = false
    let greeted = false
    let authenticating = false

    const ready = (version?: string): void => {
      if (run !== this.run || greeted) return
      greeted = true
      if (this.helloTimer) clearTimeout(this.helloTimer)
      this.attempt = 0
      log('speakerbot', `connected on port ${port}${version ? ` to ${version}` : ''}`)
      if (port !== Number(store.settings.spPort)) this.onPort(port)
      this.set({ status: 'connected', detail: undefined, version })
    }
    const refuse = (detail: string): void => {
      refused = true
      this.set({ status: 'error', detail })
    }

    ws.on('open', () => {
      if (run !== this.run) return
      // a version without Hello just starts answering requests
      this.helloTimer = setTimeout(() => ready(), HELLO_WAIT_MS)
    })
    ws.on('message', (raw) => {
      if (run !== this.run) return
      let msg: any
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }
      if (typeof msg?.id === 'string' && this.pending.has(msg.id) && !msg.event) {
        const done = this.pending.get(msg.id)!
        this.pending.delete(msg.id)
        return done(msg)
      }
      if (msg?.request === 'Hello' && !greeted) {
        if (this.helloTimer) clearTimeout(this.helloTimer)
        const version = text(msg.info?.version) || undefined
        const auth = msg.authentication
        if (!auth?.salt || !auth?.challenge) return ready(version)
        void (async () => {
          if (!(await core.secretState()).spPassword) {
            refuse('Speaker.bot asks for a password. Add it in Settings → Connections → Speaker.bot.')
            return ws.close()
          }
          authenticating = true
          const authentication = await core.spAuth(auth.salt, auth.challenge)
          const r = await this.request('Authenticate', { authentication })
          authenticating = false
          if (run !== this.run) return
          if (r?.status === 'ok') return ready(version)
          refuse('Speaker.bot refused the password. Copy it again from its WebSocket Server settings.')
          ws.close()
        })()
      }
    })
    ws.on('error', () => {})
    ws.on('close', () => {
      if (run !== this.run || ws !== this.ws) return
      if (this.helloTimer) clearTimeout(this.helloTimer)
      for (const done of this.pending.values()) done(null)
      this.pending.clear()
      // like Streamer.bot, it just drops the connection on a wrong password
      if (authenticating) refuse('Speaker.bot refused the password. Copy it again from its WebSocket Server settings.')
      if (refused) return
      if (greeted) log('speakerbot', 'disconnected')
      // nothing there: try the next port straight away, and wait only once all of them were tried
      if (!greeted && tries + 1 < ports.length) return this.open(run, tries + 1)
      this.set({ status: 'connecting', detail: `Waiting for Speaker.bot (looked on port ${ports.join(', ')}). Is it open, with its WebSocket Server started?` })
      this.timer = setTimeout(() => this.open(run), Math.min(15000, backoff(this.attempt++)))
    })
  }

  /** Reads `message` aloud with the voice alias from Settings (or `voice`). */
  async speak(message: string, voice?: string): Promise<ActionResult> {
    if (this.state.status !== 'connected') return { ok: false, message: 'Speaker.bot is not connected.' }
    let said = message.replace(/\s+/g, ' ').trim()
    if (!said) return { ok: false, message: 'Nothing to read.' }
    if (said.length > MAX_SPEAK) said = `${said.slice(0, MAX_SPEAK).replace(/\s+\S*$/, '')}…`
    const alias = (voice ?? store.settings.spVoice ?? '').trim()
    const r = await this.request('Speak', { ...(alias ? { voice: alias } : {}), message: said, badWordFilter: store.settings.spBadWords !== false })
    if (answered(r)) return { ok: true, message: 'Sent to Speaker.bot.' }
    return { ok: false, message: this.failed(r, alias ? `Speaker.bot couldn't read it. Is "${alias}" a voice alias there?` : "Speaker.bot couldn't read it.") }
  }

  async control(what: SpeakerbotControl): Promise<ActionResult> {
    const c = CONTROL[what]
    if (!c) return { ok: false, message: 'Unknown Speaker.bot command.' }
    if (this.state.status !== 'connected') return { ok: false, message: 'Speaker.bot is not connected.' }
    const r = await this.request(c.request, c.data)
    if (answered(r)) {
      log('speakerbot', `${c.request}${c.data ? ` ${Object.values(c.data).join(' ')}` : ''}`)
      return { ok: true, message: c.done }
    }
    const fallback = what === 'mode-command' ? "Speaker.bot can't switch to command mode: no TTS commands are set up in it." : `Speaker.bot couldn't do that (${c.request}).`
    return { ok: false, message: this.failed(r, fallback) }
  }

  private failed(r: any, fallback: string): string {
    if (!r) return "Speaker.bot didn't answer."
    return text(r.error) ? `${fallback.replace(/\.$/, '')}: ${text(r.error)}` : fallback
  }

  private request(type: string, data?: Record<string, unknown>): Promise<any> {
    return new Promise((resolve) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return resolve(null)
      const id = `mc-${++this.seq}`
      this.pending.set(id, resolve)
      this.ws.send(JSON.stringify({ request: type, id, ...data }))
      setTimeout(() => {
        if (this.pending.delete(id)) resolve(null)
      }, 5000)
    })
  }
}
