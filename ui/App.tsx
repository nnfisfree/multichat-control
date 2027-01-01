import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState, type JSX, type MouseEvent, useMemo } from 'react'
import { PLATFORMS, windowCorner, type ActionResult, type ChatMessage, type PanelSite, type Platform, type UserEntry } from '../shared/types'
import { ActionDeck } from './components/ActionDeck'
import { ChatList } from './components/ChatList'
import { SearchBar, SearchResults, useChatSearch } from './components/ChatSearch'
import { Composer, type Pop } from './components/Composer'
import { ContextMenu } from './components/ContextMenu'
import { QuickMenu } from './components/QuickMenu'
import { EmotePicker } from './components/EmotePicker'
import { EventsDrawer } from './components/EventsDrawer'
import { EventPopups } from './components/EventPopups'
import { UsersDrawer } from './components/UsersDrawer'
import { UserCardPanel } from './components/UserCard'
import { ClosePrompt } from './components/ClosePrompt'
import { YoutubeNotice } from './components/YoutubeNotice'
import { WhatsNew } from './components/WhatsNew'
import { Welcome } from './components/Welcome'
import { ObsTip } from './components/ObsTip'
import { PinnedBar } from './components/PinnedBar'
import { RaidBar } from './components/RaidBar'
import { SharedChatBar } from './components/SharedChatBar'
import { HypeBanner } from './components/HypeBanner'
import { PinataBanner } from './components/PinataBanner'
import { ResizeEdges } from './components/ResizeEdges'
import { Celebrations } from './components/Celebrations'
import { RewardsPanel } from './components/RewardsPanel'
import { Settings, type SettingsFocus } from './components/Settings'
import { Tabs, type Tab } from './components/Tabs'
import { TitleBar } from './components/TitleBar'
import { TopTools } from './components/TopTools'
import { UpdateBanner } from './components/UpdateBanner'
import { applySkin } from './styles/skins'
import { SkinEffects } from './components/SkinEffects'
import { jumpTo, setEventsOpen, updateSettings, useFiltered, useInit, useStore } from './lib/store'

export function App(): JSX.Element {
  useInit()
  const ready = useStore((s) => s.ready)
  const edgeLight = useStore((s) => s.settings?.edgeLight ?? false)
  useEffect(() => { document.documentElement.classList.toggle('no-edge-light', !edgeLight) }, [edgeLight])

  // --round scales every corner, --win-r is the window's own from Windows

  const rounding = useStore((s) => s.settings?.cornerRounding ?? 0)
  useEffect(() => {
    const root = document.documentElement
    const corner = windowCorner(rounding)
    root.style.setProperty('--round', String(Math.min(100, Math.max(0, rounding)) / 100))
    root.style.setProperty('--win-r', `${corner.px}px`)
    root.classList.toggle('round-window', corner.px > 0)
  }, [rounding])
  return (
    <>
      {ready ? <Main /> : <div className="app"><TitleBar demo={false} /></div>}
      {edgeLight && <div className="edge-comet" aria-hidden="true"><i /></div>}
      <ResizeEdges />
    </>
  )
}

