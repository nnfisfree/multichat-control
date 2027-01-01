export type Platform = 'twitch' | 'youtube' | 'kick' | 'tiktok'
export const PLATFORMS: Platform[] = ['twitch', 'youtube', 'kick', 'tiktok']
export const PLATFORM_LABEL: Record<Platform, string> = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' }

/** read only for now, no sending and no moderation */

export const READ_ONLY: Platform[] = ['tiktok']
export const EULER_KEY_URL = 'https://www.eulerstream.com/dashboard'

export type MessagePart =
  | { type: 'text'; text: string }

  /** `giant` is Twitch's "Gigantify an Emote" */

  | { type: 'emote'; name: string; url: string; overlay?: boolean; giant?: boolean }
  | { type: 'link'; url: string; text: string }
  | { type: 'gif'; url: string; alt: string }

export interface Badge { id: string; title: string; url?: string }

/** the name's colours and the badge */

export interface SevenTvLook {
  paint?: {
    name: string

    /** behind the text of the name */

    image?: string

    /** one per layer */

    size?: string

    /** drop-shadow filters */

    shadow?: string
  }
  badge?: Badge
}

export interface LinkPreview {
  url: string
  platform: Platform
  kind: 'video' | 'short' | 'clip'
  title: string
  channel?: string
  thumbnail?: string
  seconds?: number
  views?: number
  clippedBy?: string
}

interface Author {
  id: string
  name: string
  login?: string
  color?: string
  badges: Badge[]
  isBroadcaster?: boolean
  isMod?: boolean
  isVip?: boolean
  isMember?: boolean
}

export interface UserEntry { id: string; name: string; login?: string; color?: string }

export interface PinnedMessage { id: string; text: string; sender: string; endsAt?: number }

export interface SharedChannel { id: string; name: string; avatar?: string }

export interface SharedChat {
  id: string

  /** ours first */

  channels: SharedChannel[]

  /** only when we saw it start */

  startedAt?: number
}

export interface RaidInfo {
  login: string
  name: string
  avatar?: string

  /** their last game if they're offline */

  game?: string
  title?: string
  viewers?: number
  live: boolean
  startedAt: number
  endsAt: number
}

export type CommandOutcome = ActionResult & { openUser?: UserEntry }

/** undefined means we don't know, null means no */

export interface UserProfile {
  avatar?: string
  createdAt?: number
  followedAt?: number | null
  sub?: { tier?: string; months?: number; gift?: boolean } | null
  member?: boolean
  roles?: string[]
  banned?: { until?: number } | null
  url?: string
  about?: string

  /** all time, null if Twitch didn't answer */

  bits?: number | null

  /** all time, null if there are none yet */

  gifted?: GiftedSubs | null
}

/** `atLeast` is what their badge proves, `unshared` means Twitch hid the total */

export interface GiftedSubs { count: number; at?: number; atLeast?: boolean; unshared?: boolean }

export interface UserCard extends UserProfile {
  platform: Platform
  id: string
  name: string
  login?: string
  color?: string
  badges: { now: Badge[]; before: Badge[] }

  /** newest first */

  messages: ChatMessage[]
  total: number
  firstSeen?: number
  streams: number
  ofStreams: number
  deleted: number
  timeouts: number
  bans: number
}
export interface UserGroups { broadcaster: UserEntry[]; moderators: UserEntry[]; vips: UserEntry[]; members: UserEntry[]; users: UserEntry[] }

export interface UsersInfo {
  live: boolean
  viewers?: number

  /** Twitch only */

  groups?: UserGroups
  needsRelogin?: boolean
}

export interface PlatformUsers extends UsersInfo {
  platform: Platform

  /** 'chat' is everyone who talked this stream */

  source: 'chatters' | 'chat'
  groups: UserGroups
  updatedAt: number
}

export interface ChatMessage {
  id: string
  platform: Platform
  ts: number
  author: Author
  parts: MessagePart[]
  kind: 'chat' | 'action' | 'announcement' | 'paid' | 'system' | 'event' | 'cheer' | 'highlight'

  /** set when this is an event, not a message */

  event?: StreamEvent
  effect?: 'giant' | 'message-effect'

  /** only comes with the Bits event, see twitch/connector.ts */

