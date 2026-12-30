import { TWITCH_COMMANDS, TWITCH_COMMAND_NAMES } from '../../shared/twitch-commands'
import type { SbAction, SpeakerbotControl, StreamerbotState } from '../../shared/types'
import { clearHistory } from './store'

/** these never go to a platform */

export interface Command {
  name: string
  description: string

  /** returns what to tell the user */

  run(): Promise<string>
}

export const COMMANDS: Command[] = [
  {
    name: '/clearhistory',
    description: "Clears the chat here and deletes the saved chat of past streams on this PC. Your viewers' chat isn't affected.",
    run: async () => {
      await clearHistory()
      return "Chat history cleared on this PC. Your viewers' chat isn't affected."
    }
  }
]

export function findCommand(text: string): Command | undefined {
  const word = text.trim().split(/\s+/)[0]?.toLowerCase()
  return COMMANDS.find((c) => c.name === word)
}

// in this order

export type CommandGroup = 'twitch' | 'app' | 'streamerbot' | 'speakerbot'
export const COMMAND_GROUPS: CommandGroup[] = ['twitch', 'app', 'streamerbot', 'speakerbot']

export interface CommandInfo {
  name: string
  usage: string
  description: string
  group: CommandGroup

  /** only if it's not the same as `name` */

  insert?: string
}

const FIXED: CommandInfo[] = [
  ...TWITCH_COMMANDS.map((c) => ({ ...c, group: 'twitch' as const })),
  ...COMMANDS.map((c) => ({ name: c.name, usage: c.name, description: c.description, group: 'app' as const }))
]

/** `/sb Action name [text for the action]` */

export const SB_PREFIX = '/sb'

/** without the ones that are off */

export function streamerbotCommands(sb: StreamerbotState): CommandInfo[] {
  if (sb.status !== 'connected') return []
  const actions = sb.actions.filter((a) => a.enabled).map((a): CommandInfo => ({
    name: `${SB_PREFIX} ${a.name}`, usage: `${SB_PREFIX} ${a.name}`, group: 'streamerbot',
    description: a.group ? `Run this action in Streamer.bot · ${a.group}` : 'Run this action in Streamer.bot'
  }))
  const chat = sb.commands.filter((c) => c.enabled).map((c): CommandInfo => ({
    name: c.commands[0], usage: c.commands.join('  '), group: 'streamerbot', insert: c.commands[0],
    description: `Chat command${c.name && c.name !== c.commands[0] ? ` "${c.name}"` : ''}: sent to chat, and Streamer.bot runs it when it sees it there`
  }))
  return [...actions, ...chat]
}

/** `/tts text` reads it, `/tts stop` and others control it */

export const SP_PREFIX = '/tts'

export const SP_CONTROLS: { words: string; control: SpeakerbotControl; description: string }[] = [
  { words: 'stop', control: 'stop', description: 'Stops what Speaker.bot is saying right now' },
  { words: 'pause', control: 'pause', description: 'Pauses the Speaker.bot queue' },
  { words: 'resume', control: 'resume', description: 'Resumes the Speaker.bot queue' },
  { words: 'clear', control: 'clear', description: "Clears everything waiting in Speaker.bot's queue" },
  { words: 'on', control: 'enable', description: "Turns Speaker.bot's text-to-speech on" },
  { words: 'off', control: 'disable', description: "Turns Speaker.bot's text-to-speech off" },
  { words: 'events on', control: 'events-on', description: 'Speaker.bot reads events again' },
  { words: 'events off', control: 'events-off', description: 'Speaker.bot stops reading events' },
  { words: 'mode all', control: 'mode-all', description: 'Speaker.bot reads every chat message' },
  { words: 'mode command', control: 'mode-command', description: 'Speaker.bot reads only messages that use its TTS commands' }
]

export function speakerbotCommands(on: boolean): CommandInfo[] {
  if (!on) return []
  return [
    { name: SP_PREFIX, usage: `${SP_PREFIX} text`, group: 'speakerbot', description: 'Reads the text aloud in Speaker.bot, with the voice from Settings' },
    ...SP_CONTROLS.map((c): CommandInfo => ({ name: `${SP_PREFIX} ${c.words}`, usage: `${SP_PREFIX} ${c.words}`, group: 'speakerbot', description: c.description }))
  ]
}

export const isSpCommand = (text: string): boolean => text.trim().split(/\s+/)[0]?.toLowerCase() === SP_PREFIX

export function parseSp(text: string): { control: SpeakerbotControl } | { say: string } {
  const rest = text.trim().slice(SP_PREFIX.length).trim()
  const words = rest.toLowerCase().split(/\s+/).join(' ')
  const c = SP_CONTROLS.find((x) => x.words === words)
  return c ? { control: c.control } : { say: rest }
}

export const allCommands = (sb: StreamerbotState, sp = false): CommandInfo[] => [...FIXED, ...streamerbotCommands(sb), ...speakerbotCommands(sp)]

export function matchCommands(text: string, sb: StreamerbotState, sp = false): CommandInfo[] {
  const t = text.trimStart().toLowerCase()
  const sbList = streamerbotCommands(sb)
  const spList = speakerbotCommands(sp)

  // "/tts " and the start of a word

  if (t.startsWith(`${SP_PREFIX} `)) {
    return spList.filter((c) => c.name !== SP_PREFIX && c.name.startsWith(t) && c.name !== t.trimEnd()).slice(0, 8)
  }

  // "/sb " and a part of the name

  if (t.startsWith(`${SB_PREFIX} `)) {
    return sbList.filter((c) => c.name.startsWith(SB_PREFIX) && c.name.toLowerCase().startsWith(t) && c.name.toLowerCase() !== t.trimEnd()).slice(0, 8)
  }

  // there's a space, so they already picked one

  if (/\s/.test(t)) return []
  if (t.startsWith('!')) return sbList.filter((c) => !c.name.startsWith('/') && c.usage.toLowerCase().split(/\s+/).some((w) => w.startsWith(t))).slice(0, 8)
  if (!t.startsWith('/')) return []
  return [...FIXED, ...sbList, ...spList].filter((c) => c.name.toLowerCase().startsWith(t)).slice(0, 8)
}

export const isTwitchCommand = (text: string): boolean => TWITCH_COMMAND_NAMES.has(text.trim().split(/\s+/)[0]?.toLowerCase() ?? '')

export const isSbCommand = (text: string): boolean => text.trim().split(/\s+/)[0]?.toLowerCase() === SB_PREFIX

/** The longest name wins, so "Scene" and "Scene Two" both work. */

export function findSbAction(text: string, actions: SbAction[]): { action: SbAction; input: string } | null {
  const rest = text.trim().slice(SB_PREFIX.length).trim()
  const lower = rest.toLowerCase()
  let best: SbAction | null = null
  for (const a of actions) {
    const name = a.name.toLowerCase()
    if ((lower === name || lower.startsWith(`${name} `)) && (!best || a.name.length > best.name.length)) best = a
  }
  return best ? { action: best, input: rest.slice(best.name.length).trim() } : null
}
