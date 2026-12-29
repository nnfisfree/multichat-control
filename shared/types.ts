export type Platform = 'twitch' | 'youtube' | 'kick' | 'tiktok'
export const PLATFORMS: Platform[] = ['twitch', 'youtube', 'kick', 'tiktok']
export const PLATFORM_LABEL: Record<Platform, string> = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' }
/** Platforms we can only read for now: no sending, no moderation. */
export const READ_ONLY: Platform[] = ['tiktok']
/** Where TikTok users make the free Euler Stream key the TikTok connection needs. */
export const EULER_KEY_URL = 'https://www.eulerstream.com/dashboard'

export type MessagePart =
  | { type: 'text'; text: string }
  /** `giant`: made huge by Twitch's "Gigantify an Emote" Power-up. */
  | { type: 'emote'; name: string; url: string; overlay?: boolean; giant?: boolean }
  | { type: 'link'; url: string; text: string }
  | { type: 'gif'; url: string; alt: string }

export interface Badge { id: string; title: string; url?: string }

/** A chatter's 7TV cosmetics: the name paint (CSS ready to use) and the 7TV badge. */
export interface SevenTvLook {
  paint?: {
    name: string
    /** background-image layers, clipped to the name's text. */
    image?: string
    /** background-size per layer. */
    size?: string
    /** filter: drop-shadow(...) chain. */
    shadow?: string
  }
  badge?: Badge
}

/** Card under a YouTube video link or a Twitch/Kick/YouTube clip link. */
export interface LinkPreview {
  url: string
  platform: Platform
  kind: 'video' | 'short' | 'clip'
  title: string
  channel?: string
  thumbnail?: string
  /** Seconds, if the platform tells us. */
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
  /** A YouTube channel member. */
  isMember?: boolean
}

export interface UserEntry { id: string; name: string; login?: string; color?: string }

export interface PinnedMessage { id: string; text: string; sender: string; endsAt?: number }

/** One channel in a Twitch Shared Chat. */
export interface SharedChannel { id: string; name: string; avatar?: string }

/** The Twitch Shared Chat this channel is in right now. */
export interface SharedChat {
  id: string
  /** Every channel in it, ours first. */
  channels: SharedChannel[]
  /** Set when we saw it start, not when it was already running at launch. */
  startedAt?: number
}

/** Our outgoing raid during Twitch's countdown. */
export interface RaidInfo {
  login: string
  name: string
  avatar?: string
  /** What they're streaming, or their last category if they're offline. */
  game?: string
  title?: string
  viewers?: number
  live: boolean
  startedAt: number
  /** When Twitch sends it automatically. */
  endsAt: number
}

export type CommandOutcome = ActionResult & { openUser?: UserEntry }

/** Account info for the user card. undefined = unknown, null = no. */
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
  /** Bits used in the channel, all time (Twitch). null = Twitch didn't answer. */
  bits?: number | null
  /** Subs they gifted in the channel, all time (Twitch). null = none seen yet. */
  gifted?: GiftedSubs | null
}

/** `at` = their last gift the app saw. `atLeast` = only their gift badge is known, or (`unshared`) Twitch didn't send the total. */
export interface GiftedSubs { count: number; at?: number; atLeast?: boolean; unshared?: boolean }

/** Profile plus this person's history in the channel. */
export interface UserCard extends UserProfile {
  platform: Platform
  id: string
  name: string
  login?: string
  color?: string
  /** Badges on their latest message, and others they wore here before. */
  badges: { now: Badge[]; before: Badge[] }
  /** Newest first, current stream plus saved history. */
  messages: ChatMessage[]
  total: number
  firstSeen?: number
  /** Number of streams (saved ones + this one) they chatted in. */
  streams: number
  ofStreams: number
  deleted: number
  timeouts: number
  bans: number
}
export interface UserGroups { broadcaster: UserEntry[]; moderators: UserEntry[]; vips: UserEntry[]; members: UserEntry[]; users: UserEntry[] }

