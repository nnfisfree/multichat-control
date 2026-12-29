import { ANIMATION_KINDS, DEFAULT_ANIMATIONS, DEFAULT_SETTINGS, animationPref, type Settings } from '../../shared/types'

export type Category = 'connections' | 'appearance' | 'chat' | 'events' | 'app' | 'about'

/**
 * Everything the Settings search can find. `words` are extra terms that aren't in the title. Keep it in step
 * with the pages when a setting is added, moved or renamed.
 */
export interface SearchEntry { title: string; desc: string; cat: Category; target: string; words?: string; needs?: SearchNeed }

/** Sections that only show once something is connected: a support service, or TikTok set up. */
export type SearchNeed = 'supporters' | 'tiktok'

export const SEARCH_INDEX: SearchEntry[] = [
  { title: 'Twitch, YouTube and Kick', desc: 'Log in, log out or reconnect your platforms', cat: 'connections', target: 'accounts-settings', words: 'account login logout reconnect google verified' },
  { title: 'TikTok', desc: 'Read-only TikTok LIVE chat and gifts, with your Euler Stream key', cat: 'connections', target: 'tiktok-settings', words: 'euler key username live' },
  { title: 'Alerts & Donations', desc: 'StreamElements or Streamlabs: tips and past subs, gifts and Bits', cat: 'connections', target: 'alerts-settings', words: 'streamelements streamlabs donation tip alert' },
  { title: 'Buy Me a Coffee', desc: 'Tips, memberships and shop sales, with your token', cat: 'connections', target: 'bmc-settings', words: 'bmc token coffee membership' },
  { title: 'Streaming App', desc: 'Stream stats from OBS Studio, Streamlabs Desktop or Meld Studio', cat: 'connections', target: 'obs-settings', words: 'obs slobs meld websocket port password bitrate dropped frames fps cpu stream stats' },
  { title: 'Streamer.bot', desc: 'Run your Streamer.bot actions from the message box', cat: 'connections', target: 'streamerbot-settings', words: 'sb actions commands websocket' },
  { title: 'Save Streamer.bot Actions', desc: 'A log of every action from your last 10 streams', cat: 'connections', target: 'streamerbot-settings', words: 'logs history variables folder file' },
  { title: 'Speaker.bot', desc: 'Hear chat and events read aloud', cat: 'connections', target: 'speakerbot-settings', words: 'tts text to speech voice read aloud speak websocket' },

  { title: 'Skins', desc: 'The colours of the whole app', cat: 'appearance', target: 'skins-settings', words: 'theme colour color dark light official multichatcontrol aurora night everforest nord gruvbox material' },
  { title: 'Fourthwall', desc: 'Donations, orders, gifts, memberships and more from your Fourthwall shop', cat: 'connections', target: 'fourthwall-settings', words: 'fourthwall shop merch store orders donations gifts gift draw memberships newsletter products thank you' },
  { title: 'Animate Skin', desc: 'Northern lights, the peeking logo and drifting clouds for skins that have them', cat: 'appearance', target: 'skins-settings', words: 'animation effects aurora northern lights logo background moon clouds night' },
  { title: 'Window Opacity', desc: 'See through the whole window', cat: 'appearance', target: 'window-settings', words: 'transparent transparency' },
  { title: 'Always on Top', desc: 'Keeps the app visible over your other windows', cat: 'appearance', target: 'window-settings', words: 'pin topmost front overlay float' },
  { title: 'Rounded Corners', desc: 'How round the corners of the window and the app are', cat: 'appearance', target: 'window-settings', words: 'round radius square corner shape border' },
  { title: 'Wobbly Window', desc: 'The window bends like jelly while you drag it', cat: 'appearance', target: 'window-settings', words: 'wobble intensity jelly' },
  { title: 'Line Under the Tabs', desc: 'The thin connection line under the tabs stays visible', cat: 'appearance', target: 'window-settings', words: 'glow comet animated connection line status' },
  { title: 'Light Around the Window', desc: 'A small light travels around the window border', cat: 'appearance', target: 'window-settings', words: 'edge border comet glow animated animation frame' },
  { title: 'Fonts and Text Size', desc: 'Interface font, chat font and chat text size', cat: 'appearance', target: 'text-settings', words: 'font size scale bigger smaller' },

  { title: 'Show Timestamps', desc: 'The time beside each message', cat: 'chat', target: 'messages-settings', words: 'time clock' },
  { title: 'Keep Chat History', desc: 'Chat from your last 5 streams, on this PC', cat: 'chat', target: 'messages-settings', words: 'clearhistory saved' },
  { title: 'Link Previews', desc: 'A card under video and clip links', cat: 'chat', target: 'messages-settings', words: 'youtube clip' },
  { title: 'Spam Warnings', desc: 'Marks messages selling followers or viewers', cat: 'chat', target: 'messages-settings', words: 'bot ban delete' },
  { title: 'Platforms', desc: 'Username colours, pronouns, GIFs and which events show where', cat: 'chat', target: 'platform-settings', words: 'colour color name role mod vip pronouns gif events subs follows shared chat partners stream together' },
  { title: 'Ignored and Highlighted', desc: 'People whose messages are hidden or stand out', cat: 'chat', target: 'people-settings', words: 'ignore highlight block' },
  { title: 'Emotes', desc: 'BetterTTV, 7TV and FrankerFaceZ', cat: 'chat', target: 'emote-settings', words: 'bttv 7tv ffz paint paints badge' },

  { title: 'Event Pop-ups', desc: 'New events slide down at the top of the chat', cat: 'events', target: 'popup-settings', words: 'popup duration seconds' },
  { title: 'Animations', desc: 'Confetti, Bits, gift boxes and banknotes over chat', cat: 'events', target: 'animation-settings', words: 'confetti follow cheer bits gift bomb tip celebration rain streamelements streamlabs buy me a coffee bmc fourthwall' },
  { title: 'Tips and Supporters', desc: 'Cards in chat for StreamElements, Streamlabs, Buy Me a Coffee and Fourthwall', cat: 'events', target: 'other-events-settings', words: 'donation tip bmc coffee merch shop order membership', needs: 'supporters' },
  { title: 'TikTok LIVE', desc: 'Cards in chat for TikTok follows, subscriptions and gifts', cat: 'events', target: 'tiktok-events-settings', words: 'tiktok gifts follows subs', needs: 'tiktok' },

  { title: 'When Closing the Window', desc: 'Exit, ask, or keep chat connected in the tray', cat: 'app', target: 'closing-settings', words: 'tray minimize exit quit' },
  { title: 'Welcome Card', desc: 'The card in chat with a Log in button per platform', cat: 'app', target: 'welcome-settings', words: 'setup' },
  { title: 'Confirm Big Actions', desc: 'Ask before an ad, raid or chat clear', cat: 'app', target: 'safety-settings', words: 'safety confirm ad raid clear' },
  { title: 'Clock and Channel Stats', desc: 'The clock and the status pill under the message box', cat: 'app', target: 'stats-settings', words: 'followers subscribers time' },
  { title: 'Updates', desc: 'Check for new versions, test versions', cat: 'app', target: 'updates-settings', words: 'version update pre-release beta github' },
  { title: 'Backup', desc: 'Save your settings to a file, or load them on another PC', cat: 'app', target: 'backup-settings', words: 'backup export import save load restore move new pc file transfer' },
  { title: 'Copy Diagnostics', desc: 'Versions, connections and log lines to paste in a bug report', cat: 'app', target: 'help-settings', words: 'help bug report problem issue error log logs support github' },

  { title: 'My Story', desc: 'Who made the app, and why', cat: 'about', target: 'story', words: 'about author' },
  { title: 'Free & Open', desc: 'Free, open source, privacy first', cat: 'about', target: 'free', words: 'privacy open source' },
  { title: 'Support', desc: 'Wall of Supporters, GitHub Sponsors and Buy Me a Coffee', cat: 'about', target: 'support', words: 'sponsor donate supporters collaborators' },
  { title: 'In Memory', desc: 'The dedication', cat: 'about', target: 'memory' }
]