  effectId?: string
  reply?: { author: string; text: string }
  deleted?: boolean
  firstTime?: boolean

  /** like the amount of a Super Chat */

  label?: string

  /** not set on our own messages */

  shared?: SharedChannel

  /** from an older stream */

  history?: boolean

  /** the line between streams */

  divider?: string

  /** only mods see it until it's allowed */

  held?: HeldInfo
  flag?: MessageFlag
}

export interface HeldInfo {

  /** like "AutoMod: Profanity (level 3)" */

  reason: string
  status: 'pending' | 'allowed' | 'denied' | 'expired'
  by?: string
}

export interface MessageFlag {

  /** 'suspicious' is Twitch's, 'spam' is our own check */

  kind: 'suspicious' | 'spam'
  label: string

  /** like "Likely ban evader" */

  notes: string[]
}

export interface HistorySession { id: string; start: number; end: number; count: number }

export type EventType =
  | 'follow' | 'sub' | 'gift' | 'cheer' | 'bits' | 'redemption' | 'powerup' | 'raid' | 'hypetrain'
  | 'poll' | 'prediction' | 'goal' | 'ad' | 'shoutout' | 'moderation' | 'stream' | 'paid' | 'donation' | 'announcement' | 'other'

export const EVENT_TYPE_LABEL: Record<EventType, string> = {
  follow: 'Follows', sub: 'Subs', gift: 'Gifts', cheer: 'Cheers', bits: 'Bits', redemption: 'Redemptions',
  powerup: 'Power-ups', raid: 'Raids', hypetrain: 'Hype Train', poll: 'Polls', prediction: 'Predictions',
  goal: 'Goals', ad: 'Ads', shoutout: 'Shoutouts', moderation: 'Moderation', stream: 'Stream', paid: 'Paid', donation: 'Donations',
  announcement: 'Announcements', other: 'Other'
}

interface EventAction { actionId: string; label: string; args: Record<string, string>; tone?: 'good' | 'bad' }

export interface ShopItem {
  name: string

  /** like "Black · L" */

  variant?: string

  /** "#rrggbb" */

  swatch?: string

  /** the bought colour if there's a picture of it */

  image?: string
  qty?: number
}

export interface StreamEvent {
  id: string
  platform: Platform
  ts: number
  type: EventType

  /** on its own, so the UI can make it bold */

  actor?: string
  text: string

  /** bold, like the reward's name */

  subject?: string
  amount?: string

  /** older events only have it in `amount` */

  bits?: number
  message?: string
  details: Record<string, string>
  actions?: EventAction[]

  /** already in chat as a message */

  noChat?: boolean
  big?: boolean

  /** never becomes a card in chat */

  history?: boolean
  source?: AlertSource
  preview?: LinkPreview
  products?: ShopItem[]

  /** like the TikTok gift */

  image?: string

  /** never saved, gone after a restart */

  test?: boolean

  /** the event this one replaces, so it isn't new */

  replaces?: string

  /** with this one */

  months?: number

  /** only if the viewer shares it */

  streak?: number

  /** who got it */

  giftTo?: string

  /** only YouTube tells us */

  partOf?: string

  /** shown when the bomb is opened */

  gifts?: StreamEvent[]
}

export type AlertSource = 'streamelements' | 'streamlabs' | 'buymeacoffee' | 'fourthwall'

/** BMC and Fourthwall run next to these */

export type PickedAlertSource = 'streamelements' | 'streamlabs'
export const ALERT_SOURCES: PickedAlertSource[] = ['streamelements', 'streamlabs']
export const ALERT_SOURCE_LABEL: Record<AlertSource, string> = { streamelements: 'StreamElements', streamlabs: 'Streamlabs', buymeacoffee: 'Buy Me a Coffee', fourthwall: 'Fourthwall' }
export const BMC_TOKEN_URL = 'https://developers.buymeacoffee.com/dashboard'

export interface IntegrationState {
  source: AlertSource
  status: 'off' | 'needs-setup' | 'needs-login' | 'authorizing' | 'connecting' | 'connected' | 'reconnecting' | 'error'
  account?: string
  detail?: string
}


export interface HypeTrain {
  platform: Platform
  level: number
  progress: number
  goal: number
  total: number
  expiresAt: number

