import { useEffect, useRef, useState, type JSX, type MouseEvent, type ReactNode } from 'react'
import { ALERT_SOURCE_LABEL, BMC_TOKEN_URL, EULER_KEY_URL, PLATFORM_LABEL, type CloseAction, type IntegrationState, type Platform, STREAM_APPS, type StreamApp } from '../../shared/types'
import { BmcLogo, FourthwallLogo, Icon, PlatformIcon, StreamAppLogo, SpeakerbotLogo, StreamElementsLogo, StreamerbotLogo, StreamlabsLogo } from './Icons'
import { getState, setSecrets, updateSettings, useStore } from '../lib/store'
import { makeBackup, openFile, readBackup, saveFile, type ReadBackup } from '../lib/backup'
import { login as startLogin } from '../lib/login'
import { About } from './About'
import { VerifiedBadge, YoutubeTerms } from './YoutubeNotice'
import { ChatSettings, EVENT_TARGETS, EventsSettings, useLinkedSources, useTiktokReady } from './ChatSettings'
import { changedCount, searchSettings, type Category } from './settingsSearch'
import { Row, Toggle } from './SettingsParts'
import { statusText } from './Tabs'
import { EFFECT_MOTION, SKINS, skinById } from '../styles/skins'

/** Platforms with a real login. TikTok is read by username instead, see TikTokAccount. */
type LoginPlatform = Exclude<Platform, 'tiktok'>

/** Arrow at the end of an account row that opens or closes its extra settings. */
function MoreButton({ open, onClick }: { open: boolean; onClick(): void }): JSX.Element {
  return (
    <button className="icon-btn acc-more" aria-expanded={open} aria-label={open ? 'Show less' : 'Show more'} title={open ? 'Show less' : 'Show more'} onClick={onClick}>
      <span className={open ? 'chev open' : 'chev'}><Icon.chevron /></span>
    </button>
  )
}

/** Clicking an empty part of an account row toggles it, like its arrow. Buttons and fields keep their own clicks. */
const rowToggle = (toggle: () => void) => (e: MouseEvent): void => {
  if (!(e.target as HTMLElement).closest('button, a, input, label')) toggle()
}

/** One platform's login row, also used by the welcome card in chat (Welcome.tsx). */
export function Account({ platform }: { platform: LoginPlatform }): JSX.Element {
  const st = useStore((s) => s.statuses[platform])
  const [err, setErr] = useState('')
  const live = st?.status === 'connected' || st?.status === 'waiting' || st?.status === 'reconnecting'

  const act = (fn: () => Promise<unknown>) => () => {
    setErr('')
    fn().catch((e) => {
      const text = String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      if (!/cancelled/i.test(text)) setErr(text)
    })
  }
  const login = (): void => {
    if (st?.status === 'needs-setup') setErr(`This copy of the app has no ${PLATFORM_LABEL[platform]} login built in yet.`)
    else act(() => startLogin(platform))()
  }

  return (
    <article className="account">
      <header>
        <span className={`pf ${platform}`}><PlatformIcon platform={platform} size={18} /></span>
        <h3>{PLATFORM_LABEL[platform]}</h3>
        {platform === 'youtube' && <VerifiedBadge short />}
        <span className="state" title={statusText(st)}>{st?.account ? `${st.account} · ` : ''}{statusText(st)}</span>
        <div className="row-btns">
          {live && <button className="btn ghost sm" onClick={act(() => window.nnf.reconnect(platform))}>Reconnect</button>}
          {live
            ? <button className="btn ghost sm" onClick={act(() => window.nnf.logout(platform))}>Log out</button>
            : <button className="btn sm" disabled={st?.status === 'connecting' || (st?.status === 'authorizing' && platform !== 'twitch')} onClick={login}>{st?.status === 'authorizing' && platform === 'twitch' ? 'New code' : 'Log in'}</button>}
        </div>
      </header>
      {st?.device && (
        <div className="notice good">
          Enter code <b className="code">{st.device.code}</b> at{' '}
          <a href={st.device.url} onClick={(e) => { e.preventDefault(); void window.nnf.openExternal(st.device!.url) }}>{st.device.url}</a>
        </div>
      )}
      {platform === 'youtube' && <YoutubeTerms />}
      {err && <div className="notice bad" role="alert">{err}</div>}
    </article>
  )
}

/**
 * TikTok has no login we could use for chat: it's read by @username, and an Euler Stream key (free,
 * the user's own) signs the connection. Read-only for now.
 */
function TikTokAccount({ startOpen }: { startOpen?: boolean }): JSX.Element {
  const settings = useStore((s) => s.settings!)
  const secrets = useStore((s) => s.secrets)
  const demo = useStore((s) => !!s.boot?.demo)
  const st = useStore((s) => s.statuses.tiktok)
  const configured = !!settings.tiktokUsername && secrets.tiktokKey
  // one line until opened, unless the user came here from a "Set up" button
  const [open, setOpen] = useState(!!startOpen)
  const [name, setName] = useState(settings.tiktokUsername ? `@${settings.tiktokUsername}` : '')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const clean = (e: any): string => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setErr('')
    try { await fn() } catch (e) { setErr(clean(e)) } finally { setBusy(false) }
  }
  const save = (): Promise<void> => run(async () => {
    setSecrets(await window.nnf.tiktok.connect(name, key.trim() || undefined))
    setKey('')
    setOpen(false)
  })
  const showForm = open
  const canSave = !!name.trim() && (!!key.trim() || secrets.tiktokKey) && !busy
  return (
    <article className="account tiktok has-more" id="tiktok-settings">
      <header onClick={rowToggle(() => { setErr(''); setOpen(!open) })}>
        <span className="pf tiktok"><PlatformIcon platform="tiktok" size={18} /></span>
        <h3>TikTok <span className="pill-soft" title="TikTok chat and gifts show here; messages can't be sent to TikTok yet">Read-only</span></h3>
        <span className="state" title={statusText(st)}>{configured || demo ? `${st?.account ? `${st.account} · ` : ''}${statusText(st)}` : 'Not set up'}</span>
        <div className="row-btns">
          {configured && <button className="btn ghost sm" disabled={busy} onClick={() => void run(() => window.nnf.reconnect('tiktok'))}>Reconnect</button>}
          {configured && <button className="btn ghost sm" disabled={busy} onClick={() => void run(async () => { setSecrets(await window.nnf.tiktok.disconnect()); setName(''); setOpen(false) })}>Disconnect</button>}
          {!configured && !demo && !open && <button className="btn sm" onClick={() => { setErr(''); setOpen(true) }}>Set up</button>}
          <MoreButton open={open} onClick={() => { setErr(''); setOpen(!open) }} />
        </div>
      </header>
      {showForm && (
        <div className="bmc-connect">
          <ol>
            <li>Type your TikTok username.</li>
            <li>Click <b>Get a free key</b>, sign up at Euler Stream (free) and copy your <b>API key</b>.</li>
            <li>Paste it here and click <b>Connect</b>. The app joins your LIVE by itself whenever you go live.</li>
          </ol>
          <label>TikTok username
            <input spellCheck={false} placeholder="@yourname" value={name} aria-label="TikTok username" disabled={demo}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && canSave) void save() }} />
          </label>
          <label>Euler Stream key {secrets.tiktokKey && <em>(saved)</em>}
            <div className="row-btns">
              <input type="password" autoComplete="off" spellCheck={false} value={key} aria-label="Euler Stream API key" disabled={demo}
                placeholder={secrets.tiktokKey ? 'Saved. Paste a new one to replace it' : 'Paste your API key'}
                onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && canSave) void save() }} />
              <button className="btn ghost sm" onClick={() => void window.nnf.openExternal(EULER_KEY_URL)}>Get a free key</button>
            </div>
          </label>
          <div className="row-btns">
            <button className="btn sm" disabled={!canSave || demo} title={demo ? 'Not available in demo mode' : undefined} onClick={() => void save()}>{busy ? 'Checking…' : 'Connect'}</button>
            <button className="btn ghost sm" disabled={busy} onClick={() => { setOpen(false); setKey(''); setErr('') }}>Cancel</button>
          </div>
          <p className="hint">
            Read-only for now: TikTok chat, gifts, follows and subs show here, and your messages go to the other platforms.
            TikTok has no official chat API, so this uses the same unofficial connection as tools like TikFinity.
            The key stays encrypted on this PC and is only sent to Euler Stream.
          </p>
        </div>
      )}
      {err && <div className="notice bad" role="alert">{err}</div>}
      {!err && st?.detail && st.status !== 'connected' && configured && <div className={st.status === 'needs-setup' || st.status === 'error' ? 'notice bad' : 'notice'} role="status">{st.detail}</div>}
    </article>
  )
}

