import type { ConnectionState, IntegrationState, Settings } from '../shared/types'

/**
 * "Copy diagnostics": a report to paste in a bug report. People post it in public, so no names, no
 * chat, no list contents, and nothing typed by the user.
 */

export interface DiagnosticsInput {
  version: string
  store: boolean
  demo: boolean
  windows: string
  webview2: string
  upMinutes: number
  settings: Settings
  defaults: Settings
  statuses: ConnectionState[]
  integrations: IntegrationState[]
  /** Streaming app, Streamer.bot, Speaker.bot. */
  apps: { name: string; status: string; detail?: string; version?: string }[]
  log: string
}

const MAX_LINES = 60
const MAX_LINE = 180
// the website's bug form takes 4,000 characters, and people need room to say what happened
const MAX_REPORT = 3400
/** Normal lines that never explain a problem, and lines about what happened on stream. */
const NOISE = /ended by YouTube \(ok\)|^\[disk\]|^\[app\] close |^\[app\] closing$|switched connections without a gap|^\[twitch\] (?:hype train|message effect|bits\.use|custom Power-up|learned)|^\[pinata\]/

/** Text settings that come from a fixed list. Any other text could be something personal. */
const SAFE_TEXT = new Set<keyof Settings>(['theme', 'streamApp', 'closeAction', 'alertService'])
const SKIP = new Set<keyof Settings>(['youtubeMarksAt', 'obsTipSeen', 'obsSetUp', 'setupDismissed', 'youtubeNoticeSeen'])

/** Takes out the user's own names and anything that points at a person. */
export function cleaner(names: (string | undefined)[]): (text: string) => string {
  const own = [...new Set(names.map((n) => (n ?? '').replace(/^@/, '').trim()).filter((n) => n.length > 1))].sort((a, b) => b.length - a.length)
  const escaped = own.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const mine = own.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${escaped.join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null
  return (text) => {
    let t = text
      .replace(/([a-z]:[\\/]+users[\\/]+)[^\\/"'<>|\r\n]+/gi, '$1[user]')
      .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, '[email]')
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b(?=:|\b)/g, (ip) => (ip.startsWith('127.') ? ip : '[ip]'))
      // Twitch hands over the whole event here, viewer included
      .replace(/(custom Power-up without a name).*/, '$1')
      .replace(/(ran action ).*/, '$1[name]')
      .replace(/\b\d{8,}\b/g, '[id]')
    if (mine) t = t.replace(mine, '[me]')
    return t.replace(/@(?!username\b)[\p{L}\p{N}_.-]+/gu, '@[name]')
  }
}

/** The last useful log lines that fit in `room` characters, with repeats counted instead of listed. */
export function logTail(log: string, clean: (text: string) => string, room: number): string[] {
  const out: { stamp: string; text: string; times: number }[] = []
  for (const raw of log.split(/\r?\n/)) {
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ) (.+)$/.exec(raw)
    if (!m || NOISE.test(m[2])) continue
    const text = clean(m[2].replace(/^(\[youtube\] quota.*?~\d+ units) · .*?(\d+ failed)?(?: \| today.*)?$/, (_, start, failed) => start + (failed ? `, ${failed}` : '')))
    const last = out[out.length - 1]
    if (last?.text === text) {
      last.times++
      last.stamp = m[1]
    } else out.push({ stamp: m[1], text, times: 1 })
  }
  const lines: string[] = []
  let size = 0
  for (const l of out.slice(-MAX_LINES).reverse()) {
    const text = l.text.length > MAX_LINE ? `${l.text.slice(0, MAX_LINE)}…` : l.text
    const line = `${l.stamp.slice(5, 19).replace('T', ' ')} ${text}${l.times > 1 ? ` (×${l.times})` : ''}`
    size += line.length + 1
    if (size > room) break
    lines.unshift(line)
  }
  return lines
}

export function report(d: DiagnosticsInput): string {
  const clean = cleaner([
    ...d.statuses.flatMap((s) => [s.account, s.channel, ...(s.mentions ?? [])]),
    // some services use their own name until they know the account
    ...d.integrations.map((i) => i.account).filter((a) => !/^(streamelements|streamlabs|buy me a coffee)$/i.test(a ?? '')),
    d.settings.tiktokUsername
  ])
  const line = (name: string, status: string, detail?: string, version?: string): string =>
    `${name}: ${status}${version ? ` (${version})` : ''}${detail ? ` - ${clean(detail)}` : ''}`

  const changed: string[] = []
  for (const key of Object.keys(d.defaults) as (keyof Settings)[]) {
    const value = d.settings[key]
    if (SKIP.has(key) || value === undefined || value === d.defaults[key]) continue
    if (typeof value === 'boolean' || typeof value === 'number' || SAFE_TEXT.has(key)) changed.push(`${key}=${String(value)}`)
  }
  const head = [
    '```',
    `MultichatControl ${d.version} (${d.demo ? 'demo' : d.store ? 'Microsoft Store' : 'portable'})`,
    `${d.windows}, WebView2 ${d.webview2}`,
    `Running for ${d.upMinutes < 120 ? `${d.upMinutes} min` : `${Math.floor(d.upMinutes / 60)} h`}`,
    '',
    'Connections',
    ...d.statuses.map((s) => line(s.platform, s.status, s.detail)),
    ...d.integrations.filter((i) => i.status !== 'off').map((i) => line(i.source, i.status, i.detail)),
    ...d.apps.filter((a) => a.status !== 'off').map((a) => line(a.name, a.status, a.detail, a.version)),
    '',
    `Changed settings: ${changed.join(', ') || 'none'}`,
    '',
    'Log (UTC)'
  ].join('\n')
  const log = logTail(d.log, clean, MAX_REPORT - head.length - 10)
  return [head, ...(log.length ? log : ['empty']), '```'].join('\n').replace(/`{3,}(?=.)/g, "'''")
}