  /** Twitch sends Piñatas as a Hype Train */

  type: 'regular' | 'golden_kappa' | 'treasure' | 'mythic' | 'pinata'
  top: { name: string; kind: string; total: number }[]
  rewards?: PinataRewards
}

/** A win gives the channel's emote or FeelingGoated, running out of time gives GloatGoat. */

export interface PinataReward { name: string; url: string; custom?: boolean }
export interface PinataRewards { win?: PinataReward; lose?: PinataReward }

/** swung, whacked, SLAMMED, SMASHED in chat */

export type PinataHitLevel = 'swing' | 'whack' | 'slam' | 'smash'
export interface PinataHit { id: string; name: string; level: PinataHitLevel }

export interface Pinata {
  platform: Platform
  id: string

  /** 0 is fine, 1 cracked, 2 almost broken */

  stage: 0 | 1 | 2

  /** can move, every hit adds time */

  expiresAt: number
  outcome: 'live' | 'broken' | 'expired'

  /** newest last, up to 20 */

  hits: PinataHit[]
  contributors: number

  /** the final hit */

  breaker?: string
  rewards?: PinataRewards
  followUpTrain?: boolean
}

type ConnectionStatus =
  | 'needs-setup' | 'needs-login' | 'authorizing' | 'connecting' | 'connected'
  | 'reconnecting' | 'waiting' | 'error' | 'disabled'

export interface ConnectionState {
  platform: Platform
  status: ConnectionStatus
  account?: string

  /** Twitch only, for links */

  channel?: string

  /** without the @ */

  mentions?: string[]
  detail?: string

  /** while the Twitch login waits */

  device?: { code: string; url: string }

  /** says which feature needs a new login */

  relogin?: string
}

export interface Emote {
  id: string
  name: string
  url: string
  provider: 'twitch' | '7tv' | 'bttv' | 'ffz' | 'kick' | 'tiktok' | 'emoji'
  platform: Platform
  group: string
  groupIcon?: string
  animated?: boolean

  /** sits on the emote before it, like 7TV's RainTime */

  zeroWidth?: boolean
}

interface ActionField {
  key: string
  label: string
  type: 'text' | 'number' | 'select' | 'lines'
  options?: { value: string; label: string }[]
  placeholder?: string
  required?: boolean
  default?: string
}

export interface ActionDef {
  id: string
  platform: Platform
  group: string
  label: string
  fields?: ActionField[]
  active?: boolean
  confirm?: string
  note?: string
  disabled?: boolean
}

export interface SendResult { platform: Platform; ok: boolean; error?: string }
export interface ActionResult { ok: boolean; message?: string }

/** missing means we don't know */

export interface ChannelStats {
  followers?: number
  subscribers?: number

  /** Kick only */

  gifted?: number

  /** YouTube rounds its numbers */

  rounded?: boolean
}

export type ModerationRequest =
  | { kind: 'delete'; messageId: string }
  | { kind: 'timeout'; userId: string; userName: string; seconds: number }
  | { kind: 'ban'; userId: string; userName: string }
  | { kind: 'shoutout'; userId: string; userName: string }

export type ChatEventGroup = 'subs' | 'gifts' | 'cheers' | 'raids' | 'redemptions' | 'powerups' | 'follows' | 'paid' | 'donations' | 'hype'

export type CloseAction = 'exit' | 'ask' | 'tray'

export interface EmoteProviders { bttv: boolean; seventv: boolean; ffz: boolean }

interface UpdateInfo {
  version: string
  notes: string
  page: string

  /** false means link to the download page */

  canInstall: boolean
  size?: number
}

export interface UpdateState {

  /** 'store' means the Store does the updates */

  status: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error' | 'store'
  current: string
  info?: UpdateInfo
  progress?: number
  error?: string
  checkedAt?: number
}

export type NameColorMode = 'default' | 'platform' | 'random' | 'custom'
export type NameRole = 'broadcaster' | 'mod' | 'vip' | 'member'
export interface EventShow { chat: boolean; feed: boolean }

/** missing means the default */

export interface PlatformPrefs {
  nameColor?: NameColorMode
  customColor?: string

  /** beats nameColor */

  roleColors?: Partial<Record<NameRole, string>>

