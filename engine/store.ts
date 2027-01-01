import { DEFAULT_SETTINGS, REMOVED_SKINS, type PlatformPrefs, type Settings } from '../shared/types'
import { PLATFORM_EVENTS, PREF_PLATFORMS } from '../shared/event-prefs'
import { chatEventGroup } from '../shared/events'
import { core } from './core'

/** Logins aren't in here, Rust keeps those. */

export const store = {
  settings: { ...DEFAULT_SETTINGS } as Settings,
  saveSettings(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch }
    void core.writeFile('settings.json', JSON.stringify(this.settings, null, 2)).catch(() => {})
    return this.settings
  }
}

/** from the old "use your own app" option */

const OWN_APP_KEYS = [['twitchClientId', 'twitch'], ['youtubeClientId', 'youtube'], ['kickClientId', 'kick']] as const

/** how the window looked before, people get attached to these things */

const OLD_WINDOW = { windowOpacity: 1, edgeLight: true, cornerRounding: 0 }

export async function loadStore(): Promise<void> {
  try {
    const text = await core.readFile('settings.json')
    if (!text) {

      // no settings but saved events: an old friend of the app, so they keep Catppuccin

      if (await core.readFile('events.json').catch(() => null)) store.settings = { ...DEFAULT_SETTINGS, theme: 'catppuccin', ...OLD_WINDOW }
      store.saveSettings({})
      return
    }
    const saved = JSON.parse(text)

    // older files don't have obsSetUp, so guess it from the rest

    if (!('obsSetUp' in saved)) saved.obsSetUp = saved.obsEnabled === true || (typeof saved.obsPort === 'number' && saved.obsPort !== DEFAULT_SETTINGS.obsPort)

    // no theme means it's from before skins

    if (!('theme' in saved)) saved.theme = 'pos'
    saved.theme = REMOVED_SKINS[saved.theme] ?? saved.theme

    // only new installs get the new look

    for (const [key, old] of Object.entries(OLD_WINDOW)) if (!(key in saved)) saved[key] = old

    // nested, so the merge below would miss TikTok

    if (saved.sendTargets && typeof saved.sendTargets === 'object' && !('tiktok' in saved.sendTargets)) saved.sendTargets.tiktok = false
    const filter = saved.eventFilter?.platforms
    if (filter && typeof filter === 'object' && !('tiktok' in filter)) filter.tiktok = true

    // older files had one switch per platform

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

    // the built-in app can't refresh these logins, so log them out once

    const ownApps = OWN_APP_KEYS.filter(([key]) => typeof saved[key] === 'string' && saved[key].trim() !== '').map(([, p]) => p)
    for (const [key] of OWN_APP_KEYS) delete saved[key]
    for (const p of ownApps) await core.logout(p).catch(() => {})
    if (ownApps.length) for (const key of ['youtubeSecret', 'kickSecret'] as const) await core.saveSecret(key, null).catch(() => {})
    store.settings = { ...DEFAULT_SETTINGS, ...saved }
    if (ownApps.length) store.saveSettings({})
  } catch {

    // a broken file gets the defaults

  }
}