/** What the platform itself tells us about who's watching. */
export interface UsersInfo {
  live: boolean
  viewers?: number
  /** The platform's own chatter list, where there is one (Twitch only). */
  groups?: UserGroups
  /** Token lacks the scope the full list needs. */
  needsRelogin?: boolean
}

export interface PlatformUsers extends UsersInfo {
  platform: Platform
  /** 'chatters' = the platform's list, 'chat' = everyone who's talked this stream. */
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
  /** Set when this row is an event card, not a message. */
  event?: StreamEvent
  /** Changed by a Power-up: "Gigantify an Emote" or "Message Effects" (the animated outline). */
  effect?: 'giant' | 'message-effect'
  /** Which Message Effect, when Twitch says (it only does in the Bits event, see twitch/connector.ts). */
  effectId?: string
  reply?: { author: string; text: string }
  deleted?: boolean
  firstTime?: boolean
  /** Short tag on highlighted rows, e.g. a Super Chat amount. */
  label?: string
  /** Twitch Shared Chat: the other channel it was written in. Not set on messages from our own chat. */
  shared?: SharedChannel
  /** Loaded from a past stream's saved history. */
  history?: boolean
  /** Divider between past streams and this one (not a message). */
  divider?: string
  /** Held by AutoMod: nobody else sees it until a mod allows it. */
  held?: HeldInfo
  /** Mod warning: Twitch flagged the sender as suspicious, or our own spam check matched. */
  flag?: MessageFlag
}

export interface HeldInfo {
  /** Readable reason, e.g. "AutoMod: Profanity (level 3)" or "Blocked link". */
  reason: string
  status: 'pending' | 'allowed' | 'denied' | 'expired'
  /** The mod who allowed/denied it. */
  by?: string
}

export interface MessageFlag {
  /** 'suspicious' comes from Twitch, 'spam' is our own check (all platforms). */
  kind: 'suspicious' | 'spam'
  label: string
  /** e.g. "Likely ban evader" */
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

/** One product in a merch order: what the card shows in its item rows. */
export interface ShopItem {
  name: string
  /** colour and size, e.g. "Black · L" */
  variant?: string
  /** the colour's swatch, "#rrggbb" */
  swatch?: string
  /** picture of the variant that was bought (its colour), else the product's main one */
  image?: string
  /** how many, when more than one */
  qty?: number
}

export interface StreamEvent {
  id: string
  platform: Platform
  ts: number
  type: EventType
  /** Kept separate from the text so the UI can bold it. */
  actor?: string
  text: string
  /** Bold bit after the text, e.g. the reward that was redeemed. */
  subject?: string
  amount?: string
  /** Bits spent on a cheer or Power-up. Older saved events only have it in `amount`. */
  bits?: number
  message?: string
  details: Record<string, string>
  actions?: EventAction[]
  /** Already shows as a chat message, so no event card. */
  noChat?: boolean
  /** Gift bombs and the like, get a bigger card. */
  big?: boolean
  /** From an earlier session or the platform's history. Never turns into a chat card. */
  history?: boolean
  /** Reported by an alert service instead of the platform. */
  source?: AlertSource
  /** Card for a newly created clip. */
  preview?: LinkPreview
  /** Shop items bought or gifted (Fourthwall merch), each with a picture of the exact variant. */
  products?: ShopItem[]
  /** Small picture next to the subject, e.g. the TikTok gift that was sent. */
  image?: string
  /** Test alert (SB test trigger, SE or SL test). Never saved, gone after a restart. */
  test?: boolean
  /** Took the place of this event (SE / SL's report of the same thing), so it isn't new. */
  replaces?: string
  /** Total months subscribed, including this one. */
  months?: number
  /** Twitch resubs: consecutive months, if the viewer shares it. */
  streak?: number
  /** One gifted sub or membership: who got it. A gift bomb from the same person takes it in. */
  giftTo?: string
  /** The gift bomb this single gift belongs to, when the platform says so (YouTube). */
  partOf?: string
  /** A gift bomb's single gifts, shown when the bomb is opened instead of as rows of their own. */
  gifts?: StreamEvent[]
}

export type AlertSource = 'streamelements' | 'streamlabs' | 'buymeacoffee' | 'fourthwall'
/** The user picks one of these. BMC and Fourthwall run alongside, not instead. */
export type PickedAlertSource = 'streamelements' | 'streamlabs'
export const ALERT_SOURCES: PickedAlertSource[] = ['streamelements', 'streamlabs']
export const ALERT_SOURCE_LABEL: Record<AlertSource, string> = { streamelements: 'StreamElements', streamlabs: 'Streamlabs', buymeacoffee: 'Buy Me a Coffee', fourthwall: 'Fourthwall' }
// where a BMC creator generates the read-only token we connect with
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
  /** 'pinata': Twitch runs its Piñatas as a kind of Hype Train. Those show as a Pinata, not a train. */
  type: 'regular' | 'golden_kappa' | 'treasure' | 'mythic' | 'pinata'
  top: { name: string; kind: string; total: number }[]
  /** A Piñata's reward emotes, when it is one. */
  rewards?: PinataRewards
}