  /** only what the user changed */

  events?: Partial<Record<EventType, Partial<EventShow>>>

  /** off shows only the name */

  showGifs?: boolean

  /** messages from the other channels */

  showShared?: boolean
}

export interface EventFilter { platforms: Record<Platform, boolean>; hiddenTypes: EventType[]; oldestFirst?: boolean }

/** removed skins and what their users get now */

export const REMOVED_SKINS: Record<string, string> = {
  'frosty-christmas': 'multichat-light', 'frosty-christmas-night': 'multichat-dark', pos: 'multichat-dark', 'solarized-dark': 'multichat-dark'
}

export interface Settings {

  /** without a login, TikTok is read by name */

  tiktokUsername: string
  sendTargets: Record<Platform, boolean>
  confirmActions: boolean
  showClock: boolean
  showStats: boolean

  /** the last What's New they closed */

  seenVersion: string
  fontScale: number
  showTimestamps: boolean
  setupDismissed: boolean

  /** 0 to 1, Rust never lets it vanish */

  windowOpacity: number
  alwaysOnTop: boolean
  windowWobble: boolean
  connectionLine: boolean
  edgeLight: boolean
  skinEffects: boolean

  /** 0 to 100 */

  wobbleIntensity: number

  /** 0 is square, 100 is fully round */

  cornerRounding: number
  uiFont: string
  chatFont: string
  showPronouns: boolean
  linkPreviews: boolean
  spamWarnings: boolean
  emoteProviders: EmoteProviders
  chatEvents: Record<ChatEventGroup, boolean>
  eventPopups: boolean
  eventPopupSeconds: number
  animations: Record<AnimationKind, AnimationPref>
  closeAction: CloseAction
  eventFilter: EventFilter
  autoUpdate: boolean
  updatePrereleases: boolean
  alertService: PickedAlertSource | 'none'

  /** the last five streams */

  keepChatHistory: boolean

  /** the name is from when there was only OBS */

  obsEnabled: boolean
  streamApp: StreamApp
  slPort: number
  meldPort: number
  obsTipSeen: boolean

  /** it worked once, so no tip */

  obsSetUp: boolean
  obsPort: number
  sbEnabled: boolean
  sbPort: number

  /** one file per stream */

  sbKeepLogs: boolean
  spEnabled: boolean
  spPort: number

  /** empty means Speaker.bot's own default */

  spVoice: string
  spBadWords: boolean

  /** no old streams, held messages or ! commands */

  spReadChat: boolean

  /** with the supporter's message */

  spReadEvents: boolean

  /** see ui/styles/skins.ts */

  theme: string
  youtubeNoticeSeen: boolean
  platformPrefs: Partial<Record<Platform, PlatformPrefs>>

  /** "platform:userId" to name */

  ignoredUsers: Record<string, string>

  /** "platform:userId" to name */

  highlightedUsers: Record<string, string>

  /** for YouTube's 30 days */

  youtubeMarksAt: number
  savedMessages: SavedMessage[]
}

export interface SavedMessage { id: string; name: string; text: string }

/** so a file edited by hand can't break the list */

export const savedMessages = (v: unknown): SavedMessage[] =>
  Array.isArray(v) ? v.filter((m): m is SavedMessage => !!m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.text === 'string' && m.text.trim() !== '') : []

export type AnimationKind = 'follow' | 'bits' | 'gifts' | 'tips'
export interface AnimationPref {
  on: boolean
  seconds: number

  /** In the tip's own currency. Follows don't use it. */

  min: number

  /** tips only, a missing one counts as on */

  sources?: Partial<Record<TipAnimationSource, boolean>>
}
export type TipAnimationSource = 'streamelements' | 'streamlabs' | 'buymeacoffee' | 'fourthwall'
export const TIP_ANIMATION_SOURCES: TipAnimationSource[] = ['streamelements', 'streamlabs', 'buymeacoffee', 'fourthwall']
export const tipSourceOn = (p: AnimationPref, src: TipAnimationSource): boolean => p.on && p.sources?.[src] !== false
export const ANIMATION_KINDS: AnimationKind[] = ['follow', 'bits', 'gifts', 'tips']
export const DEFAULT_ANIMATIONS: Record<AnimationKind, AnimationPref> = {
  follow: { on: true, seconds: 6, min: 1 },
  bits: { on: true, seconds: 9, min: 40 },
  gifts: { on: true, seconds: 9, min: 3 },
  tips: { on: true, seconds: 9, min: 1 }
}

