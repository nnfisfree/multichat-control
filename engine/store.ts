import { DEFAULT_SETTINGS, REMOVED_SKINS, type PlatformPrefs, type Settings } from '../shared/types'
import { PLATFORM_EVENTS, PREF_PLATFORMS } from '../shared/event-prefs'
import { chatEventGroup } from '../shared/events'
import { core } from './core'

/** Settings, read once on start and written back on every change. Logins aren't in here, Rust keeps those. */
export const store = {
  settings: { ...DEFAULT_SETTINGS } as Settings,
  saveSettings(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch }
    void core.writeFile('settings.json', JSON.stringify(this.settings, null, 2)).catch(() => {})
    return this.settings
  }
}

/** Settings keys of the removed own-developer-app option, and the login each one was for. */
const OWN_APP_KEYS = [['twitchClientId', 'twitch'], ['youtubeClientId', 'youtube'], ['kickClientId', 'kick']] as const

/** The window's old default look: opacity and light until 0.8.3, square corners until 0.9.0. */
const OLD_WINDOW = { windowOpacity: 1, edgeLight: true, cornerRounding: 0 }

export async function loadStore(): Promise<void> {
  try {
    const text = await core.readFile('settings.json')
    if (!text) {
      // No settings file but saved events: someone from before 0.7.0 who never changed anything. They keep
      // Catppuccin, their default at the time.
      if (await core.readFile('events.json').catch(() => null)) store.settings = { ...DEFAULT_SETTINGS, theme: 'catppuccin', ...OLD_WINDOW }
      store.saveSettings({})
      return
    }
    const saved = JSON.parse(text)
    // Migration for files from before obsSetUp existed: count OBS as set up if it was ever enabled
    // (it used to default to off) or given a custom port.
    if (!('obsSetUp' in saved)) saved.obsSetUp = saved.obsEnabled === true || (typeof saved.obsPort === 'number' && saved.obsPort !== DEFAULT_SETTINGS.obsPort)
    // A file without a theme is from before skins existed, when everyone had POS Club (gone, REMOVED_SKINS).
    if (!('theme' in saved)) saved.theme = 'pos'
    saved.theme = REMOVED_SKINS[saved.theme] ?? saved.theme
    // Same for the window's look: the new defaults are for new installs.
    for (const [key, old] of Object.entries(OLD_WINDOW)) if (!(key in saved)) saved[key] = old
    // These are nested, so the shallow merge below wouldn't add TikTok.
    if (saved.sendTargets && typeof saved.sendTargets === 'object' && !('tiktok' in saved.sendTargets)) saved.sendTargets.tiktok = false
    const filter = saved.eventFilter?.platforms
    if (filter && typeof filter === 'object' && !('tiktok' in filter)) filter.tiktok = true
    // Files from before the per-platform switches: carry over every "Events in chat" switch that was off.
    if (!('platformPrefs' in saved) && saved.chatEvents && typeof saved.chatEvents === 'object') {
      const prefs: Partial<Record<string, PlatformPrefs>> = {}
      for (const p of PREF_PLATFORMS) {
        const events: NonNullable<PlatformPrefs['events']> = {}
        for (const { type } of PLATFORM_EVENTS[p]) {
          const group = chatEventGroup(type)
          if (group && saved.chatEvents[group] === false) events[type] = { chat: false }
        }
        if (Object.keys(events).length) prefs[p] = { events }
      }
      saved.platformPrefs = prefs
    }
    // Logins made with someone's own developer app (until 0.7.5) can't be refreshed by the built-in one, so log
    // them out once.
    const ownApps = OWN_APP_KEYS.filter(([key]) => typeof saved[key] === 'string' && saved[key].trim() !== '').map(([, p]) => p)
    for (const [key] of OWN_APP_KEYS) delete saved[key]
    for (const p of ownApps) await core.logout(p).catch(() => {})
    if (ownApps.length) for (const key of ['youtubeSecret', 'kickSecret'] as const) await core.saveSecret(key, null).catch(() => {})
    store.settings = { ...DEFAULT_SETTINGS, ...saved }
    if (ownApps.length) store.saveSettings({})
  } catch {
    // corrupt file: fall back to defaults, it gets overwritten on the next change
  }
}