const ALERT_STATUS: Record<IntegrationState['status'], string> = {
  off: 'Off', 'needs-setup': 'Not set up', 'needs-login': 'Not logged in', authorizing: 'Finish logging in in your browser…',
  connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…', error: 'Needs attention'
}

/** Streamers only use one alert service, so: pick one, log in, done. */
function AlertsPicker(): JSX.Element {
  const choice = useStore((s) => s.settings!.alertService)
  const st = useStore((s) => (choice === 'none' ? undefined : s.integrations[choice]))
  const [err, setErr] = useState('')
  const act = (fn: () => Promise<unknown>) => () => {
    setErr('')
    fn().catch((e) => {
      const text = String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      if (!/cancelled/i.test(text)) setErr(text)
    })
  }
  const live = st?.status === 'connected' || st?.status === 'reconnecting' || st?.status === 'connecting'
  // when the status and buttons drop under the picker, the status starts under the picker
  // instead of hugging the right edge, so both lines share the same left edge
  const headRef = useRef<HTMLElement>(null)
  const [wrapped, setWrapped] = useState(false)
  useEffect(() => {
    const head = headRef.current
    if (!head) return
    const check = (): void => {
      const seg = head.querySelector<HTMLElement>('.seg')
      const state = head.querySelector<HTMLElement>('.state')
      setWrapped(!!seg && !!state && state.offsetTop > seg.offsetTop + seg.offsetHeight / 2)
      // the status gets the buttons' width as room on its left, so its text sits in the box's true middle
      const btns = head.querySelector<HTMLElement>('.row-btns')
      head.style.setProperty('--btns-w', `${btns ? btns.offsetWidth : 0}px`)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(head)
    return () => ro.disconnect()
  }, [choice, st?.status, st?.account])
  return (
    <article className="account alerts">
      <header ref={headRef} className={wrapped ? 'wrapped' : undefined}>
        <div className="seg" role="radiogroup" aria-label="Alert service">
          {(['none', 'streamelements', 'streamlabs'] as const).map((v) => (
            <button key={v} role="radio" aria-checked={choice === v} className={choice === v ? 'on with-logo' : 'with-logo'} onClick={() => { setErr(''); void updateSettings({ alertService: v }) }}>
              {v === 'streamelements' ? <StreamElementsLogo size={15} /> : v === 'streamlabs' ? <StreamlabsLogo size={15} /> : null}
              {v === 'none' ? 'None' : ALERT_SOURCE_LABEL[v]}
            </button>
          ))}
        </div>
        {choice !== 'none' && (
          <>
            <span className="state">{st?.account && st.status === 'connected' ? `${st.account} · ` : ''}{st ? ALERT_STATUS[st.status] : 'Starting…'}</span>
            <div className="row-btns">
              {live && <button className="round-act reconnect" title="Reconnect" aria-label="Reconnect" onClick={act(() => window.nnf.alerts.reconnect(choice))}><Icon.reconnect /></button>}
              {live
                ? <button className="round-act logout" title="Log out" aria-label="Log out" onClick={act(() => window.nnf.alerts.logout(choice))}><Icon.logout /></button>
                : <button className="btn sm" disabled={st?.status === 'authorizing'} onClick={act(() => window.nnf.alerts.login(choice))}>Log in</button>}
            </div>
          </>
        )}
      </header>
      {choice !== 'none' && st?.status === 'authorizing' && (
        <div className="notice" role="status">Log in to your own {ALERT_SOURCE_LABEL[choice]} account in the window that just opened. It closes by itself once your last 30 days and live alerts work.</div>
      )}
      {st?.detail && <div className={st.status === 'error' || st.status === 'needs-login' ? 'notice bad' : 'notice'} role="status">{st.detail}</div>}
      {err && err !== st?.detail && <div className="notice bad" role="alert">{err}</div>}
    </article>
  )
}

/**
 * What Fourthwall brings and what it needs, in full: open before logging in (so nobody is surprised
 * by what the login does or by gift events needing a webhook), folded away afterwards.
 */
function FourthwallHelp(): JSX.Element {
  return (
    <ul className="fw-help-list">
      <li><b>Merch orders</b> show up in chat and Recent events a few seconds after someone buys, with a small picture of what they bought (in the colour they picked), its name, colour and size. Orders with several items list the first three, then the rest by name.</li>
      <li><b>Also included, with nothing to set up:</b> donations, order updates (in production, shipped, delivered, cancelled), memberships (new members, tier changes, memberships ending), newsletter sign-ups, new and changed products, and the thank-yous you send.</li>
      <li><b>Gift purchases and gift draws</b> (Twitch gifting) are the exception: Fourthwall only shares them through a webhook. They show up here if your shop has a webhook that includes them, for example the one Streamer.bot uses. To add or change one: Fourthwall &gt; Settings &gt; For developers &gt; Webhooks, and tick Gift purchase, Gift draw started and Gift draw ended. The same webhook page also has a test button, whose test events show up here as TEST alerts. The app never creates, changes or removes webhooks.</li>
      <li><b>How the login works:</b> Log in opens Fourthwall in a window of this app. Sign in to your shop as its owner. The app takes your shop's API login from Settings &gt; For developers (and creates one there if your shop doesn't have one yet, which only the owner can do), then the window closes by itself. Nothing else in your shop changes, and an API login that other tools already use stays exactly as it is.</li>
      <li><b>Your data stays yours:</b> the API login is stored encrypted on this PC and only ever sent to Fourthwall. Buyers' emails, real names and addresses are never shown, only the name they chose at checkout, or "Someone". The first login lists only the last 30 days, so older orders don't flood your chat.</li>
    </ul>
  )
}

/**
 * Fourthwall logs in like StreamElements and Streamlabs: the streamer signs in to their own shop's
 * dashboard in an app window, which closes by itself once the shop's API login is saved.
 */
function FourthwallRow(): JSX.Element {
  const st = useStore((s) => s.integrations.fourthwall)
  const demo = useStore((s) => !!s.boot?.demo)
  const [err, setErr] = useState('')
  const act = (fn: () => Promise<unknown>) => () => {
    setErr('')
    fn().catch((e) => {
      const text = String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      if (!/cancelled/i.test(text)) setErr(text)
    })
  }
  const live = st?.status === 'connected' || st?.status === 'reconnecting' || st?.status === 'connecting' || st?.status === 'error'
  const status = !st || st.status === 'off' || st.status === 'needs-login' ? 'Not connected' : ALERT_STATUS[st.status]
  return (
    <article className="account fourthwall" id="fourthwall-settings">
      <header>
        <span className="pf"><FourthwallLogo size={18} /></span>
        <h3>Fourthwall</h3>
        <span className="state">{st?.account && st.status === 'connected' ? `${st.account} · ` : ''}{status}</span>
        <div className="row-btns">
          {live && <button className="btn ghost sm" onClick={act(() => window.nnf.alerts.reconnect('fourthwall'))}>Reconnect</button>}
          {live
            ? <button className="btn ghost sm" onClick={act(() => window.nnf.alerts.logout('fourthwall'))}>Log out</button>
            : <button className="btn sm" disabled={demo || st?.status === 'authorizing'} title={demo ? 'Not available in demo mode' : undefined} onClick={act(() => window.nnf.alerts.login('fourthwall'))}>Log in</button>}
        </div>
      </header>
      {st?.status === 'authorizing' && (
        <div className="notice" role="status">Log in to your own Fourthwall account in the window that just opened. It closes by itself once your shop is connected.</div>
      )}
      {st?.detail && <div className={st.status === 'error' || st.status === 'needs-login' ? 'notice bad' : 'notice'} role="status">{st.detail}</div>}
      {err && err !== st?.detail && <div className="notice bad" role="alert">{err}</div>}
      {live
        ? <details className="fw-help"><summary>How Fourthwall works in the app</summary><FourthwallHelp /></details>
        : <div className="fw-help open"><FourthwallHelp /></div>}
    </article>
  )
}

const BMC_STATUS: Partial<Record<IntegrationState['status'], string>> = {
  'needs-login': 'Not connected', authorizing: 'Checking the token…', connecting: 'Connecting…', connected: 'Connected',
  reconnecting: 'Retrying soon…', off: 'Not connected'
}

/**
 * BMC has no login button for apps, so this is the next best thing: one click opens the token page,
 * the streamer pastes the token once, and we test it.
 */