/**
 * An emote a Piñata hands out. Breaking it gives everyone in chat the channel's own Piñata emote
 * (custom: true) or Twitch's default FeelingGoated; when time runs out, the swingers get GloatGoat.
 */
export interface PinataReward { name: string; url: string; custom?: boolean }
export interface PinataRewards { win?: PinataReward; lose?: PinataReward }

/** Twitch's four hit sizes, smallest first: the words chat sees are swung, whacked, SLAMMED, SMASHED. */
export type PinataHitLevel = 'swing' | 'whack' | 'slam' | 'smash'
export interface PinataHit { id: string; name: string; level: PinataHitLevel }

/** A Twitch Piñata: the banner on top of chat while it's up, then its ending. */
export interface Pinata {
  platform: Platform
  id: string
  /** 0 healthy, 1 cracked, 2 almost broken. */
  stage: 0 | 1 | 2
  /** Contributions add time, so this can move later. */
  expiresAt: number
  outcome: 'live' | 'broken' | 'expired'
  /** Newest last, at most the last 20. The banner plays the ones it hasn't played yet. */
  hits: PinataHit[]
  /** Everyone who swung. */
  contributors: number
  /** Who landed the final hit, once it broke. */
  breaker?: string
  /** What falls out when it breaks, and what the swingers get when time runs out. */
  rewards?: PinataRewards
  /** The break started a Hype Train. */
  followUpTrain?: boolean
}

type ConnectionStatus =
  | 'needs-setup' | 'needs-login' | 'authorizing' | 'connecting' | 'connected'
  | 'reconnecting' | 'waiting' | 'error' | 'disabled'

export interface ConnectionState {
  platform: Platform
  status: ConnectionStatus
  account?: string
  /** Channel login (Twitch), for links like Twitch's popout viewer card. */
  channel?: string
  /** Names viewers tag the streamer with (no @), used to highlight mentions. */
  mentions?: string[]
  detail?: string
  /** Shown while the Twitch device login is waiting. */
  device?: { code: string; url: string }
  /** Connected, but some newer feature needs a fresh login. Says which. */
  relogin?: string
}

export interface Emote {
  id: string
  name: string
  url: string
  provider: 'twitch' | '7tv' | 'bttv' | 'ffz' | 'kick' | 'tiktok' | 'emoji'
  platform: Platform
  group: string
  /** Avatar next to the group heading. */
  groupIcon?: string
  animated?: boolean
  /** Drawn on top of the previous emote (7TV zero-width, e.g. RainTime). */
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
  /** Toggle actions show their on/off state. */
  active?: boolean
  confirm?: string
  note?: string
  disabled?: boolean
}