/** older files get the defaults for what's missing */

export const animationPref = (s: Partial<Pick<Settings, 'animations'>>, kind: AnimationKind): AnimationPref =>
  ({ ...DEFAULT_ANIMATIONS[kind], ...s.animations?.[kind] })

export const DEFAULT_SETTINGS: Settings = {
  tiktokUsername: '',
  sendTargets: { twitch: true, youtube: true, kick: true, tiktok: false },
  confirmActions: true,
  showClock: true,
  showStats: true,
  seenVersion: '',
  fontScale: 1,
  showTimestamps: false,
  setupDismissed: false,

  // engine/store.ts keeps the old look when upgrading

  windowOpacity: 0.95,
  alwaysOnTop: false,
  windowWobble: false,
  connectionLine: true,
  edgeLight: false,
  skinEffects: true,
  wobbleIntensity: 50,
  cornerRounding: 90,
  uiFont: 'Segoe UI',
  chatFont: 'Segoe UI',
  showPronouns: true,
  linkPreviews: true,
  spamWarnings: true,
  emoteProviders: { bttv: true, seventv: true, ffz: true },
  closeAction: 'ask',
  eventPopups: true,
  eventPopupSeconds: 6,
  animations: DEFAULT_ANIMATIONS,
  eventFilter: { platforms: { twitch: true, youtube: true, kick: true, tiktok: true }, hiddenTypes: [] },
  autoUpdate: true,
  updatePrereleases: false,
  alertService: 'none',
  keepChatHistory: true,

  // stays quiet until OBS is open

  obsEnabled: true,
  obsTipSeen: false,
  obsSetUp: false,
  obsPort: 4455,
  streamApp: 'obs',
  slPort: 59650,
  meldPort: 13376,
  sbEnabled: false,
  sbPort: 8080,
  sbKeepLogs: true,
  spEnabled: false,
  spPort: 7580,
  spVoice: '',
  spBadWords: true,
  spReadChat: false,
  spReadEvents: false,

  // engine/store.ts keeps the old skin when upgrading

  theme: 'multichat-dark',
  youtubeNoticeSeen: false,
  platformPrefs: {},
  ignoredUsers: {},
  highlightedUsers: {},
  youtubeMarksAt: 0,
  savedMessages: [],
  chatEvents: { subs: true, gifts: true, cheers: true, raids: true, redemptions: true, powerups: true, follows: true, paid: true, donations: true, hype: true }
}

/** The UI can write a secret, but only learns if there is one. */

export interface SecretState { obsPassword: boolean; sbPassword: boolean; slToken: boolean; tiktokKey: boolean }

export type StreamApp = 'obs' | 'streamlabs' | 'meld'
export const STREAM_APPS: Record<StreamApp, string> = { obs: 'OBS Studio', streamlabs: 'Streamlabs Desktop', meld: 'Meld Studio' }

/** MB, ms and kb/s. OBS has everything, Streamlabs only some, Meld only live or recording. */

export interface ObsStats {
  app: StreamApp

  /** like "33.0.3" */

  version?: string
  cpu: number
  memoryMb: number
  diskMb: number
  fps: number
  renderMs: number

  /** so the uptime can go on between updates */

  at: number
  encoder?: string
  output?: {
    width: number
    height: number
    fps: number

    /** before scaling */

    canvas?: { width: number; height: number }

    /** when the encoder scales it again */

    stream?: { width: number; height: number }
  }
  renderMissed: number
  renderTotal: number
  encodeSkipped: number
  encodeTotal: number

  /** durationKnown is false if the stream was already running */

  stream: { active: boolean; reconnecting: boolean; durationMs: number; durationKnown?: boolean; dropped: number; total: number; droppedPct?: number; bytes: number; kbps?: number }
  record: { active: boolean; paused: boolean; durationMs: number; bytes: number; kbps?: number }
}

export interface ObsState {
  status: 'off' | 'connecting' | 'connected' | 'error'
  detail?: string
  stats?: ObsStats
}

