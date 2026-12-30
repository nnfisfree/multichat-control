import type {
  ActionDef, ActionResult, ChannelStats, ChatMessage, ConnectionState, Emote, HypeTrain, CommandOutcome, ModerationRequest, PinnedMessage, Platform, RaidInfo, SevenTvLook, SharedChat, StreamEvent, UserEntry, UserProfile, UsersInfo
} from '../../shared/types'

export interface ConnectorContext {
  message(m: ChatMessage): void

  /** false if there's no message with that id yet */

  patch(messageId: string, change: (m: ChatMessage) => Partial<ChatMessage>): boolean
  event(e: StreamEvent): void
  deleted(messageId: string): void
  purged(userId?: string): void
  pronoun(login: string, label: string): void
  hype(train: HypeTrain | null): void

  /** demo only */

  cosmetic?(userId: string, look: SevenTvLook): void

  /** like a reward that got turned off */

  actionsChanged(): void
  pinned?(p: PinnedMessage | null): void
  raid?(r: RaidInfo | null): void

  /** null when it ended */

  sharedChat?(s: SharedChat | null): void

  /** closes the Rewards window */

  selfRedeem?(): void

  /** a total of 0 means the gifter hides it */

  channelIs?(id: string): void
  giftTotal?(user: { id: string; name: string }, total: number, count: number): void
  status(s: Omit<ConnectionState, 'platform'>): void
}

export interface Connector {
  readonly platform: Platform
  start(): Promise<void>
  stop(): Promise<void>
  login(): Promise<void>
  logout(): Promise<void>
  send(text: string, replyTo?: string): Promise<void>
  moderate(req: ModerationRequest): Promise<ActionResult>
  emotes(): Promise<Emote[]>
  actions(): Promise<ActionDef[]>
  runAction(actionId: string, args: Record<string, string>): Promise<ActionResult>
  refreshEmotes(): Promise<void>
  users?(): Promise<UsersInfo>
  stats?(): Promise<ChannelStats>
  profile?(user: UserEntry): Promise<UserProfile>

  /** null if this platform doesn't know the command */

  command?(text: string): Promise<CommandOutcome | null>

  /** Twitch only */

  automod?(messageId: string, allow: boolean): Promise<ActionResult>
}