export interface SendResult { platform: Platform; ok: boolean; error?: string }
export interface ActionResult { ok: boolean; message?: string }

/** Follower/sub counts for the stats pills. Missing = unknown. */
export interface ChannelStats {
  followers?: number
  subscribers?: number
  /** Kick only: how many of the subs are gifted. */
  gifted?: number
  /** YouTube rounds sub counts to 3 significant figures. */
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

export interface UpdateInfo {
  version: string
  notes: string
  page: string
  /** false when this copy can't self-update; we link to the download page instead. */
  canInstall: boolean
  size?: number
}

export interface UpdateState {
  /** 'store': installed from the Microsoft Store, which does the updates */
  status: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error' | 'store'
  current: string
  info?: UpdateInfo
  progress?: number
  error?: string
  checkedAt?: number
}

/** How names are coloured in chat: the platform's own colours, the platform's brand colour, a colour per person, or one colour for everyone. */
export type NameColorMode = 'default' | 'platform' | 'random' | 'custom'
export type NameRole = 'broadcaster' | 'mod' | 'vip' | 'member'
/** Where one kind of event shows: as a card in chat, and in the Events tab (plus its pop-ups). */
export interface EventShow { chat: boolean; feed: boolean }
/** Per-platform chat options. Everything is optional, missing means the default. */
export interface PlatformPrefs {
  nameColor?: NameColorMode
  customColor?: string
  /** Wins over nameColor for people with that role. */
  roleColors?: Partial<Record<NameRole, string>>
  /** Only the switches the user changed. */
  events?: Partial<Record<EventType, Partial<EventShow>>>
  /** Twitch: show GIFs in messages, or just their name. */
  showGifs?: boolean
  /** Twitch Shared Chat: show messages written in the other channels. */
  showShared?: boolean
}

export interface EventFilter { platforms: Record<Platform, boolean>; hiddenTypes: EventType[]; oldestFirst?: boolean }

/** Skins that are gone -> the one their users get instead. */
export const REMOVED_SKINS: Record<string, string> = {
  'frosty-christmas': 'multichat-light', 'frosty-christmas-night': 'multichat-dark', pos: 'multichat-dark', 'solarized-dark': 'multichat-dark'
}

export interface Settings {
  /** TikTok @handle to read (no login: TikTok chat is read by username). */
  tiktokUsername: string
  sendTargets: Record<Platform, boolean>
  confirmActions: boolean
  showClock: boolean
  showStats: boolean
  /** Version whose What's New the user already dismissed. Empty before the first one. */
  seenVersion: string
  fontScale: number
  showTimestamps: boolean
  setupDismissed: boolean
  /** 0-1. Rust clamps it to a small minimum so the window can't vanish completely. */
  windowOpacity: number
  /** Stays visible over every other window. The pin in the title bar. */
  alwaysOnTop: boolean
  /** KDE-style wobbly window while dragging by the title bar. */
  windowWobble: boolean
  /** The thin connection line under the tabs stays, with a small passing light, once everything is up. */
  connectionLine: boolean
  /** A small light slowly circles the window's 1px edge. */
  edgeLight: boolean
  /** Skins with an animated background: it moves. Off keeps them still. */
  skinEffects: boolean
  /** 0-100 */
  wobbleIntensity: number
  /** 0-100: how rounded every corner is, window included. 0 square (the default), 100 the full rounded look. */
  cornerRounding: number
  uiFont: string
  chatFont: string
  showPronouns: boolean
  /** Preview cards under YouTube and clip links. */
  linkPreviews: boolean
  /** Flag "buy followers" spam (all platforms). */
  spamWarnings: boolean
  emoteProviders: EmoteProviders
  chatEvents: Record<ChatEventGroup, boolean>
  /** Pop-ups at the top of chat for new events. */
  eventPopups: boolean
  /** Seconds each pop-up stays up. */
  eventPopupSeconds: number
  /** Celebrations: confetti for Twitch follows, Bits / gift boxes / banknotes raining over chat. */
  animations: Record<AnimationKind, AnimationPref>
  closeAction: CloseAction
  eventFilter: EventFilter
  autoUpdate: boolean
  updatePrereleases: boolean
  alertService: PickedAlertSource | 'none'
  /** Keep chat from the last five streams on this PC. */
  keepChatHistory: boolean
  /** Stream stats from the streaming app below (the name stayed from when it was OBS only). */
  obsEnabled: boolean
  /** Which streaming app the stats come from. */
  streamApp: StreamApp
  /** Streamlabs Desktop's Remote Control port. */
  slPort: number
  /** Meld Studio's WebChannel port. */
  meldPort: number
  /** The one-time OBS tip was shown and dismissed. */
  obsTipSeen: boolean
  /** OBS connected at least once, so the tip isn't needed. */
  obsSetUp: boolean
  obsPort: number
  /** Streamer.bot actions via its WebSocket server. */
  sbEnabled: boolean
  sbPort: number
  /** Save finished Streamer.bot actions to the logs folder, one file per stream. */
  sbKeepLogs: boolean
  /** Speaker.bot text-to-speech via its WebSocket server. */
  spEnabled: boolean
  spPort: number
  /** Voice alias set up in Speaker.bot. Empty = Speaker.bot's own default voice. */
  spVoice: string
  /** Pass what we send through Speaker.bot's bad word filter. */
  spBadWords: boolean
  /** Read new chat messages aloud (not past streams, held messages or ! commands). */
  spReadChat: boolean
  /** Read new events aloud (subs, gifts, tips...), with the supporter's message. */
  spReadEvents: boolean
  /** Skin id, see ui/styles/skins.ts. */
  theme: string
  /** Ticked "Don't show this again" on the note about Google's "unverified app" warning. */
  youtubeNoticeSeen: boolean
  /** Per-platform username colours and event switches (Twitch, YouTube, Kick). */
  platformPrefs: Partial<Record<Platform, PlatformPrefs>>
  /** Chatters whose messages are hidden from chat, "platform:userId" -> name. */
  ignoredUsers: Record<string, string>
  /** Chatters whose messages stand out in chat, "platform:userId" -> name. */
  highlightedUsers: Record<string, string>
  /** When the YouTube names in the two lists above were last refreshed from YouTube (its 30-day rule). */
  youtubeMarksAt: number
  /** Ready-made lines for the chat box (Discord link, schedule, rules…), in the order they're listed and numbered. */
  savedMessages: SavedMessage[]
}

export interface SavedMessage { id: string; name: string; text: string }

/** The saved messages that are usable, so a hand-edited settings file or an odd backup can't break the list. */
export const savedMessages = (v: unknown): SavedMessage[] =>
  Array.isArray(v) ? v.filter((m): m is SavedMessage => !!m && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.text === 'string' && m.text.trim() !== '') : []

/**
 * The celebration animations: confetti for a Twitch follow, Bits for a cheer, gift boxes for a gift
 * bomb, banknotes for a StreamElements / Streamlabs / Buy Me a Coffee / Fourthwall tip.
 */
export type AnimationKind = 'follow' | 'bits' | 'gifts' | 'tips'
export interface AnimationPref {
  on: boolean
  /** How long it runs: the confetti cannons keep firing, the drops keep raining. */
  seconds: number
  /** Fewest Bits / gifted subs / tip amount (in the tip's own currency) that set it off. Unused for follows. */
  min: number
  /** Tips only: which services rain banknotes. A missing service counts as on. */
  sources?: Partial<Record<TipAnimationSource, boolean>>
}
/** The services whose tips can rain banknotes. */
export type TipAnimationSource = 'streamelements' | 'streamlabs' | 'buymeacoffee' | 'fourthwall'
export const TIP_ANIMATION_SOURCES: TipAnimationSource[] = ['streamelements', 'streamlabs', 'buymeacoffee', 'fourthwall']
/** Whether tips from this service rain banknotes: the tips animation is on and this service isn't switched off. */
export const tipSourceOn = (p: AnimationPref, src: TipAnimationSource): boolean => p.on && p.sources?.[src] !== false
export const ANIMATION_KINDS: AnimationKind[] = ['follow', 'bits', 'gifts', 'tips']
export const DEFAULT_ANIMATIONS: Record<AnimationKind, AnimationPref> = {
  follow: { on: true, seconds: 6, min: 1 },
  bits: { on: true, seconds: 9, min: 40 },
  gifts: { on: true, seconds: 9, min: 3 },
  tips: { on: true, seconds: 9, min: 1 }
}
/** Settings files from before a kind (or the whole block) existed get the defaults for what's missing. */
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
  // engine/store.ts keeps the old look for anyone upgrading
  windowOpacity: 0.95,
  alwaysOnTop: false,
  windowWobble: false,
  connectionLine: true,
  edgeLight: false,
  skinEffects: true,
  wobbleIntensity: 50,
  cornerRounding: 0,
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
  // on by default, it stays quiet until OBS is reachable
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
  // engine/store.ts keeps the old skin for anyone upgrading
  theme: 'multichat-dark',
  youtubeNoticeSeen: false,
  platformPrefs: {},
  ignoredUsers: {},
  highlightedUsers: {},
  youtubeMarksAt: 0,
  savedMessages: [],
  // all event types on by default, each one can be turned off in Settings
  chatEvents: { subs: true, gifts: true, cheers: true, raids: true, redemptions: true, powerups: true, follows: true, paid: true, donations: true, hype: true }
}

