import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  ALERT_SOURCES, DEFAULT_SETTINGS, NO_PANELS, PLATFORMS, type Bootstrap, type PickedAlertSource, type HubBatch, type NnfApi, type ObsState, type StreamerbotState, type SbRun, type SpeakerbotState, type EventType,
  type PanelBounds, type PanelSite, type PanelState, type PanelStates, type Platform, type Settings, type UpdateState, windowCorner
} from '../shared/types'
import { ChatLog } from './chat-log'
import { core, onAuthChanged } from './core'
import { report } from './diagnostics'
import { DEMO_STREAMERBOT, DemoConnector, demoHistory, demoPreview, demoSbRun, startDemoObs, startDemoSbRuns } from './demo'
import { loadEvents, loadRemoved, saveEvents, saveRemoved } from './event-log'
import { Hub } from './hub'
import { ViewerBook } from './viewers'
import { BuyMeACoffee } from './integrations/buymeacoffee'
import { Fourthwall } from './integrations/fourthwall'
import { StreamElements } from './integrations/streamelements'
import { Streamlabs } from './integrations/streamlabs'
import { log } from './log'
import { ObsLink } from './obs'
import { StreamlabsLink } from './streamlabs'
import { MeldLink } from './meld'
import { Previews } from './previews'
import type { Connector } from './platforms/connector'
import { KickConnector } from './platforms/kick/connector'
import { TikTokConnector } from './platforms/tiktok/connector'
import { TwitchConnector } from './platforms/twitch/connector'
import { YouTubeConnector } from './platforms/youtube/connector'
import { refreshMarks, withoutYoutube } from './platforms/youtube/marks'
import { loadStore, store } from './store'
import { StreamerbotLink } from './streamerbot'
import { SbRuns } from './streamerbot-runs'
import { SbLog } from './streamerbot-log'
import { SpeakerbotLink } from './speakerbot'
import { speakable } from '../shared/parts'

/** what "Read events aloud" reads */

const SPOKEN_EVENTS: EventType[] = ['follow', 'sub', 'gift', 'cheer', 'bits', 'redemption', 'powerup', 'raid', 'paid', 'donation']

/** from Rust, at the start */

interface AppInfo { demo: boolean; demoHype: boolean; version: string; dataDir: string; store?: boolean }

/** shows the "close or keep in tray" question */

export const CLOSE_ASK_EVENT = 'nnf:close-ask'

/** Chat, alerts and OBS run here in the webview. Rust has the logins, files and the window. */