export interface SbAction { id: string; name: string; group: string; enabled: boolean }

/** Streamer.bot runs these itself. */

export interface SbCommand { id: string; name: string; group: string; enabled: boolean; commands: string[] }

export interface StreamerbotState {
  status: 'off' | 'connecting' | 'connected' | 'error'
  detail?: string
  version?: string
  actions: SbAction[]
  commands: SbCommand[]

  /** this Streamer.bot can't tell us what's running */

  noRuns?: boolean
}

export interface SbVariable { name: string; value: string }
export interface SbRun {
  id: string
  actionId: string
  name: string
  queue: string

  /** `lost` means we never heard the end */

  status: 'waiting' | 'running' | 'done' | 'lost'
  queuedAt?: number
  startedAt?: number
  endedAt?: number
  durationMs?: number

  /** not every error is reported, so missing proves nothing */

  problem?: boolean
  user?: string
  trigger?: string
  input?: string
  variables: SbVariable[]
  steps: string[]
}

export interface SpeakerbotState {
  status: 'off' | 'connecting' | 'connected' | 'error'
  detail?: string
  version?: string
}

/** see speaker.bot/api/websocket/requests */

export type SpeakerbotControl = 'stop' | 'pause' | 'resume' | 'clear' | 'enable' | 'disable' | 'events-on' | 'events-off' | 'mode-all' | 'mode-command'

export interface Bootstrap {
  settings: Settings
  secrets: SecretState
  statuses: ConnectionState[]
  messages: ChatMessage[]
  events: StreamEvent[]
  pronouns: Record<string, string>

  /** "platform:userId" to look */

  cosmetics: Record<string, SevenTvLook>
  hype: HypeTrain | null
  pinata: Pinata | null
  integrations: IntegrationState[]
  pinned: PinnedMessage | null
  raid: RaidInfo | null
  sharedChat: SharedChat | null
  update: UpdateState
  panels: PanelStates
  obs: ObsState
  streamerbot: StreamerbotState
  sbRuns: SbRun[]
  speakerbot: SpeakerbotState
  demo: boolean
  builtInYoutube: boolean
  dataDir: string
  version: string

  /** the Store does the updates */

  store: boolean
}

export interface HubBatch {
  messages: ChatMessage[]
  events: StreamEvent[]

  /** swap out the event in `replaces` */

  replacedEvents?: StreamEvent[]

  /** same id, new content */

  updatedEvents?: StreamEvent[]

  /** these went into a gift bomb, so drop their rows */

  foldedEvents?: string[]
  deleted: string[]

  /** same id, new content */

  updated?: ChatMessage[]

  /** one user after a ban, or everyone after a clear */

  purged: { platform: Platform; userId?: string }[]

  /** logged out, so drop everything */

  forgotten?: Platform[]
  statuses: ConnectionState[]

  /** by Twitch login */

  pronouns: Record<string, string>

  /** "platform:userId" to look */

  cosmetics?: Record<string, SevenTvLook>

  /** null ends it, undefined changes nothing */

  hype?: HypeTrain | null

  /** null ends it, undefined changes nothing */

  pinata?: Pinata | null
  actionsChanged?: Platform[]
  integrations?: IntegrationState[]

  /** null unpins, undefined changes nothing */

  pinned?: PinnedMessage | null

  /** null means sent or cancelled, undefined changes nothing */

  raid?: RaidInfo | null

  /** null means it ended, undefined changes nothing */

  sharedChat?: SharedChat | null

  /** when it happened */

  selfRedeem?: number
}

/** so Twitch's rewards panel matches the app */

export interface PanelColors { window: string; base: string; alt: string; text: string; muted: string; accent: string; accentHover: string; onAccent: string; line: string; round: number }
export type PanelSite = 'twitch' | 'kick'

/** signedIn is null until we know. The balances are the page's own text, like "3.1K". */

export interface PanelState { signedIn: boolean | null; points: string | null; bits: string | null }
export type PanelStates = Record<PanelSite, PanelState>
export const NO_PANELS: PanelStates = { twitch: { signedIn: null, points: null, bits: null }, kick: { signedIn: null, points: null, bits: null } }
export interface PanelBounds { x: number; y: number; width: number; height: number; colors?: PanelColors }