function BmcRow(): JSX.Element {
  const st = useStore((s) => s.integrations.buymeacoffee)
  const demo = useStore((s) => !!s.boot?.demo)
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // 'error': the token was refused a few times but is still saved, so Reconnect can retry it
  const live = st?.status === 'connected' || st?.status === 'reconnecting' || st?.status === 'connecting' || st?.status === 'error'
  const clean = (e: any): string => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  const connect = (): void => {
    setErr('')
    setOpen(true)
    void window.nnf.openExternal(BMC_TOKEN_URL)
  }
  const save = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    try {
      await window.nnf.alerts.connect('buymeacoffee', token)
      setToken('')
      setOpen(false)
    } catch (e) {
      setErr(clean(e))
    } finally {
      setBusy(false)
    }
  }
  const act = (fn: () => Promise<unknown>) => () => { setErr(''); fn().catch((e) => setErr(clean(e))) }
  return (
    <article className="account bmc" id="bmc-settings">
      <header>
        <span className="pf"><BmcLogo size={18} /></span>
        <h3>Buy Me a Coffee</h3>
        <span className="state">{st ? BMC_STATUS[st.status] ?? ALERT_STATUS[st.status] : 'Not connected'}</span>
        <div className="row-btns">
          {live && <button className="btn ghost sm" onClick={act(() => window.nnf.alerts.reconnect('buymeacoffee'))}>Reconnect</button>}
          {live
            ? <button className="btn ghost sm" onClick={act(() => window.nnf.alerts.logout('buymeacoffee'))}>Disconnect</button>
            : !open && <button className="btn sm" disabled={demo} title={demo ? 'Not available in demo mode' : undefined} onClick={connect}>Connect</button>}
        </div>
      </header>
      {open && !live && (
        <div className="bmc-connect">
          <ol>
            <li>Log in on the page that just opened with your Buy Me a Coffee account.</li>
            <li>Click <b>Create new token</b>, name it "MultichatControl" and leave it <b>read only</b>.</li>
            <li>Copy the token and paste it here.</li>
          </ol>
          <div className="row-btns">
            <input type="password" autoComplete="off" spellCheck={false} placeholder="Paste your token" value={token} aria-label="Buy Me a Coffee token"
              onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && token.trim() && !busy) void save() }} />
            <button className="btn sm" disabled={!token.trim() || busy} onClick={() => void save()}>{busy ? 'Checking…' : 'Save'}</button>
            <button className="btn ghost sm" disabled={busy} onClick={() => { setOpen(false); setToken(''); setErr('') }}>Cancel</button>
          </div>
          <p className="hint"><button className="linkish" onClick={() => void window.nnf.openExternal(BMC_TOKEN_URL)}>Open the token page again</button> · The token stays encrypted on this PC and is only sent to Buy Me a Coffee.</p>
        </div>
      )}
      {st?.detail && st.status !== 'connected' && <div className={st.status === 'needs-login' ? 'notice bad' : 'notice'} role="status">{st.detail}</div>}
      {err && err !== st?.detail && <div className="notice bad" role="alert">{err}</div>}
    </article>
  )
}

const APP_SETUP: Record<StreamApp, { steps: ReactNode[]; note?: string }> = {
  obs: {
    steps: [
      <>In OBS (version 28 or newer), open <b>Tools → WebSocket Server Settings</b>.</>,
      <>Tick <b>Enable WebSocket server</b>. Leave the port at 4455 unless you changed it.</>,
      <>If <b>Enable Authentication</b> is ticked, click <b>Show Connect Info</b>, copy the <b>Server Password</b> and paste it below. If it isn't ticked, no password is needed.</>
    ]
  },
  streamlabs: {
    steps: [
      <>In Streamlabs Desktop, open <b>Settings → Mobile</b>.</>,
      <>Under <b>Third Party Connections</b>, turn on <b>Allow third party connections</b>. The connection info shows up below it.</>,
      <>Copy the <b>API Token</b> and paste it below. Leave the port at 59650 unless you changed it.</>
    ],
    note: 'Streamlabs shares CPU, FPS, bitrate and dropped frames, but not memory, disk, render times or the encoder. Keep the token private: it also lets other apps on your network connect to Streamlabs.'
  },
  meld: {
    steps: [
      <>Open Meld Studio. It answers on port 13376 by itself, there's nothing to turn on.</>,
      <>If it doesn't connect, check <b>Settings → Advanced → WebChannel Server</b> in Meld, and that no firewall blocks Meld.</>
    ],
    note: "Meld Studio only shares whether you're live or recording, so you'll see the live timer but no graph, bitrate, FPS or CPU."
  }
}

/** Connection to the streaming app (OBS Studio, Streamlabs Desktop or Meld Studio), for the stream stats under the message box. */
function ObsSettings(): JSX.Element {
  const s = useStore((x) => x.settings!)
  const secrets = useStore((x) => x.secrets)
  const obs = useStore((x) => x.obs)
  const app = s.streamApp ?? 'obs'
  const name = STREAM_APPS[app]
  const saved = app === 'streamlabs' ? secrets.slToken : secrets.obsPassword
  const port = app === 'streamlabs' ? s.slPort : app === 'meld' ? s.meldPort : s.obsPort
  const portKey = app === 'streamlabs' ? 'slPort' : app === 'meld' ? 'meldPort' : 'obsPort'
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  // set right after saving, so the result of that attempt shows under the field
  const [checking, setChecking] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (checking === null) return
    if (obs.status === 'connected') { setResult({ ok: true, text: `Connected to ${name}. Your stats are under the message box.` }); setChecking(null) }
    else if (obs.status === 'error') { setResult({ ok: false, text: obs.detail ?? `${name} refused the connection.` }); setChecking(null) }
  }, [obs.status, obs.detail, checking, name])
  // if the app never answers it's usually closed, or its server is off
  useEffect(() => {
    if (checking === null) return
    const t = setTimeout(() => {
      const why = app === 'obs' ? 'Is OBS open, with Enable WebSocket server ticked?' : app === 'streamlabs' ? 'Is Streamlabs Desktop open, with Allow third party connections turned on (Settings → Mobile)?' : 'Is Meld Studio open?'
      setResult({ ok: false, text: `${name} didn't answer on port ${port}. ${why}` })
      setChecking(null)
    }, 8000)
    return () => clearTimeout(t)
  }, [checking, port, app, name])

  const save = async (value: string): Promise<void> => {
    setResult(null)
    setSecrets(await (app === 'streamlabs' ? window.nnf.obs.setStreamlabsToken(value) : window.nnf.obs.setPassword(value)))
    setPassword('')
    setShow(false)
    setChecking(Date.now())
  }
  const pick = (next: StreamApp): void => {
    if (next === app) return
    setResult(null)
    setPassword('')
    void updateSettings({ streamApp: next })
    if (s.obsEnabled) setChecking(Date.now())
  }
  const state = !s.obsEnabled ? 'Off' : obs.status === 'connected' ? 'Connected' : obs.status === 'error' ? 'Needs attention' : `Waiting for ${name}…`
  const setup = APP_SETUP[app]
  const secretLabel = app === 'streamlabs' ? 'API token' : 'Server password'
  return (
    <div id="obs-settings">
      <Row title="Show Stream Stats" icon={<StreamAppLogo app={app} size={16} />} desc="Bitrate, dropped frames, FPS and CPU from your streaming app, in the row under the message box. Only reads: the app never changes anything there.">
        <Toggle label="Show stream stats" on={s.obsEnabled} onChange={(v) => { void updateSettings({ obsEnabled: v }); if (v) setChecking(Date.now()) }} />
      </Row>
      {s.obsEnabled && <>
        <Row title="Streaming app" desc="The one you go live with.">
          <div className="seg stream-apps" role="radiogroup" aria-label="Streaming app">
            {(Object.keys(STREAM_APPS) as StreamApp[]).map((a) => (
              <button key={a} role="radio" aria-checked={a === app} className={a === app ? 'on' : ''} title={STREAM_APPS[a]} onClick={() => pick(a)}>
                <StreamAppLogo app={a} size={16} /> {a === 'obs' ? 'OBS' : a === 'streamlabs' ? 'SLOBS' : 'Meld'}
              </button>
            ))}
          </div>
        </Row>
        <article className="account obs-setup">
          <header>
            <StreamAppLogo app={app} size={20} />
            <h3>{name}</h3>
            <span className="state">{state}</span>
            {obs.status !== 'off' && <div className="row-btns"><button className="btn ghost sm" onClick={() => { setResult(null); setChecking(Date.now()); void window.nnf.obs.reconnect() }}>Test connection</button></div>}
          </header>
          {result
            ? <div className={result.ok ? 'notice good' : 'notice bad'} role="status">{result.ok ? '✓ ' : '✗ '}{result.text}</div>
            : checking !== null
              ? <div className="notice" role="status">Connecting to {name}…</div>
              : obs.detail && obs.status !== 'connected' && <div className={obs.status === 'error' ? 'notice bad' : 'notice'}>{obs.detail}</div>}
          <details className="advanced" open={obs.status !== 'connected'}>
            <summary>How to connect</summary>
            <ol>{setup.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
            {setup.note && <p className="obs-note">{setup.note}</p>}
            <div className="obs-fields">
              <label>Port
                <input key={app} type="number" min={1} max={65535} defaultValue={port} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== port) { void updateSettings({ [portKey]: v }); setResult(null); setChecking(Date.now()) } }} />
              </label>
              {app !== 'meld' && (
                <label>{secretLabel} {saved ? <em>(saved, encrypted on this PC)</em> : <em>(none saved)</em>}
                  <div className="row-btns">
                    <input type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && password.trim()) void save(password.trim()) }}
                      placeholder={saved ? 'Paste a new one to replace it' : app === 'streamlabs' ? 'Paste the API Token from Streamlabs' : 'Paste the Server Password from OBS'} />
                    <button className="btn ghost sm" type="button" aria-pressed={show} title={show ? `Hide ${secretLabel.toLowerCase()}` : `Show ${secretLabel.toLowerCase()}`} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
                    <button className="btn" disabled={!password.trim()} onClick={() => void save(password.trim())}>Save</button>
                    {saved && <button className="btn ghost" title={app === 'obs' ? 'For OBS without a password' : 'Forget the saved token'} onClick={() => void save('')}>Remove</button>}
                  </div>
                </label>
              )}
            </div>
          </details>
        </article>
      </>}
    </div>
  )
}