export async function startEngine(): Promise<void> {
  const info = await invoke<AppInfo>('app_info')
  const demo = info.demo
  await loadStore()

  // every demo starts with OBS, Settings can still switch it

  if (demo) store.settings.streamApp = 'obs'

  const hub = new Hub()
  const batchListeners = new Set<(b: HubBatch) => void>()
  const settingsListeners = new Set<(s: Settings) => void>()
  const obsListeners = new Set<(s: ObsState) => void>()
  const sbListeners = new Set<(s: StreamerbotState) => void>()
  const runListeners = new Set<(r: SbRun[]) => void>()
  const spListeners = new Set<(s: SpeakerbotState) => void>()
  const updateListeners = new Set<(s: UpdateState) => void>()
  const panelListeners = new Set<(v: PanelStates) => void>()
  const on = <T>(set: Set<(v: T) => void>) => (cb: (v: T) => void) => { set.add(cb); return () => { set.delete(cb) } }
  const tell = <T>(set: Set<(v: T) => void>, v: T): void => { for (const cb of set) cb(v) }
  hub.attach((batch) => tell(batchListeners, batch))

  // the demo never touches the real history

  const chatLog = new ChatLog(() => store.settings.keepChatHistory)
  const viewers = new ViewerBook(demo ? null : {
    read: () => core.readFile('viewers.json'),
    write: (text) => void core.writeFile('viewers.json', text).catch(() => {})
  }, () => store.settings.keepChatHistory)
  hub.remember(viewers)
  if (!demo) {
    const [events, removed] = await Promise.all([loadEvents(), loadRemoved()])
    await viewers.load(events)
    hub.restoreEvents(events, saveEvents)
    hub.restoreRemoved(removed, saveRemoved)
    await chatLog.init()
    hub.record(chatLog)
  }
  const sbLog = new SbLog(() => store.settings.sbKeepLogs)
  if (!demo) await sbLog.init()

  let twitch: TwitchConnector | null = null
  let kick: KickConnector | null = null
  const connectors = new Map<Platform, Connector>()
  for (const p of PLATFORMS) {
    const ctx = hub.context(p)
    const c: Connector = demo ? new DemoConnector(p, ctx, 20, info.demoHype)
      : p === 'twitch' ? (twitch = new TwitchConnector(ctx))
      : p === 'youtube' ? new YouTubeConnector(ctx)
      : p === 'kick' ? (kick = new KickConnector(ctx))
      : new TikTokConnector(ctx)
    connectors.set(p, c)
    hub.register(c)
  }

  // the demo fakes these, nothing goes out

  const previews = new Previews((id) => twitch?.clipPreview(id) ?? Promise.resolve(null), demo ? demoPreview : undefined)

  // only the picked one starts

  const alerts = {
    streamelements: new StreamElements(hub.alertContext('streamelements')),
    streamlabs: new Streamlabs(hub.alertContext('streamlabs'))
  }

  // BMC runs next to the picked service

  const bmc = new BuyMeACoffee(hub.alertContext('buymeacoffee'), demo)
  void bmc.start().catch(() => {})

  // so does Fourthwall, it's a shop

  const fourthwall = new Fourthwall(hub.alertContext('fourthwall'), demo)
  void fourthwall.start().catch(() => {})
  const startAlerts = async (): Promise<void> => {
    for (const s of ALERT_SOURCES) {
      if (s === store.settings.alertService && !demo) await alerts[s].start().catch(() => {})
      else {
        alerts[s].stop()
        hub.alertContext(s).status({ status: 'off' })
      }
    }
  }

  await onAuthChanged(({ service, loggedIn }) => {
    if (service === 'buymeacoffee' || service === 'fourthwall') {
      if (!loggedIn) (service === 'buymeacoffee' ? bmc : fourthwall).stop()
      return
    }
    if (loggedIn) return
    const c = connectors.get(service as Platform) as { loginEnded?: () => Promise<void> } | undefined
    if (c?.loginEnded) void c.loginEnded()
    else if (service === store.settings.alertService) alerts[service as PickedAlertSource].stop()
  })

  let obsState: ObsState = { status: 'off' } as ObsState
  const sendObs = (s: ObsState): void => {

    // look for the YouTube broadcast right away when it goes live

    ;(connectors.get('youtube') as YouTubeConnector | undefined)?.streamAppIs?.(s.status !== 'connected' || !s.stats ? 'none' : s.stats.stream.active ? 'live' : 'idle')
    if (!demo) sbLog.setLive(!!s.stats?.stream.active)
    obsState = s
    tell(obsListeners, s)
  }

  // only the picked app's link runs

  const links = { obs: new ObsLink(sendObs), streamlabs: new StreamlabsLink(sendObs), meld: new MeldLink(sendObs) }
  const obs = {
    start: (): void => {
      for (const l of Object.values(links)) l.stop()
      ;(links[store.settings.streamApp] ?? links.obs).start()
    },
    stop: (): void => { for (const l of Object.values(links)) l.stop() }
  }

  let sbState: StreamerbotState = { status: 'off', actions: [], commands: [] }
  const sendSb = (s: StreamerbotState): void => { sbState = s; tell(sbListeners, s) }
  const sbRuns = new SbRuns((r) => tell(runListeners, r), (r) => { if (!demo) sbLog.add(r) })
  const sb = new StreamerbotLink(sendSb, sbRuns, (e) => hub.testEvent(e))
  const startSb = (): void => {
    if (!demo) return sb.start()
    sendSb(store.settings.sbEnabled ? DEMO_STREAMERBOT : { status: 'off', actions: [], commands: [] })
    startDemoSbRuns(sbRuns, store.settings.sbEnabled)
  }

  let spState: SpeakerbotState = { status: 'off' }
  const sendSp = (s: SpeakerbotState): void => { spState = s; tell(spListeners, s) }

  // found on another port, so save that one

  const sp = new SpeakerbotLink(sendSp, (port) => { saveSettings({ spPort: port }); log('speakerbot', `port set to ${port}`) })

  // the real one, even in the demo, so people can try the voices

  const startSp = (): void => sp.start()

  // only what just happened, never old events

  const fresh = (x: { ts: number; history?: boolean }): boolean => !x.history && Date.now() - x.ts < 60000
  batchListeners.add((batch) => {
    const st = store.settings
    if (!st.spEnabled || spState.status !== 'connected' || (!st.spReadChat && !st.spReadEvents)) return
    if (st.spReadChat) {
      for (const m of batch.messages) {

        // you know what you wrote yourself

        if (m.event || m.divider || m.held || m.deleted || m.flag || m.author.isBroadcaster || !fresh(m)) continue
        if (!['chat', 'action', 'announcement', 'highlight'].includes(m.kind)) continue
        const said = speakable(m.parts)

        // nobody wants to hear bot commands

        if (!said || said.startsWith('!')) continue
        void sp.speak(`${m.author.name}: ${said}`)
      }
    }
    if (st.spReadEvents) {
      for (const e of batch.events) {

        // no ads, polls or moderation

        if (!fresh(e) || !SPOKEN_EVENTS.includes(e.type)) continue
        const line = [e.actor, e.text, e.subject].filter(Boolean).join(' ') + (e.amount ? `, ${e.amount}` : '')
        void sp.speak(e.message ? `${line}. ${e.message}` : line)
      }
    }
  })

  let update: UpdateState = await invoke<UpdateState>('update_state').catch(() => ({ status: 'idle' } as UpdateState))
  let panels = await invoke<PanelStates>('panel_states').catch(() => NO_PANELS)
  await listen<UpdateState>('update:state', (e) => { update = e.payload; tell(updateListeners, e.payload) })
  await listen<{ platform: PanelSite; state: PanelState }>('panel:state', (e) => { panels = { ...panels, [e.payload.platform]: e.payload.state }; tell(panelListeners, panels) })
  let secrets = await core.secretState()
  const builtIn = await core.builtInLogins()

  const applyOpacity = (): Promise<void> => invoke('window_opacity', { value: store.settings.windowOpacity })
  const applyWobble = (): Promise<void> => invoke('window_wobble', { enabled: store.settings.windowWobble, intensity: store.settings.wobbleIntensity })
  const applyCorners = (): Promise<void> => invoke('window_corners', { level: windowCorner(store.settings.cornerRounding).level })
  const applyOnTop = (): Promise<void> => invoke('window_on_top', { enabled: store.settings.alwaysOnTop })
  const saveSettings = (patch: Partial<Settings>): Settings => {
    const next = store.saveSettings(patch)
    tell(settingsListeners, next)
    return next
  }

  // YouTube's 30 days, for apps that never close

  if (!demo) {
    const tidyYoutube = async (): Promise<void> => {
      hub.expireYoutube()
      const change = await refreshMarks(store.settings, connectors.get('youtube') as YouTubeConnector)
      if (change) saveSettings(change(store.settings))
    }

    // connected by then

    setTimeout(() => void tidyYoutube(), 60_000)
    setInterval(() => void tidyYoutube(), 24 * 60 * 60 * 1000)
  }

  // Save everything before quitting. Rust ends the app after a few seconds anyway.

  let quitting: Promise<void> | null = null
  const quit = (): Promise<void> => (quitting ??= (async () => {
    log('app', 'closing')
    await invoke('app_quitting').catch(() => {})
    const step = (name: string, run: () => void): void => {
      try { run() } catch (err) { log('app', `closing: ${name} failed: ${String(err)}`) }
    }
    step('chat history', () => chatLog.flush())
    step('viewers', () => viewers.flush())
    for (const s of ALERT_SOURCES) step(s, () => alerts[s].stop())
    step('buymeacoffee', () => bmc.stop())
    step('fourthwall', () => fourthwall.stop())
    step('obs', () => obs.stop())
    step('streamerbot', () => { sb.stop(); sbLog.flush() })
    step('speakerbot', () => sp.stop())
    await Promise.race([hub.stopAll().catch(() => {}), new Promise((r) => setTimeout(r, 1500))])
    await invoke('app_exit')
  })())
  const closeAsked = async (): Promise<void> => {
    const action = store.settings.closeAction
    log('app', `close requested (${action})`)
    try {
      if (action === 'exit') return await quit()
      if (action === 'tray') return await invoke('window_to_tray')
      window.dispatchEvent(new CustomEvent(CLOSE_ASK_EVENT))
    } catch (err) {
      log('app', `closing failed: ${String(err)}`)
      if (action !== 'tray') void quit()
    }
  }
  await listen('app:close-requested', () => void closeAsked())
  await listen('app:quit', () => void quit())

  // a second launch resets the opacity, in case the window is too faded to find

  await listen('app:second-instance', () => { saveSettings({ windowOpacity: 1 }); void applyOpacity() })

  const win = getCurrentWindow()
  const restart = async (p: Platform): Promise<void> => {
    await hub.get(p).stop()
    await hub.get(p).start()
  }

  const api: NnfApi = {
    bootstrap: async (): Promise<Bootstrap> => ({
      settings: store.settings,
      secrets: await core.secretState().catch(() => secrets),
      ...hub.snapshot(),
      demo,
      builtInYoutube: builtIn.youtube,
      dataDir: info.dataDir,
      version: info.version,
      store: !!info.store,
      update,
      obs: obsState,
      streamerbot: sbState,
      sbRuns: sbRuns.list(),
      speakerbot: spState,
      panels
    }),
    onBatch: on(batchListeners),
    onSettings: on(settingsListeners),
    onObs: on(obsListeners),
    onStreamerbot: on(sbListeners),
    onSbRuns: on(runListeners),
    onSpeakerbot: on(spListeners),
    onUpdate: on(updateListeners),
    onPanels: on(panelListeners),
    send: (targets, text, replyTo) => hub.send(targets, text, replyTo),
    moderate: (p, req) => hub.moderate(p, req),
    automod: (id, allow) => hub.automod(String(id ?? ''), allow === true),
    emotes: (p) => hub.get(p).emotes(),
    actions: (p) => hub.get(p).actions(),
    runAction: (p, id, args) => hub.runAction(p, id, args),
    login: (p) => hub.get(p).login(),
    logout: async (p) => {
      await hub.get(p).logout()

      // YouTube wants everything gone after a logout

      if (p === 'youtube' && !demo) {
        hub.forget(p)
        chatLog.forget(p)
        saveSettings({ ...withoutYoutube(store.settings), youtubeMarksAt: 0 })
      }
    },
    reconnect: (p) => restart(p),
    saveSettings: async (patch) => {
      const before = store.settings
      const next = saveSettings(patch)
      if (patch.windowOpacity !== undefined) await applyOpacity()
      if (patch.windowWobble !== undefined || patch.wobbleIntensity !== undefined) await applyWobble()
      if (patch.cornerRounding !== undefined) await applyCorners()
      if (patch.alwaysOnTop !== undefined) await applyOnTop()
      if (patch.emoteProviders) await hub.refreshEmotes()
      if (patch.keepChatHistory === false && !demo) { chatLog.clear(); viewers.forgetBadges() }
      if (patch.sbKeepLogs === false && !demo) sbLog.clear()
      if (!demo && (before.obsEnabled !== next.obsEnabled || before.obsPort !== next.obsPort || before.streamApp !== next.streamApp || before.slPort !== next.slPort || before.meldPort !== next.meldPort)) obs.start()
      if (before.sbEnabled !== next.sbEnabled || before.sbPort !== next.sbPort) startSb()
      if (before.spEnabled !== next.spEnabled || before.spPort !== next.spPort) startSp()
      if (before.alertService !== next.alertService) await startAlerts()
      return next
    },
    removeEvents: async (ids) => hub.removeEvents(Array.isArray(ids) ? ids : []),
    users: (p) => hub.users(p),
    stats: (p) => hub.stats(p),
    userCard: (p, u) => hub.userCard(p, { id: String(u?.id ?? ''), name: String(u?.name ?? ''), login: u?.login, color: u?.color }),
    twitchCommand: (text) => hub.twitchCommand(String(text ?? '')),
    linkPreview: (url) => previews.get(String(url ?? '')),
    history: {
      sessions: async () => (demo ? demoHistory.sessions() : chatLog.sessions()),
      load: async (id) => (demo ? demoHistory.load(id) : chatLog.load(String(id))),
      clear: async () => {
        hub.clearMessages()
        viewers.forgetBadges()
        if (demo) demoHistory.clear()
        else chatLog.clear()
      }
    },
    alerts: {
      login: async (source) => {
        if (source === 'buymeacoffee') throw new Error('Paste your Buy Me a Coffee token to connect.')
        if (source === 'fourthwall') {
          if (demo) throw new Error('Not available in demo mode.')
          return await fourthwall.login()
        }
        if (!ALERT_SOURCES.includes(source) || demo) throw new Error('Not available yet.')
        await alerts[source].login()
      },
      logout: async (source) => {
        if (source === 'buymeacoffee') bmc.logout()
        else if (source === 'fourthwall') fourthwall.logout()
        else if (ALERT_SOURCES.includes(source)) alerts[source].logout()
      },
      reconnect: async (source) => {
        if (source === 'buymeacoffee') await bmc.start()
        else if (source === 'fourthwall') await fourthwall.start()
        else if (ALERT_SOURCES.includes(source) && !demo) await alerts[source].start()
      },
      connect: async (source, token) => {
        if (source !== 'buymeacoffee') throw new Error('This service logs in through the browser.')
        if (demo) throw new Error('Not available in demo mode.')
        await bmc.connect(String(token ?? ''))
      }
    },
    tiktok: {
      connect: async (username, key) => {
        if (demo) throw new Error('Not available in demo mode.')
        const room = await core.tiktokRoom(String(username ?? ''))
        if (typeof key === 'string' && key.trim()) await core.tiktokKey(key.trim())
        secrets = await core.secretState()
        if (!secrets.tiktokKey) throw new Error('Paste your free Euler Stream key too. TikTok chat can only be read with one.')
        saveSettings({ tiktokUsername: room.handle })
        await restart('tiktok')
        return secrets
      },
      disconnect: async () => {
        await hub.get('tiktok').logout()
        await core.tiktokKey(null).catch(() => null)
        saveSettings({ tiktokUsername: '' })
        secrets = await core.secretState()
        return secrets
      }
    },
    openExternal: async (url) => { await core.openUrl(url) },
    diagnostics: async () => {
      const { statuses, integrations } = hub.snapshot()
      return report({
        ...(await core.diagnosticsInfo()),
        version: info.version,
        store: !!info.store,
        demo,
        upMinutes: Math.round(performance.now() / 60_000),
        settings: store.settings,
        defaults: DEFAULT_SETTINGS,
        statuses,
        integrations,
        apps: [
          { name: store.settings.streamApp, status: obsState.status, detail: obsState.detail, version: obsState.stats?.version },
          { name: 'streamerbot', status: sbState.status, detail: sbState.detail, version: sbState.version },
          { name: 'speakerbot', status: spState.status, detail: spState.detail, version: spState.version }
        ]
      })
    },
    reset: async () => {
      log('app', 'reset asked')

      // the demo has no logins, and the real ones aren't its business

      if (!demo) {
        for (const s of ALERT_SOURCES) alerts[s].stop()
        bmc.stop()
        fourthwall.stop()
        obs.stop()
        sb.stop()
        sp.stop()
        sbLog.flush()
        viewers.flush()
        hub.forget('youtube')
        chatLog.forget('youtube')
        chatLog.flush()
        await hub.stopAll()
        await core.resetLogins()
        for (const f of ['bmc-state.json', 'fourthwall-state.json']) await core.removeFile(f).catch(() => {})
      }
      localStorage.clear()
      store.settings = { ...DEFAULT_SETTINGS }
      await core.writeFile('settings.json', JSON.stringify(store.settings, null, 2))
      location.reload()
    },
    showPanel: async (site: PanelSite, bounds: PanelBounds) => {
      if (demo) return { ok: false, message: 'The demo has no logins. In the real app your rewards show up here.' }
      return invoke('panel_show', { platform: site, bounds, channel: (site === 'kick' ? kick : twitch)?.channelLogin() ?? null })
    },
    hidePanel: () => invoke('panel_hide'),
    findReward: (site: PanelSite, text: string) => invoke('panel_find', { platform: site, text }),
    reloadPanel: (site: PanelSite) => invoke('panel_reload', { platform: site }),
    obs: {
      setPassword: async (password) => {
        const state = await core.saveSecret('obsPassword', typeof password === 'string' && password ? password : null)
        if (!demo) obs.start()
        return state
      },
      setStreamlabsToken: async (token) => {
        const state = await core.saveSecret('slToken', typeof token === 'string' && token ? token : null)
        if (!demo) obs.start()
        return state
      },
      reconnect: async () => { if (!demo) obs.start() }
    },
    streamerbot: {
      setPassword: async (password) => {
        const state = await core.saveSecret('sbPassword', typeof password === 'string' && password ? password : null)
        startSb()
        return state
      },
      reconnect: async () => startSb(),
      run: async (id, input) => {
        if (!demo) return sb.runAction(String(id ?? ''), typeof input === 'string' ? input : undefined)
        const action = DEMO_STREAMERBOT.actions.find((a) => a.id === id)
        if (action) demoSbRun(sbRuns, action, typeof input === 'string' ? input : undefined)
        return action ? { ok: true, message: `Ran "${action.name}" in Streamer.bot.` } : { ok: false, message: 'That action is no longer in Streamer.bot.' }
      },
      clearRuns: async () => sbRuns.clear(),
      openLogs: async () => {
        sbLog.flush()
        await core.openSbLogs()
      }
    },
    speakerbot: {
      reconnect: async () => startSp(),
      speak: async (text, voice) => sp.speak(String(text ?? ''), typeof voice === 'string' ? voice : undefined),
      control: async (what) => sp.control(what)
    },
    updates: {
      check: () => invoke<UpdateState>('update_check', { manual: true }),
      download: () => invoke('update_download'),
      install: () => invoke('update_install'),
      openPage: () => invoke('update_open_page')
    },
    window: (action) => {
      if (action === 'minimize') void win.minimize()
      else if (action === 'maximize') void win.toggleMaximize()

      // same way as Alt+F4

      else void invoke('window_close').catch(() => closeAsked())
    }
  }
  ;(window as unknown as { nnfClose: unknown }).nnfClose = {
    tray: (remember: boolean) => { if (remember) saveSettings({ closeAction: 'tray' }); void invoke('window_to_tray') },
    exit: (remember: boolean) => { if (remember) saveSettings({ closeAction: 'exit' }); void quit() }
  }
  window.nnf = api

  await applyOpacity().catch(() => {})
  await applyWobble().catch(() => {})
  await applyCorners().catch(() => {})
  await applyOnTop().catch(() => {})
  if (demo) startDemoObs(sendObs)
  else obs.start()
  startSb()
  startSp()

  // the Store updates its own copy

  if (!demo && !info.store) void invoke('update_start').catch(() => {})
  log('app', `started ${info.version}${demo ? ' in demo mode' : ''}`)
  void Promise.all([hub.startAll(), startAlerts()])
}