/** Secrets are write-only from the UI, it only ever learns whether one is stored. */
export interface SecretState { obsPassword: boolean; sbPassword: boolean; slToken: boolean; tiktokKey: boolean }

/** Streaming apps we can read stats from. */
export type StreamApp = 'obs' | 'streamlabs' | 'meld'
export const STREAM_APPS: Record<StreamApp, string> = { obs: 'OBS Studio', streamlabs: 'Streamlabs Desktop', meld: 'Meld Studio' }

/**
 * Stream stats. Sizes in MB, durations in ms, bitrates in kb/s. OBS fills everything; Streamlabs
 * only shares CPU, FPS, bitrate and dropped frames; Meld only whether it's live or recording.
 */
export interface ObsStats {
  app: StreamApp
  /** The streaming app's version ("33.0.3"), when it could be read. */
  version?: string
  cpu: number
  memoryMb: number
  diskMb: number
  fps: number
  renderMs: number
  /** When these were read, so the uptime can keep ticking between updates. */
  at: number
  /** Readable encoder name, plus output size and fps. */
  encoder?: string
  output?: {
    width: number
    height: number
    fps: number
    /** Base canvas, before scaling. */
    canvas?: { width: number; height: number }
    /** Set when the encoder rescales again (Advanced output mode). */
    stream?: { width: number; height: number }
  }
  renderMissed: number
  renderTotal: number
  encodeSkipped: number
  encodeTotal: number
  /** durationKnown is false when we joined a stream already running and the app can't say since when. */
  stream: { active: boolean; reconnecting: boolean; durationMs: number; durationKnown?: boolean; dropped: number; total: number; droppedPct?: number; bytes: number; kbps?: number }
  record: { active: boolean; paused: boolean; durationMs: number; bytes: number; kbps?: number }
}