/** Everything the UI can call, as window.nnf. The engine does the work. */

export interface NnfApi {
  bootstrap(): Promise<Bootstrap>
  onBatch(cb: (batch: HubBatch) => void): () => void
  onSettings(cb: (settings: Settings) => void): () => void
  onUpdate(cb: (state: UpdateState) => void): () => void
  onPanels(cb: (panels: PanelStates) => void): () => void
  onObs(cb: (state: ObsState) => void): () => void
  obs: { setPassword(password: string): Promise<SecretState>; setStreamlabsToken(token: string): Promise<SecretState>; reconnect(): Promise<void> }
  onStreamerbot(cb: (state: StreamerbotState) => void): () => void

  /** newest first */

  onSbRuns(cb: (runs: SbRun[]) => void): () => void
  streamerbot: {
    setPassword(password: string): Promise<SecretState>
    reconnect(): Promise<void>

    /** `input` arrives as rawInput, input0, input1 */

    run(actionId: string, input?: string): Promise<ActionResult>
    clearRuns(): Promise<void>
    openLogs(): Promise<void>
  }
  onSpeakerbot(cb: (state: SpeakerbotState) => void): () => void
  speakerbot: {
    reconnect(): Promise<void>

    /** `voice` beats the one from Settings */

    speak(text: string, voice?: string): Promise<ActionResult>
    control(what: SpeakerbotControl): Promise<ActionResult>
  }
  updates: { check(): Promise<UpdateState>; download(): Promise<void>; install(): Promise<void>; openPage(): Promise<void> }
  send(targets: Platform[], text: string, replyTo?: { platform: Platform; messageId: string }): Promise<SendResult[]>
  moderate(platform: Platform, req: ModerationRequest): Promise<ActionResult>
  automod(messageId: string, allow: boolean): Promise<ActionResult>
  emotes(platform: Platform): Promise<Emote[]>
  actions(platform: Platform): Promise<ActionDef[]>
  runAction(platform: Platform, actionId: string, args: Record<string, string>): Promise<ActionResult>
  login(platform: Platform): Promise<void>
  logout(platform: Platform): Promise<void>
  reconnect(platform: Platform): Promise<void>
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  removeEvents(ids: string[]): Promise<void>
  users(platform: Platform): Promise<PlatformUsers>

  /** null when not connected */

  stats(platform: Platform): Promise<ChannelStats | null>
  userCard(platform: Platform, user: UserEntry): Promise<UserCard>

  /** null when there's no card */

  linkPreview(url: string): Promise<LinkPreview | null>

  /** like /raid or /pin */

  twitchCommand(text: string): Promise<CommandOutcome>
  history: {
    sessions(): Promise<HistorySession[]>
    load(id: string): Promise<ChatMessage[]>
    clear(): Promise<void>
  }
  alerts: {
    login(source: AlertSource): Promise<void>
    logout(source: AlertSource): Promise<void>
    reconnect(source: AlertSource): Promise<void>

    /** tries the token first */

    connect(source: 'buymeacoffee', token: string): Promise<void>
  }
  tiktok: {

    /** checks them first */

    connect(username: string, key?: string): Promise<SecretState>

    /** forgets the name and the key */

    disconnect(): Promise<SecretState>
  }
  openExternal(url: string): Promise<void>

  /** no names and no chat */

  diagnostics(): Promise<string>

  /** default settings and no logins, then the page starts over */

  reset(): Promise<void>
  showPanel(site: PanelSite, bounds: PanelBounds): Promise<ActionResult>
  hidePanel(): Promise<void>
  findReward(site: PanelSite, text: string): Promise<void>
  reloadPanel(site: PanelSite): Promise<void>
  window(action: 'minimize' | 'maximize' | 'close'): void
}

declare global {
  interface Window { nnf: NnfApi }
}

/** Windows only has three: 0 square, 1 small (4px), 2 round (8px). The CSS uses the same. */

export function windowCorner(rounding: number): { level: 0 | 1 | 2; px: number } {
  if (!(rounding > 0)) return { level: 0, px: 0 }
  return rounding < 50 ? { level: 1, px: 4 } : { level: 2, px: 8 }
}