/** Entries matching every word typed, best matches (title hits) first. Sections hidden right now (see `needs`) are left out. */
export function searchSettings(query: string, has: Record<SearchNeed, boolean>): SearchEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const scored: [SearchEntry, number][] = []
  for (const e of SEARCH_INDEX) {
    if (e.needs && !has[e.needs]) continue
    const title = e.title.toLowerCase()
    const all = `${title} ${e.desc.toLowerCase()} ${e.words ?? ''}`
    if (!words.every((w) => all.includes(w))) continue
    scored.push([e, words.filter((w) => title.includes(w)).length])
  }
  return scored.sort((a, b) => b[1] - a[1]).map(([e]) => e)
}

/** Settings each page owns, for the "changed from the defaults" count on its tab. */
const PAGE_KEYS: Partial<Record<Category, (keyof Settings)[]>> = {
  appearance: ['theme', 'skinEffects', 'windowOpacity', 'alwaysOnTop', 'cornerRounding', 'windowWobble', 'wobbleIntensity', 'connectionLine', 'edgeLight', 'uiFont', 'chatFont', 'fontScale'],
  chat: ['showTimestamps', 'keepChatHistory', 'linkPreviews', 'spamWarnings', 'showPronouns', 'emoteProviders'],
  events: ['eventPopups', 'eventPopupSeconds', 'animations'],
  app: ['closeAction', 'confirmActions', 'showClock', 'showStats', 'autoUpdate', 'updatePrereleases']
}

// key order can differ between saved files and the defaults, so compare sorted
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const ka = Object.keys(a).sort()
  const kb = Object.keys(b).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && same((a as any)[k], (b as any)[k]))
}

/** How many of a page's settings differ from a fresh install. A missing value counts as the default. */
export function changedCount(s: Settings, cat: Category): number {
  return (PAGE_KEYS[cat] ?? []).filter((k) => {
    if (s[k] === undefined) return false
    // older files miss the newer animation kinds; those count as their defaults
    if (k === 'animations') return ANIMATION_KINDS.some((kind) => !same(animationPref(s, kind), DEFAULT_ANIMATIONS[kind]))
    return !same(s[k], DEFAULT_SETTINGS[k])
  }).length
}