export interface ObsState {
  status: 'off' | 'connecting' | 'connected' | 'error'
  detail?: string
  stats?: ObsStats
}

export interface SbAction { id: string; name: string; group: string; enabled: boolean }
/** A Streamer.bot chat command (e.g. !lurk). SB runs it itself when it sees it in chat. */
export interface SbCommand { id: string; name: string; group: string; enabled: boolean; commands: string[] }

export interface StreamerbotState {
  status: 'off' | 'connecting' | 'connected' | 'error'
  detail?: string
  version?: string
  actions: SbAction[]
  commands: SbCommand[]
  /** Set when this Streamer.bot can't tell us what its actions are doing. */
  noRuns?: boolean
}

export interface SbVariable { name: string; value: string }
/** One run of a Streamer.bot action. */
export interface SbRun {
  id: string
  actionId: string
  name: string
  queue: string
  /** `waiting` is only known for actions this app started; `lost` = its end was never reported. */
  status: 'waiting' | 'running' | 'done' | 'lost'
  queuedAt?: number
  startedAt?: number
  endedAt?: number
  durationMs?: number
  /** Streamer.bot reported a failure. It doesn't for every error, so its absence proves nothing. */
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

/** Speaker.bot's WebSocket requests that take no text (see speaker.bot/api/websocket/requests). */
export type SpeakerbotControl = 'stop' | 'pause' | 'resume' | 'clear' | 'enable' | 'disable' | 'events-on' | 'events-off' | 'mode-all' | 'mode-command'

export interface Bootstrap {
  settings: Settings
  secrets: SecretState
  statuses: ConnectionState[]
  messages: ChatMessage[]
  events: StreamEvent[]
  pronouns: Record<string, string>
  /** "platform:userId" -> 7TV paint and badge. */
  cosmetics: Record<string, SevenTvLook>
  hype: HypeTrain | null
  pinata: Pinata | null
  integrations: IntegrationState[]
  pinned: PinnedMessage | null
  raid: RaidInfo | null
  sharedChat: SharedChat | null
  update: UpdateState
  panelSignedIn: boolean | null
  obs: ObsState
  streamerbot: StreamerbotState
  sbRuns: SbRun[]
  speakerbot: SpeakerbotState
  demo: boolean
  builtInTwitchId: boolean
  builtInYoutube: boolean
  builtInKick: boolean
  dataDir: string
  version: string
  /** Installed from the Microsoft Store: no self-updates, the Store does them */
  store: boolean
}

export interface HubBatch {
  messages: ChatMessage[]
  events: StreamEvent[]
  /** The platform's report of something SE / SL reported first. Swap out the event named in `replaces`. */
  replacedEvents?: StreamEvent[]
  /** Changed events (a gift bomb took in a single gift). Swap out the one with the same id. */
  updatedEvents?: StreamEvent[]
  /** Single gifts a gift bomb took in after they were listed: their rows go. */
  foldedEvents?: string[]
  deleted: string[]
  /** Changed messages (e.g. a held message got allowed). Replace the ones with the same id. */
  updated?: ChatMessage[]
  /** Wipes one user's messages (ban) or a whole platform's (chat clear). */
  purged: { platform: Platform; userId?: string }[]
  /** Logged out: everything received from these platforms is gone, rows included. */
  forgotten?: Platform[]
  statuses: ConnectionState[]
  /** Twitch login -> display label, sent as lookups finish. */
  pronouns: Record<string, string>
  /** "platform:userId" -> 7TV paint and badge, sent as lookups finish. */
  cosmetics?: Record<string, SevenTvLook>
  /** null ends the train, undefined = no change. */
  hype?: HypeTrain | null
  /** null = gone, undefined = no change. */
  pinata?: Pinata | null
  /** Platforms whose quick actions changed, e.g. a reward got enabled. */
  actionsChanged?: Platform[]
  integrations?: IntegrationState[]
  /** null = unpinned, undefined = no change. */
  pinned?: PinnedMessage | null
  /** null = sent or cancelled, undefined = no change. */
  raid?: RaidInfo | null
  /** null = ended or left, undefined = no change. */
  sharedChat?: SharedChat | null
  /** The streamer just triggered one of their own rewards or Power-ups (time it happened). */
  selfRedeem?: number
}

/** Skin colours, so Twitch's rewards panel can match the app. */
export interface PanelColors { window: string; base: string; alt: string; text: string; muted: string; accent: string; accentHover: string; onAccent: string; line: string }
export interface PanelBounds { x: number; y: number; width: number; height: number; colors?: PanelColors }

/** Everything the UI can call. Implemented by the engine (engine/index.ts) and exposed as window.nnf. */
export interface NnfApi {
  bootstrap(): Promise<Bootstrap>
  onBatch(cb: (batch: HubBatch) => void): () => void
  onSettings(cb: (settings: Settings) => void): () => void
  onUpdate(cb: (state: UpdateState) => void): () => void
  onPanelSignedIn(cb: (signedIn: boolean) => void): () => void
  onObs(cb: (state: ObsState) => void): () => void
  obs: { setPassword(password: string): Promise<SecretState>; setStreamlabsToken(token: string): Promise<SecretState>; reconnect(): Promise<void> }
  onStreamerbot(cb: (state: StreamerbotState) => void): () => void
  /** Streamer.bot's running and finished actions, newest first. */
  onSbRuns(cb: (runs: SbRun[]) => void): () => void
  streamerbot: {
    setPassword(password: string): Promise<SecretState>
    reconnect(): Promise<void>
    /** `input` arrives as rawInput, input0, input1... */
    run(actionId: string, input?: string): Promise<ActionResult>
    clearRuns(): Promise<void>
    /** Shows the folder with the saved logs. */
    openLogs(): Promise<void>
  }
  onSpeakerbot(cb: (state: SpeakerbotState) => void): () => void
  speakerbot: {
    reconnect(): Promise<void>
    /** Reads `text` aloud with the voice from Settings, or `voice` if given. */
    speak(text: string, voice?: string): Promise<ActionResult>
    control(what: SpeakerbotControl): Promise<ActionResult>
  }
  updates: { check(): Promise<UpdateState>; download(): Promise<void>; install(): Promise<void>; openPage(): Promise<void> }
  send(targets: Platform[], text: string, replyTo?: { platform: Platform; messageId: string }): Promise<SendResult[]>
  moderate(platform: Platform, req: ModerationRequest): Promise<ActionResult>
  /** Allow/deny an AutoMod hold, by its held-message row id. */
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
  /** Whatever the platform shares. null when not connected. */
  stats(platform: Platform): Promise<ChannelStats | null>
  userCard(platform: Platform, user: UserEntry): Promise<UserCard>
  /** null when the link has no card or the lookup fails. */
  linkPreview(url: string): Promise<LinkPreview | null>
  /** Slash commands like /raid or /pin. */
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
    /** BMC: saves a pasted token (tested first), then starts. */
    connect(source: 'buymeacoffee', token: string): Promise<void>
  }
  tiktok: {
    /** Checks the username (and the key, when one is given), saves them, then starts reading. */
    connect(username: string, key?: string): Promise<SecretState>
    /** Stops reading and forgets the username and key. */
    disconnect(): Promise<SecretState>
  }
  openExternal(url: string): Promise<void>
  /** Text for a bug report: versions, connections, changed settings and recent log lines, without names or chat. */
  diagnostics(): Promise<string>
  showPanel(bounds: PanelBounds): Promise<ActionResult>
  hidePanel(): Promise<void>
  window(action: 'minimize' | 'maximize' | 'close'): void
}

declare global {
  interface Window { nnf: NnfApi }
}

/**
 * The window's own corner for a Rounded Corners value. Windows only has three: 0 square, 1 small
 * (4px), 2 round (8px). The app's CSS uses the same radius so the edge line follows the curve.
 */
export function windowCorner(rounding: number): { level: 0 | 1 | 2; px: number } {
  if (!(rounding > 0)) return { level: 0, px: 0 }
  return rounding < 50 ? { level: 1, px: 4 } : { level: 2, px: 8 }
}