/** Streamer.bot WebSocket connection, to list and run its actions. */
function StreamerbotSettings(): JSX.Element {
  const s = useStore((x) => x.settings!)
  const saved = useStore((x) => x.secrets.sbPassword)
  const sb = useStore((x) => x.streamerbot)
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  // set right after a change, so the result of that attempt shows under the field
  const [checking, setChecking] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const count = sb.actions.filter((a) => a.enabled).length

  useEffect(() => {
    if (checking === null) return
    if (sb.status === 'connected') { setResult({ ok: true, text: `Connected to Streamer.bot. ${count} action${count === 1 ? '' : 's'} in the / commands list.` }); setChecking(null) }
    else if (sb.status === 'error') { setResult({ ok: false, text: sb.detail ?? 'Streamer.bot refused the connection.' }); setChecking(null) }
  }, [sb.status, sb.detail, checking, count])
  // same thing for SB: usually closed, or its WebSocket server is stopped
  useEffect(() => {
    if (checking === null) return
    const t = setTimeout(() => {
      setResult({ ok: false, text: `Streamer.bot didn't answer on port ${s.sbPort}. Is it open, with its WebSocket Server started?` })
      setChecking(null)
    }, 8000)
    return () => clearTimeout(t)
  }, [checking, s.sbPort])

  const save = async (value: string): Promise<void> => {
    setResult(null)
    setSecrets(await window.nnf.streamerbot.setPassword(value))
    setPassword('')
    setShow(false)
    setChecking(Date.now())
  }
  const state = !s.sbEnabled ? 'Off' : sb.status === 'connected' ? `Connected · ${count} action${count === 1 ? '' : 's'}` : sb.status === 'error' ? 'Needs attention' : 'Waiting for Streamer.bot…'
  return (
    <div id="streamerbot-settings">
      <Row title="Use Streamer.bot" icon={<StreamerbotLogo size={16} />} desc="Run your Streamer.bot actions from the / commands list, or by typing /sb and the action's name. The list follows what you set up in Streamer.bot. The Streamer.bot logo next to Saved messages shows what's running and what already ran.">
        <Toggle label="Use Streamer.bot" on={s.sbEnabled} onChange={(v) => { void updateSettings({ sbEnabled: v }); if (v) setChecking(Date.now()) }} />
      </Row>
      {s.sbEnabled && (
        <Row title="Save Streamer.bot Actions" desc="Keeps a log of every action from your last 10 streams on this PC, with its variables and steps, for up to 29 days. Turning it off deletes the logs.">
          <div className="row-btns">
            {s.sbKeepLogs && <button className="btn ghost sm" onClick={() => void window.nnf.streamerbot.openLogs()}>Open folder</button>}
            <Toggle label="Save Streamer.bot actions" on={s.sbKeepLogs} onChange={(v) => void updateSettings({ sbKeepLogs: v })} />
          </div>
        </Row>
      )}
      {s.sbEnabled && (
        <article className="account obs-setup">
          <header>
            <StreamerbotLogo size={20} />
            <h3>Streamer.bot</h3>
            <span className="state">{state}</span>
            {sb.status !== 'off' && <div className="row-btns"><button className="btn ghost sm" onClick={() => { setResult(null); setChecking(Date.now()); void window.nnf.streamerbot.reconnect() }}>Test connection</button></div>}
          </header>
          {result
            ? <div className={result.ok ? 'notice good' : 'notice bad'} role="status">{result.ok ? '✓ ' : '✗ '}{result.text}</div>
            : checking !== null
              ? <div className="notice" role="status">Connecting to Streamer.bot…</div>
              : sb.detail && sb.status !== 'connected' && <div className={sb.status === 'error' ? 'notice bad' : 'notice'}>{sb.detail}</div>}
          <details className="advanced" open={sb.status !== 'connected'}>
            <summary>How to connect</summary>
            <ol>
              <li>In Streamer.bot, open <b>Servers/Clients → WebSocket Server</b>.</li>
              <li>Tick <b>Auto Start</b> and click <b>Start Server</b>. Leave the address at 127.0.0.1, the port at 8080 and the endpoint at <b>/</b> unless you changed them.</li>
              <li>If <b>Authentication</b> is turned on there, copy its password and paste it below. If it isn't, no password is needed.</li>
            </ol>
            <div className="obs-fields">
              <label>Port
                <input type="number" min={1} max={65535} defaultValue={s.sbPort} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== s.sbPort) { void updateSettings({ sbPort: v }); setResult(null); setChecking(Date.now()) } }} />
              </label>
              <label>Password {saved ? <em>(saved, encrypted on this PC)</em> : <em>(none saved)</em>}
                <div className="row-btns">
                  <input type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && password.trim()) void save(password.trim()) }}
                    placeholder={saved ? 'Paste a new one to replace it' : 'Only if Authentication is on in Streamer.bot'} />
                  <button className="btn ghost sm" type="button" aria-pressed={show} title={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
                  <button className="btn" disabled={!password.trim()} onClick={() => void save(password.trim())}>Save</button>
                  {saved && <button className="btn ghost" title="For Streamer.bot without a password" onClick={() => void save('')}>Remove</button>}
                </div>
              </label>
            </div>
          </details>
        </article>
      )}
    </div>
  )
}