function Main(): JSX.Element {
  const boot = useStore((s) => s.boot!)
  const settings = useStore((s) => s.settings!)
  const messages = useStore((s) => s.messages)
  useEffect(() => applySkin(settings.theme), [settings.theme])

  // Frames only run in a visible window, so it's shown cloaked first. See window.rs.

  useEffect(() => {
    const t = setTimeout(() => {
      void invoke('app_ready').then(() => requestAnimationFrame(() => requestAnimationFrame(() => void invoke('app_painted').catch(() => {}))), () => {})
    }, 0)
    return () => clearTimeout(t)
  }, [])
  const [tab, setTab] = useState<Tab>('all')
  const [events, setEvents] = useState(false)
  const [users, setUsers] = useState(false)
  const [card, setCard] = useState<{ platform: Platform; user: UserEntry; x: number; y: number } | null>(null)
  const [pop, setPop] = useState<Pop>(null)
  const [rewardsSite, setRewardsSite] = useState<PanelSite | null>(null)
  useEffect(() => { if (pop !== 'rewards') setRewardsSite(null) }, [pop])

  // never opens on its own, the welcome card does the setup

  const [settingsOpen, setSettingsOpen] = useState<boolean | SettingsFocus>(false)
  const [menu, setMenu] = useState<{ x: number; y: number; m: ChatMessage; userOnly?: boolean } | null>(null)
  const [quick, setQuick] = useState<{ m: ChatMessage; anchor: DOMRect } | null>(null)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [insert, setInsert] = useState<{ text: string; n: number } | null>(null)
  const [toast, setToast] = useState<ActionResult | null>(null)
  const history = useStore((s) => s.history)
  const all = useMemo(() => (history.length ? [...history, ...messages] : messages), [history, messages])
  const shown = useFiltered(all, tab, settings)

  // the results take the place of chat

  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchPlatforms, setSearchPlatforms] = useState<Set<Platform>>(() => new Set(PLATFORMS))
  const [searchFocus, setSearchFocus] = useState(0)
  const search = useChatSearch(searchOpen, query, searchPlatforms, settings)
  const searching = searchOpen && query.trim() !== ''
  const present = useMemo(() => PLATFORMS.filter((p) => search.all?.some((h) => h.m.platform === p)), [search.all])
  const openSearch = useCallback(() => {
    setSearchOpen(true)
    setSearchFocus((n) => n + 1)
  }, [])
  const closeSearch = useCallback(() => {
    setSearchOpen(false)
    setQuery('')
    setSearchPlatforms(new Set(PLATFORMS))
  }, [])
  const pickResult = useCallback((m: ChatMessage) => {
    closeSearch()
    if (tab !== 'all' && tab !== m.platform) setTab('all')
    void jumpTo(m.id).then((ok) => { if (!ok) setToast({ ok: false, message: "That message isn't in chat any more." }) })
  }, [tab, closeSearch])

  // so other parts can jump to a Settings section

  useEffect(() => {
    const open = (e: Event): void => setSettingsOpen((e as CustomEvent<SettingsFocus>).detail ?? true)
    window.addEventListener('nnf:open-settings', open)
    return () => window.removeEventListener('nnf:open-settings', open)
  }, [])

  // click a platform icon in chat to open its tab

  useEffect(() => {
    const open = (e: Event): void => { closeSearch(); setTab((e as CustomEvent<Platform>).detail) }
    window.addEventListener('nnf:open-tab', open)
    return () => window.removeEventListener('nnf:open-tab', open)
  }, [closeSearch])

  const openEvents = useCallback((open: boolean) => {
    setEvents(open)
    setEventsOpen(open)
    if (open) { setPop(null); setUsers(false) }
  }, [])
  const openUsers = useCallback((open: boolean) => {
    setUsers(open)
    if (open) { setPop(null); setEvents(false); setEventsOpen(false) }
  }, [])

  // same menu as in chat

  const onUser = useCallback((e: MouseEvent, platform: Platform, u: UserEntry, broadcaster: boolean) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ x: e.clientX, y: e.clientY, userOnly: true, m: { id: `user-${u.id}`, platform, ts: 0, kind: 'chat', parts: [], author: { id: u.id, name: u.name, login: u.login, badges: [], isBroadcaster: broadcaster } } })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'o') {
        void updateSettings({ windowOpacity: 1 })
        return
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openSearch()
        return
      }
      if (e.key !== 'Escape') return
      if (menu) setMenu(null)
      else if (card) setCard(null)
      else if (pop) setPop(null)
      else if (events) openEvents(false)
      else if (users) openUsers(false)
      else if (searchOpen) closeSearch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [events, users, menu, card, pop, openEvents, openUsers, searchOpen, openSearch, closeSearch])

  // The button that opened it closes it itself, so skip that one.

  useEffect(() => {
    if (!pop && !card) return
    const outside = (e: globalThis.MouseEvent): void => {
      const t = e.target
      if (t instanceof Element && t.closest('.popover, [data-pop-toggle]')) return
      setPop(null)
      setCard(null)
    }
    window.addEventListener('mousedown', outside)
    return () => window.removeEventListener('mousedown', outside)
  }, [pop, card])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.ok ? 2500 : 7000)
    return () => clearTimeout(t)
  }, [toast])

  const openCard = useCallback((m: ChatMessage, x: number, y: number) => {
    setMenu(null)
    setCard({ platform: m.platform, x, y, user: { id: m.author.id, name: m.author.name, login: m.author.login, color: m.author.color } })
  }, [])

  // left-click on a name opens the card, right-click the mod menu

  const onMenu = useCallback((e: MouseEvent, m: ChatMessage) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'click' && m.author.id) return openCard(m, e.clientX, e.clientY)
    setMenu({ x: e.clientX, y: e.clientY, m })
  }, [openCard])

  const closeMenu = useCallback(() => setMenu(null), [])
  const onQuick = useCallback((m: ChatMessage, anchor: DOMRect) => {
    setMenu(null)
    setQuick((q) => (q?.m.id === m.id ? null : { m, anchor }))
  }, [])
  const closeQuick = useCallback(() => setQuick(null), [])

  return (
    <div className="app" style={{ '--chat-scale': settings.fontScale, '--ui-font': `"${settings.uiFont}"`, '--chat-font': `"${settings.chatFont}"` } as React.CSSProperties}>
      <SkinEffects />

      {/* the title bar still works over Settings, so close Settings first */}

      <TitleBar demo={boot.demo} tools={<TopTools searchOpen={searchOpen && !settingsOpen} usersOpen={users && !settingsOpen} settingsOpen={!!settingsOpen}
        onSearch={() => { if (settingsOpen) { setSettingsOpen(false); openSearch() } else if (searchOpen) closeSearch(); else openSearch() }}
        onUsers={() => { openUsers(settingsOpen ? true : !users); setSettingsOpen(false) }} onSettings={() => setSettingsOpen(!settingsOpen)} />} />
      <UpdateBanner />
      <div className="shell">
        <Tabs tab={tab} eventsOpen={events} onTab={(t) => { setTab(t); openEvents(false); openUsers(false) }} onEvents={() => openEvents(!events)} />
        <main className="stage">
          {searchOpen && <SearchBar query={query} setQuery={setQuery} platforms={searchPlatforms} setPlatforms={setSearchPlatforms} present={present}
            count={searching && search.all ? search.total : null} focusKey={searchFocus} onClose={closeSearch} />}
          {(tab === 'all' || tab === 'twitch') && <RaidBar />}
          <PinataBanner tab={tab} />
          <HypeBanner tab={tab} />

          {/* theme.css hides it while one of those three shows */}

          <SharedChatBar tab={tab} />
          {(tab === 'all' || tab === 'twitch') && <PinnedBar />}

          {/* in here, so pop-ups stay below the bars */}

          <div className="chat-area">
            <Welcome onSettings={() => setSettingsOpen({ cat: 'connections' })} />
            {searching && <SearchResults hits={search.hits} total={search.total} loading={!search.all} query={query} showTime={settings.showTimestamps} onPick={pickResult} />}
            <ChatList key={tab} hidden={searching} messages={shown} showPlatform={tab === 'all'} showTime={settings.showTimestamps} onMenu={onMenu} onReply={setReplyTo} onQuick={onQuick} quickId={quick?.m.id} />
            <EventPopups covered={events || users || !!pop || !!settingsOpen || searching} />
          </div>

          {/* over the chat, under the bars and pop-ups */}

          <Celebrations twitchVisible={tab === 'all' || tab === 'twitch'} covered={!!settingsOpen} />
          <EventsDrawer open={events} onClose={() => openEvents(false)} />
          <UsersDrawer open={users} onClose={() => openUsers(false)} onUser={onUser} onCard={(platform, u, x, y) => setCard({ platform, user: u, x, y })} />
          {toast && <div className={toast.ok ? 'toast good' : 'toast bad'} role="status">{toast.message ?? (toast.ok ? 'Done.' : 'Failed.')}</div>}
        </main>
        <Composer tab={tab} pop={pop} setPop={(p) => { setPop(p); if (p) { openEvents(false); openUsers(false) } }} replyTo={replyTo} clearReply={() => setReplyTo(null)} insert={insert} onObsSettings={() => setSettingsOpen({ cat: 'connections', target: 'obs-settings' })} onOpenUser={(u) => setCard({ platform: 'twitch', user: u, x: window.innerWidth / 2 - 210, y: 120 })} />
        {pop === 'emotes' && <EmotePicker scope={replyTo?.platform ?? tab} onPick={(text) => setInsert({ text, n: (insert?.n ?? 0) + 1 })} onClose={() => setPop(null)} />}
        {pop === 'actions' && <ActionDeck scope={tab} onClose={() => setPop(null)} onRewards={(site) => { setRewardsSite(site); setPop('rewards') }} />}
        {pop === 'rewards' && <RewardsPanel scope={rewardsSite ?? tab} onClose={() => setPop(null)} />}
      </div>
      {menu && <ContextMenu {...menu} onClose={closeMenu} onReply={setReplyTo} onResult={setToast} onCard={menu.m.author.id ? (m) => openCard(m, menu.x, menu.y) : undefined} />}
      {quick && <QuickMenu {...quick} onClose={closeQuick} onResult={setToast} onCard={openCard} />}
      {card && <UserCardPanel platform={card.platform} user={card.user} x={card.x} y={card.y} onClose={() => setCard(null)} onReply={setReplyTo} onResult={setToast} />}
      {settingsOpen && <Settings focus={typeof settingsOpen === 'object' ? settingsOpen : undefined} onClose={() => setSettingsOpen(false)} />}

      {/* one thing at a time for new users */}

      {!settingsOpen && !boot.demo && settings.setupDismissed && <WhatsNew onSettings={(f) => setSettingsOpen(f)} onCommands={() => setPop('commands')} />}
      {!settingsOpen && !boot.demo && settings.setupDismissed && <ObsTip onSetup={() => setSettingsOpen({ cat: 'connections', target: 'obs-settings' })} />}
      <ClosePrompt />
      <YoutubeNotice />
    </div>
  )
}