/** Speaker.bot WebSocket connection, to read text aloud and control its queue. */
function SpeakerbotSettings(): JSX.Element {
  const s = useStore((x) => x.settings!)
  const sp = useStore((x) => x.speakerbot)
  const [voice, setVoice] = useState(s.spVoice)
  // set right after a change, so the result of that attempt shows under the field
  const [checking, setChecking] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => { setVoice(s.spVoice) }, [s.spVoice])
  useEffect(() => {
    if (checking === null) return
    if (sp.status === 'connected') { setResult({ ok: true, text: 'Connected to Speaker.bot. Click Test voice to hear it.' }); setChecking(null) }
    else if (sp.status === 'error') { setResult({ ok: false, text: sp.detail ?? 'Speaker.bot refused the connection.' }); setChecking(null) }
  }, [sp.status, sp.detail, checking])
  // usually closed, or its WebSocket server is stopped
  useEffect(() => {
    if (checking === null) return
    const t = setTimeout(() => {
      setResult({ ok: false, text: "Speaker.bot didn't answer. Is it open, with its WebSocket Server started?" })
      setChecking(null)
    }, 8000)
    return () => clearTimeout(t)
  }, [checking])

  const saveVoice = (): void => { if (voice.trim() !== s.spVoice) void updateSettings({ spVoice: voice.trim() }) }
  const test = async (): Promise<void> => {
    saveVoice()
    const r = await window.nnf.speakerbot.speak('Speaker.bot is connected to MultichatControl.', voice.trim()).catch((e) => ({ ok: false, message: String(e?.message ?? e) }))
    setResult({ ok: r.ok, text: r.ok ? 'Sent. You should hear it in a moment.' : (r.message ?? "Speaker.bot didn't read it.") })
  }
  const state = !s.spEnabled ? 'Off' : sp.status === 'connected' ? 'Connected' : sp.status === 'error' ? 'Needs attention' : 'Waiting for Speaker.bot…'
  return (
    <div id="speakerbot-settings">
      <Row title="Use Speaker.bot" icon={<SpeakerbotLogo size={16} />} desc="Hear chat and events read aloud by Speaker.bot. Type /tts and a message to say it, or use Read aloud on any chat message.">
        <Toggle label="Use Speaker.bot" on={s.spEnabled} onChange={(v) => { void updateSettings({ spEnabled: v }); if (v) setChecking(Date.now()) }} />
      </Row>
      {s.spEnabled && (
        <article className="account obs-setup">
          <header>
            <SpeakerbotLogo size={20} />
            <h3>Speaker.bot</h3>
            <span className="state">{state}</span>
            <div className="row-btns">
              {sp.status === 'connected' && <button className="btn ghost sm" onClick={() => void test()}>Test voice</button>}
              {sp.status !== 'off' && <button className="btn ghost sm" onClick={() => { setResult(null); setChecking(Date.now()); void window.nnf.speakerbot.reconnect() }}>Test connection</button>}
            </div>
          </header>
          {result
            ? <div className={result.ok ? 'notice good' : 'notice bad'} role="status">{result.ok ? '✓ ' : '✗ '}{result.text}</div>
            : checking !== null
              ? <div className="notice" role="status">Connecting to Speaker.bot…</div>
              : sp.detail && sp.status !== 'connected' && <div className={sp.status === 'error' ? 'notice bad' : 'notice'}>{sp.detail}</div>}
          <Row title="Read chat aloud" desc="Every new message as it arrives. Not past streams, held messages or ! commands. Leave it off if Speaker.bot already reads your chat itself, or you'll hear everything twice.">
            <Toggle label="Read chat aloud" on={s.spReadChat} onChange={(v) => void updateSettings({ spReadChat: v })} />
          </Row>
          <Row title="Read events aloud" desc="Follows, subs, gifts, Bits, tips, raids and redemptions, with the supporter's message. Leave it off if Speaker.bot already reads your events itself.">
            <Toggle label="Read events aloud" on={s.spReadEvents} onChange={(v) => void updateSettings({ spReadEvents: v })} />
          </Row>
          <Row title="Bad word filter" desc="Pass everything we send through Speaker.bot's own bad word filter.">
            <Toggle label="Bad word filter" on={s.spBadWords} onChange={(v) => void updateSettings({ spBadWords: v })} />
          </Row>
          <div className="obs-fields">
            <label>Voice <em>(a voice alias from Speaker.bot, empty for its default)</em>
              <input type="text" autoComplete="off" spellCheck={false} value={voice} placeholder="e.g. EventVoice" maxLength={80}
                onChange={(e) => setVoice(e.target.value)} onBlur={saveVoice} onKeyDown={(e) => { if (e.key === 'Enter') saveVoice() }} />
            </label>
          </div>
          <details className="advanced" open={sp.status !== 'connected'}>
            <summary>How to connect</summary>
            <ol>
              <li>In Speaker.bot, open <b>Settings → WebSocket Server</b>.</li>
              <li>Tick <b>Auto Start</b> and click <b>Start Server</b>. Leave the address at 127.0.0.1 and the endpoint at <b>/</b>. The app finds Speaker.bot on its usual port by itself; set the port below only if you changed it there.</li>
              <li>No voice alias yet? In <b>Settings → Voice Aliases</b>, type a name and click <b>Add</b>. Select it, pick a voice at the bottom, and click the <b>Add</b> next to <b>Default</b>. Without that last step the alias stays empty and another voice speaks.</li>
              <li>In <b>Settings → General</b>, tick <b>Enabled</b> and choose your <b>Default Voice Alias</b>. Check the <b>Audio Output Device</b> there if you hear nothing.</li>
              <li>For <b>Voice</b> here, type the alias name exactly as in Speaker.bot, or leave it empty for the default one.</li>
            </ol>
            <div className="obs-fields">
              <label>Port
                <input key={s.spPort} type="number" min={1} max={65535} defaultValue={s.spPort} onBlur={(e) => { const v = Number(e.target.value); if (v && v !== s.spPort) { void updateSettings({ spPort: v }); setResult(null); setChecking(Date.now()) } }} />
              </label>
            </div>
          </details>
        </article>
      )}
    </div>
  )
}

function UpdatesRow(): JSX.Element {
  const u = useStore((s) => s.update)
  const boot = useStore((s) => s.boot!)
  const busy = u?.status === 'checking' || u?.status === 'downloading'
  if (boot.store) {
    return <Row title={`Version ${boot.version}`} desc="Installed from the Microsoft Store, which keeps it up to date.">{null}</Row>
  }
  const text = boot.demo ? 'Updates are off in demo mode.'
    : u?.status === 'checking' ? 'Checking…'
    : u?.status === 'none' ? 'You have the latest version.'
    : u?.status === 'available' ? `Version ${u.info?.version} is available. See the banner at the top.`
    : u?.status === 'downloading' ? `Downloading… ${u.progress ?? 0}%`
    : u?.status === 'ready' ? 'Ready to install. See the banner at the top.'
    : u?.status === 'error' ? `Couldn't check: ${u.error}`
    : 'Not checked yet.'
  return (
    <Row title={`Version ${boot.version}`} desc={text}>
      <button className="btn" disabled={busy || boot.demo} onClick={() => void window.nnf.updates.check()}>Check for updates</button>
    </Row>
  )
}

/** Save the settings to a file, or load them from one (ui/lib/backup.ts). Loading asks first. */
function BackupRows(): JSX.Element {
  const version = useStore((s) => s.boot!.version)
  const [saved, setSaved] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [pending, setPending] = useState<ReadBackup | null>(null)
  const [error, setError] = useState<{ row: 'save' | 'load'; text: string } | null>(null)
  const save = async (): Promise<void> => {
    setError(null)
    setSaved(null)
    try {
      const { name, text } = makeBackup(getState().settings!, version)
      if (await saveFile(name, text)) setSaved('Saved. Keep the file somewhere safe, like a USB stick or cloud folder.')
    } catch (e) {
      setError({ row: 'save', text: `Couldn't save: ${(e as Error).message}` })
    }
  }
  const pick = async (): Promise<void> => {
    setError(null)
    setLoaded(null)
    setPending(null)
    try {
      const text = await openFile()
      if (text !== null) setPending(readBackup(text))
    } catch (e) {
      setError({ row: 'load', text: (e as Error).message })
    }
  }
  const apply = async (): Promise<void> => {
    if (!pending) return
    await updateSettings(pending.patch)
    setLoaded(`Loaded ${pending.count} settings.`)
    setPending(null)
  }
  const from = pending?.savedAt ? pending.savedAt.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null
  return (
    <>
      <Row title="Save a Backup" desc={error?.row === 'save' ? error.text : saved ?? 'Your skin, fonts, chat and event choices, pop-ups, celebrations and the people you ignore or highlight, in one small file. Never your logins.'}>
        <button className="btn" onClick={() => void save()}>Save…</button>
      </Row>
      <Row title="Load a Backup" desc={error?.row === 'load' ? error.text : pending ? `Replace your current settings with the ${pending.count} in this backup${from ? ` from ${from}` : ''}? Your logins and connections stay as they are.` : loaded ?? 'Bring your settings back from a backup file, on this PC or another one.'}>
        {pending ? (
          <span className="backup-confirm">
            <button className="btn" onClick={() => void apply()}>Load</button>
            <button className="btn ghost" onClick={() => setPending(null)}>Cancel</button>
          </span>
        ) : <button className="btn" onClick={() => void pick()}>Load…</button>}
      </Row>
    </>
  )
}

/** Copies a report for a bug report (engine/diagnostics.ts), shows exactly what's in it, and links to where to send it. */
function DiagnosticsRow(): JSX.Element {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [text, setText] = useState('')
  const copy = async (): Promise<void> => {
    try {
      const report = await window.nnf.diagnostics()
      await navigator.clipboard.writeText(report)
      setText(report)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  const look = (open: boolean): void => {
    if (open && !text) void window.nnf.diagnostics().then(setText, () => {})
  }
  const desc = state === 'copied' ? 'Copied. Now paste it with Ctrl+V using the bug button at the top of our website, or on GitHub.'
    : state === 'failed' ? "Couldn't copy. Please try again."
    : 'Copies technical details to paste in a bug report. Nothing is sent until you send it yourself.'
  return (
    <>
      <Row title="Copy Diagnostics" desc={desc}>
        <button className="btn" onClick={() => void copy()}>{state === 'copied' ? 'Copied' : 'Copy'}</button>
      </Row>
      <Row title="Report a Bug" desc="On our website, click the bug at the top. No account needed, only an email so we can reply. Or use GitHub.">
        <span className="backup-confirm">
          <button className="btn ghost" onClick={() => void window.nnf.openExternal('https://multichat.nonamefound.lol/')}>Website</button>
          <button className="btn ghost" onClick={() => void window.nnf.openExternal('https://github.com/nnfisfree/multichat-control/issues/new')}>GitHub</button>
        </span>
      </Row>
      <details className="diag-more" onToggle={(e) => look(e.currentTarget.open)}>
        <summary>What gets copied?</summary>
        <b>Included</b>
        <ul>
          <li>The version of the app, Windows and WebView2, and how long the app has been running</li>
          <li>Which services are connected, and any error they show</li>
          <li>Which settings you changed, but never text you typed</li>
          <li>The latest lines of the app's log: connections, updates and errors, with their times</li>
        </ul>
        <b>Left out</b>
        <ul>
          <li>Passwords, logins and keys</li>
          <li>Chat, viewers and what's in your events</li>
          <li>Your channel names, email, IP address and Windows user name</li>
          <li>Saved messages, and the people you ignore or highlight</li>
        </ul>
        <b>The exact text</b>
        <pre tabIndex={0} aria-label="The exact text that gets copied">{text || 'Loading…'}</pre>
        <p>GitHub reports are public. Give the text a quick look before you send it.</p>
      </details>
    </>
  )
}

const BUNDLED_FONTS = ['Segoe UI', 'Inter', 'Rajdhani', 'Orbitron']

/** Installed fonts where the OS lets us list them. The bundled fonts always work. */
function useFonts(): string[] {
  const [fonts, setFonts] = useState(BUNDLED_FONTS)
  useEffect(() => {
    const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts
    query?.().then((list) => {
      setFonts([...BUNDLED_FONTS, ...[...new Set(list.map((f) => f.family))].filter((f) => !BUNDLED_FONTS.includes(f)).sort()])
    }).catch(() => {})
  }, [])
  return fonts
}

function Section({ title, desc, children, id }: { title: string; desc?: string; children: ReactNode; id?: string }): JSX.Element {
  return (
    <section className="set-section" id={id}>
      <header className="sec-head">
        <h3>{title}</h3>
        {desc && <p>{desc}</p>}
      </header>
      <div className="sec-body">{children}</div>
    </section>
  )
}

/** A small preview of each skin, one click to switch. The window border never changes. */
/** Mini version of the app in a skin's colours, framed by the edge every skin shares. */
function SkinShot({ skin }: { skin: (typeof SKINS)[number] }): JSX.Element {
  const [bg, panel, a, b] = skin.swatch
  return (
    <span className="skin-shot" style={{ background: bg }} aria-hidden="true">
      <span className="skin-bar" style={{ background: panel }}><i style={{ background: a }} /><i style={{ background: b }} /></span>
      <span className="skin-line" style={{ background: panel, width: '72%' }} />
      <span className="skin-line" style={{ background: panel, width: '54%' }} />
      <span className="skin-line accent" style={{ background: `linear-gradient(90deg, ${a}, ${b})`, width: '40%' }} />
      <span className="skin-box" style={{ background: panel }}><i style={{ background: b }} /></span>
    </span>
  )
}

/**
 * One big preview on top, and every skin as a small swatch chip below, split into dark and light.
 * Hovering (or tabbing to) a chip previews it up top; clicking applies it.
 */
function SkinPicker(): JSX.Element {
  const current = skinById(useStore((s) => s.settings!.theme))
  const [hover, setHover] = useState<string | null>(null)
  const shown = hover ? skinById(hover) : current
  // A to Z inside each group (SKINS itself keeps the default skin first)
  const byName = (list: typeof SKINS): typeof SKINS => [...list].sort((a, b) => a.name.localeCompare(b.name))
  const groups: [string, typeof SKINS][] = [['Dark', byName(SKINS.filter((k) => !k.light))], ['Light', byName(SKINS.filter((k) => k.light))]]
  return (
    <div className="skin-picker">
      <div className="skin-hero" aria-live="polite">
        <SkinShot skin={shown} />
        {/* all of them on one spot, only one visible: a taller text would push the chips away from the mouse */}
        <div className="skin-hero-infos">
          {SKINS.map((k) => (
            <div key={k.id} className={k === shown ? 'skin-hero-info shown' : 'skin-hero-info'} aria-hidden={k !== shown}>
              <span className="skin-hero-tag">{k.id === current.id ? 'Current skin' : 'Preview'}</span>
              <strong className="skin-hero-name">{k.name}</strong>
              <span className="skin-by">{k.by}</span>
              <span className="skin-hero-dots" aria-hidden="true">{k.swatch.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="skin-groups" role="radiogroup" aria-label="Skin" onMouseLeave={() => setHover(null)}>
        {groups.filter(([, list]) => list.length).map(([label, list]) => (
          <div key={label} className="skin-group">
            <span className="skin-group-label">{label}</span>
            <div className="skin-chips">
              {list.map((k) => {
                const [bg, panel, a, b] = k.swatch
                const on = k.id === current.id
                return (
                  <button key={k.id} role="radio" aria-checked={on} className={on ? 'skin-chip on' : 'skin-chip'} title={k.by}
                    onMouseEnter={() => setHover(k.id)} onFocus={() => setHover(k.id)} onBlur={() => setHover(null)}
                    onClick={() => void updateSettings({ theme: k.id })}>
                    <span className="skin-dot" style={{ background: bg, boxShadow: `inset 0 0 0 2px ${panel}` }} aria-hidden="true">
                      <i style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} />
                    </span>
                    <span className="skin-chip-name">{k.name}</span>
                    {on && <span className="skin-check" aria-hidden="true"><Icon.check /></span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export type { Category }
/** Which page to open Settings on, and optionally a section id (or About chapter) to go to. */
export interface SettingsFocus { cat: Category; target?: string }
const CATEGORIES: { id: Category; label: string; desc: string; icon: () => JSX.Element }[] = [
  { id: 'connections', label: 'Connections', desc: 'Your platforms, alerts, OBS, Streamer.bot and Speaker.bot', icon: Icon.plug },
  { id: 'appearance', label: 'Appearance', desc: 'Skins, fonts and how the window looks', icon: Icon.palette },
  { id: 'chat', label: 'Chat', desc: 'What chat shows: messages, platforms, people and emotes', icon: Icon.all },
  { id: 'events', label: 'Events & Alerts', desc: 'Pop-ups, celebrations over chat, and cards for tips and TikTok', icon: Icon.events },
  { id: 'app', label: 'App', desc: 'Closing, safety, clock and updates', icon: Icon.gear },
  { id: 'about', label: 'About', desc: 'The story behind the app', icon: Icon.info }
]

/** Older jumps still say Chat for what is now on Events & Alerts. */
const fixFocus = (f: SettingsFocus): SettingsFocus =>
  f.cat === 'chat' && f.target && EVENT_TARGETS.includes(f.target) ? { ...f, cat: 'events' } : f

interface CardSize { w: number; h: number }
const CARD_SIZE_KEY = 'nnf.settingsSize'
// the tabs layout needs about this much; a smaller window just gets the whole window
const CARD_MIN = { w: 640, h: 360 }

/** The size the Settings card was last resized to on this PC, if any. */
function loadCardSize(): CardSize | null {
  try {
    const v = JSON.parse(localStorage.getItem(CARD_SIZE_KEY) ?? 'null') as CardSize | null
    return v && v.w > 0 && v.h > 0 ? v : null
  } catch {
    return null
  }
}
function saveCardSize(v: CardSize | null): void {
  try {
    if (v) localStorage.setItem(CARD_SIZE_KEY, JSON.stringify(v))
    else localStorage.removeItem(CARD_SIZE_KEY)
  } catch {
    // storage blocked: the size just isn't remembered
  }
}

const GRIPS: { cls: string; x: -1 | 0 | 1; y: -1 | 0 | 1 }[] = [
  { cls: 'n', x: 0, y: -1 }, { cls: 's', x: 0, y: 1 }, { cls: 'w', x: -1, y: 0 }, { cls: 'e', x: 1, y: 0 },
  { cls: 'nw', x: -1, y: -1 }, { cls: 'ne', x: 1, y: -1 }, { cls: 'sw', x: -1, y: 1 }, { cls: 'se', x: 1, y: 1 }
]

/**
 * Grips to resize the Settings card. It stays centred, so it grows on both sides at once. Double-click an edge
 * to fill the window again.
 */
function CardGrips({ card, onSize }: { card: React.RefObject<HTMLDivElement | null>; onSize(v: CardSize | null): void }): JSX.Element {
  const drag = useRef<{ x: number; y: number; w: number; h: number; maxW: number; maxH: number; dx: number; dy: number; last: CardSize } | null>(null)
  const down = (g: (typeof GRIPS)[number]) => (e: React.PointerEvent<HTMLDivElement>): void => {
    const box = card.current
    const back = box?.parentElement
    if (e.button !== 0 || !box || !back) return
    e.preventDefault()
    e.stopPropagation()
    const r = box.getBoundingClientRect()
    const cs = getComputedStyle(back)
    const maxW = back.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    const maxH = back.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
    drag.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, maxW, maxH, dx: g.x, dy: g.y, last: { w: r.width, h: r.height } }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    const fit = (v: number, min: number, max: number): number => Math.round(Math.max(Math.min(min, max), Math.min(max, v)))
    d.last = {
      w: d.dx ? fit(d.w + 2 * d.dx * (e.clientX - d.x), CARD_MIN.w, d.maxW) : Math.round(d.w),
      h: d.dy ? fit(d.h + 2 * d.dy * (e.clientY - d.y), CARD_MIN.h, d.maxH) : Math.round(d.h)
    }
    onSize(d.last)
  }
  const up = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    saveCardSize(d.last)
  }
  const reset = (): void => {
    onSize(null)
    saveCardSize(null)
  }
  return (
    <>
      {GRIPS.map((g) => (
        <div key={g.cls} className={`set-grip ${g.cls}`} aria-hidden="true" title="Drag to resize. Double-click to fill the window." onPointerDown={down(g)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={reset} />
      ))}
    </>
  )
}

/** Search box in the Settings header. Esc clears it, Enter opens the first result. */
function SearchBox({ query, setQuery, onEnter }: { query: string; setQuery(q: string): void; onEnter(): void }): JSX.Element {
  return (
    <label className="set-search">
      <Icon.search />
      <input type="search" placeholder="Search settings" aria-label="Search settings" spellCheck={false} value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') }
          if (e.key === 'Enter') onEnter()
        }} />
      {query && <button className="set-search-clear" aria-label="Clear search" title="Clear search" onClick={() => setQuery('')}><Icon.close /></button>}
    </label>
  )
}

export function Settings({ onClose, focus }: { onClose(): void; focus?: SettingsFocus }): JSX.Element {
  const boot = useStore((s) => s.boot!)
  const s = useStore((x) => x.settings!)
  const fonts = useFonts()
  const percent = Math.round(s.windowOpacity * 100)
  const [cat, setCat] = useState<Category>('connections')
  // where the last jump (from outside, or a search result) pointed; n remounts the page so a fold it names opens
  const [jump, setJump] = useState<SettingsFocus & { n: number }>({ cat: 'connections', n: 0 })
  const [query, setQuery] = useState('')
  const searching = !!query.trim()
  // sections that are hidden until a service is connected stay out of the results too
  const supporters = useLinkedSources().length > 0
  const tiktokReady = useTiktokReady()
  const results = searchSettings(query, { supporters, tiktok: tiktokReady })
  const scroll = useRef<HTMLDivElement>(null)
  const modal = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLElement>(null)
  // on a narrow card the tab row scrolls sideways: keep the open page's tab in sight
  // (set by hand: scrollIntoView here got cancelled by the page's own scroll reset)
  useEffect(() => {
    const nav = tabs.current
    const tab = nav?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!nav || !tab) return
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < nav.scrollLeft) nav.scrollLeft = left - 8
    else if (right > nav.scrollLeft + nav.clientWidth - 24) nav.scrollLeft = right - nav.clientWidth + 32
  }, [cat, searching])
  const followLight = (e: MouseEvent): void => {
    const box = modal.current!
    const r = box.getBoundingClientRect()
    box.style.setProperty('--light-x', `${e.clientX - r.left}px`)
    box.style.setProperty('--light-y', `${e.clientY - r.top}px`)
  }
  const go = (f: SettingsFocus): void => {
    const to = fixFocus(f)
    setQuery('')
    setCat(to.cat)
    setJump((j) => ({ ...to, n: j.n + 1 }))
    if (!to.target || to.cat === 'about') {
      requestAnimationFrame(() => scroll.current?.scrollTo({ top: 0 }))
      return
    }
    // twice: once for the page to render, once more for a fold it opens
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.getElementById(to.target!)
      if (!el) return
      el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      // restart the glow if the same section is found twice in a row
      el.classList.remove('set-flash')
      void el.offsetWidth
      el.classList.add('set-flash')
    }))
  }
  // opened for something specific (the OBS pill, What's New): jump straight to that page/section
  useEffect(() => {
    if (focus) go(focus)
  }, [focus?.cat, focus?.target])
  const pick = (c: Category): void => {
    setQuery('')
    setCat(c)
    scroll.current?.scrollTo({ top: 0 })
  }
  const info = CATEGORIES.find((c) => c.id === cat)!
  const target = jump.cat === cat ? jump.target : undefined
  // A click on the dimmed chat around the card closes Settings. Only when the press started there
  // too, so selecting text in Settings and letting go outside the card doesn't close it.
  const downOnBack = useRef(false)
  // the card's size when someone resized it; null = fill the window
  const [size, setSize] = useState<CardSize | null>(loadCardSize)
  const sized = size ? { flex: 'none', width: size.w, height: size.h, margin: 'auto', maxWidth: '100%', maxHeight: '100%' } : undefined

  return (
    <div
      className="modal-back settings-back"
      onMouseDown={(e) => { downOnBack.current = e.target === e.currentTarget }}
      onClick={(e) => { if (downOnBack.current && e.target === e.currentTarget) onClose(); downOnBack.current = false }}
    >
      <div className="modal settings" role="dialog" aria-label="Settings" ref={modal} onMouseMove={followLight} style={sized}>
        <CardGrips card={modal} onSize={setSize} />
        <header className="set-top">
          <div className="set-top-row">
            <h2 className="set-title">Settings</h2>
            <SearchBox query={query} setQuery={setQuery} onEnter={() => { if (results[0]) go(results[0]) }} />
            <button className="back-to-chat" onClick={onClose} title="Back to chat"><Icon.chevron /><span>Back to chat</span></button>
          </div>
          <nav className="set-tabs" ref={tabs} role="tablist" aria-label="Settings categories">
            {CATEGORIES.map((c) => {
              const n = changedCount(s, c.id)
              const on = !searching && cat === c.id
              return (
                <button key={c.id} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => pick(c.id)}>
                  <c.icon />{c.label}
                  {n > 0 && <span className="set-tab-count" title={`${n} setting${n === 1 ? '' : 's'} changed from the defaults`}>{n}</span>}
                </button>
              )
            })}
          </nav>
        </header>

        <div className="set-main">
          {searching ? (
            <div className="modal-scroll" ref={scroll}>
              <div className="set-page results">
                <p className="set-page-desc" role="status">{results.length ? `${results.length} result${results.length === 1 ? '' : 's'} for “${query.trim()}”` : `Nothing matches “${query.trim()}”. Try another word, like “font”, “tray” or “emotes”.`}</p>
                {!!results.length && (
                  <ul className="set-results">
                    {results.map((r) => (
                      <li key={`${r.cat}-${r.title}`}>
                        <button onClick={() => go(r)}>
                          <span className="set-result-text"><b>{r.title}</b><span>{r.desc}</span></span>
                          <span className="set-result-where">{CATEGORIES.find((c) => c.id === r.cat)!.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : cat === 'about' ? <About key={jump.n} chapter={target} /> : (
            <div className="modal-scroll" ref={scroll}>
              <div className="set-page" key={jump.n}>
                <p className="set-page-desc">{info.desc}</p>

                {cat === 'connections' && <>
                  {!s.setupDismissed && <p className="lead">Welcome! Log in to each platform you stream on, here or on the welcome card in chat. Your chat is right behind this window: close it with Back to chat.</p>}
                  <Section id="accounts-settings" title="Accounts" desc="Connect the platforms you stream on">
                    {(['twitch', 'youtube', 'kick'] as LoginPlatform[]).map((p) => <Account key={p} platform={p} />)}
                    <TikTokAccount startOpen={target === 'tiktok-settings'} />
                  </Section>
                  <Section id="alerts-settings" title="Alerts & Donations" desc="Pick only the one you use. It adds donations, plus past subs, gifts and Bits the platforms don't share.">
                    <AlertsPicker />
                  </Section>
                  <Section title="Buy Me a Coffee" desc="Tips, memberships (with every month they've supported you) and shop sales, live in chat and in Recent events. Works next to the service above.">
                    <BmcRow />
                  </Section>
                  <Section id="fourthwall-section" title="Fourthwall" desc="Your Fourthwall shop, live in chat and in Recent events: merch orders with a picture of what was bought, and everything else your shop does. Works next to the service above.">
                    <FourthwallRow />
                  </Section>
                  <Section title="Streaming app" desc="See your stream's health at a glance, from OBS Studio, Streamlabs Desktop or Meld Studio">
                    <ObsSettings />
                  </Section>
                  <Section title="Streamer.bot" desc="Run your Streamer.bot actions from the message box">
                    <StreamerbotSettings />
                  </Section>
                  <Section title="Speaker.bot" desc="Hear chat and events read aloud, and control Speaker.bot from the message box">
                    <SpeakerbotSettings />
                  </Section>
                </>}

                {cat === 'appearance' && <>
                  <Section id="skins-settings" title="Skins" desc="Change the colours of the whole app. The glowing window edge stays the same in every skin.">
                    <SkinPicker />
                    {skinById(s.theme).effects && (
                      <Row title="Animate Skin" desc={`${EFFECT_MOTION[skinById(s.theme).effects!]} Everything pauses while the app is minimized or not in focus. Off keeps the decorations still.`}>
                        <Toggle label="Animate skin" on={s.skinEffects ?? true} onChange={(v) => void updateSettings({ skinEffects: v })} />
                      </Row>
                    )}
                  </Section>
                  <Section id="window-settings" title="Window" desc="How the window looks on your screen">
                    <Row title="Window Opacity" desc="See through the whole window. Ctrl+Shift+O returns to 100%.">
                      <div className="slider">
                        <output>{percent}%</output>
                        <input type="range" aria-label="Window opacity" min="0" max="100" step="1" value={percent} onChange={(e) => void updateSettings({ windowOpacity: Number(e.target.value) / 100 })} />
                      </div>
                    </Row>
                    <Row title="Always on Top" desc="Keeps the app visible over your other windows. The pin in the title bar does the same.">
                      <Toggle label="Always on top" on={s.alwaysOnTop} onChange={(v) => void updateSettings({ alwaysOnTop: v })} />
                    </Row>
                    <Row title="Rounded Corners" desc="How round the corners are, on the window and everything inside it. 0% is square.">
                      <div className="slider">
                        <output>{s.cornerRounding}%</output>
                        <input type="range" aria-label="Rounded corners" min="0" max="100" step="1" value={s.cornerRounding} onChange={(e) => void updateSettings({ cornerRounding: Number(e.target.value) })} />
                      </div>
                    </Row>
                    <Row title="Wobbly Window" desc="The window bends like jelly while you drag it by the title bar, and settles when you let go. Inspired by the Wobbly Windows effect built into KDE Plasma, the Linux desktop.">
                      <Toggle label="Wobbly window" on={s.windowWobble} onChange={(v) => void updateSettings({ windowWobble: v })} />
                    </Row>
                    {s.windowWobble && (
                      <Row title="Wobble Intensity" desc="Low is a light sway, high is soft jelly">
                        <div className="slider">
                          <output>{s.wobbleIntensity}%</output>
                          <input type="range" aria-label="Wobble intensity" min="0" max="100" step="1" value={s.wobbleIntensity} onChange={(e) => void updateSettings({ wobbleIntensity: Number(e.target.value) })} />
                        </div>
                      </Row>
                    )}
                    <Row title="Line Under the Tabs" desc="The thin line under the tabs shows your connections in each platform's colour. On: it stays once everything is connected, and a small light runs along it now and then. Off: it fades away after connecting. If a platform drops, its part of the line always turns red.">
                      <Toggle label="Line under the tabs" on={s.connectionLine} onChange={(v) => void updateSettings({ connectionLine: v })} />
                    </Row>
                    <Row title="Light Around the Window" desc="A small light slowly travels around the window's border. Off: the border stays a still colour line.">
                      <Toggle label="Light around the window" on={s.edgeLight ?? false} onChange={(v) => void updateSettings({ edgeLight: v })} />
                    </Row>
                  </Section>
                  <Section id="text-settings" title="Text" desc="Fonts and sizes">
                    <Row title="Interface Font" desc="Used for menus, tabs and settings">
                      <select aria-label="Interface font" value={s.uiFont} onChange={(e) => void updateSettings({ uiFont: e.target.value })}>
                        {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </Row>
                    <Row title="Chat Font" desc="Used for chat messages and events">
                      <select aria-label="Chat font" value={s.chatFont} onChange={(e) => void updateSettings({ chatFont: e.target.value })}>
                        {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </Row>
                    <Row title="Chat Text Size" desc="Scale chat messages up or down">
                      <div className="slider">
                        <output>{Math.round(s.fontScale * 100)}%</output>
                        <input type="range" aria-label="Chat text size" min="0.8" max="1.6" step="0.05" value={s.fontScale} onChange={(e) => void updateSettings({ fontScale: Number(e.target.value) })} />
                      </div>
                    </Row>
                  </Section>
                </>}

                {cat === 'chat' && <ChatSettings target={target} />}

                {cat === 'events' && <EventsSettings target={target} />}

                {cat === 'app' && <>
                  <Section id="closing-settings" title="Closing" desc="Choose what happens when you close the app">
                    <Row title="When Closing the Window" desc="In the tray, chat stays connected in the background. Open it from the tray icon.">
                      <select aria-label="When closing the window" value={s.closeAction} onChange={(e) => void updateSettings({ closeAction: e.target.value as CloseAction })}>
                        <option value="exit">Exit completely</option>
                        <option value="ask">Ask every time</option>
                        <option value="tray">Minimize to tray</option>
                      </select>
                    </Row>
                  </Section>
                  <Section id="welcome-settings" title="Welcome" desc="The card in chat that helps you log in to your platforms">
                    <Row title="Show the Welcome Card" desc="Brings back the welcome card at the top of chat, with a Log in button for each platform">
                      <button className="btn sm" disabled={!s.setupDismissed} onClick={() => { void updateSettings({ setupDismissed: false }); onClose() }}>{s.setupDismissed ? 'Show again' : 'Showing'}</button>
                    </Row>
                  </Section>
                  <Section id="safety-settings" title="Safety" desc="Protect against accidental clicks">
                    <Row title="Confirm Big Actions" desc="Ask before running an ad, raid or chat clear">
                      <Toggle label="Confirm big actions" on={s.confirmActions} onChange={(v) => void updateSettings({ confirmActions: v })} />
                    </Row>
                  </Section>
                  <Section id="stats-settings" title="Clock & Stats" desc="The clock and the status pill under the message box">
                    <Row title="Show the Clock" desc="hh:mm:ss AM/PM, in the skin's colours. Point at it to see the date.">
                      <Toggle label="Show the clock" on={s.showClock} onChange={(v) => void updateSettings({ showClock: v })} />
                    </Row>
                    <Row title="Show Channel Stats" desc="Followers and subscribers of each connected platform. Point at the status pill under the message box to see them. On YouTube, its subscribers; YouTube doesn't share member counts.">
                      <Toggle label="Show channel stats" on={s.showStats ?? true} onChange={(v) => void updateSettings({ showStats: v })} />
                    </Row>
                  </Section>
                  <Section id="updates-settings" title="Updates" desc={boot.store ? 'New versions come from the Microsoft Store' : "New versions come from the project's GitHub page"}>
                    <UpdatesRow />
                    {!boot.store && <>
                    <Row title="Check Automatically" desc="Look for a new version at start and every 5 minutes, so a new release shows up right away. Only GitHub is contacted.">
                      <Toggle label="Check for updates automatically" on={s.autoUpdate} onChange={(v) => void updateSettings({ autoUpdate: v })} />
                    </Row>
                    <Row title="Include Test Versions" desc="Also offer pre-releases, which may be less stable">
                      <Toggle label="Include test versions" on={s.updatePrereleases} onChange={(v) => void updateSettings({ updatePrereleases: v })} />
                    </Row>
                    </>}
                  </Section>
                  <Section id="backup-settings" title="Backup" desc="Take your settings to another PC or a fresh install">
                    <BackupRows />
                  </Section>
                  <Section id="help-settings" title="Help" desc="Something not working? Send us what we need to fix it">
                    <DiagnosticsRow />
                  </Section>
                  <p className="fine">Data is stored in {boot.dataDir}. Keep that folder private: it holds your logins.</p>
                </>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
