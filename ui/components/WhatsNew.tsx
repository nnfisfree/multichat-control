import { useState, type JSX, type ReactNode } from 'react'
import { updateSettings, useStore } from '../lib/store'
import { Icon } from './Icons'
import type { SettingsFocus } from './Settings'

/**
 * What changed in THIS version only. Replace the whole list every release (don't append to the
 * last one) so the window stays short. Shows once, on the first start of a new version or a fresh
 * install, until the user clicks "Cool!".
 */
interface NewThing {
  icon: ReactNode
  title: string
  text: string
  /** A fix rather than a feature, gets a small "Fixed" label. */
  fixed?: boolean
  /** Where "Show me" goes: a Settings page or the command list. */
  show?: SettingsFocus | 'commands'
}

const NEW_THINGS: NewThing[] = [
  {
    icon: <Icon.events />,
    title: 'Banknotes for every service',
    text: 'Buy Me a Coffee coffees and Fourthwall donations now rain banknotes too, and StreamElements, Streamlabs, Buy Me a Coffee and Fourthwall each get their own switch. Only the services you are logged in to show up.',
    show: { cat: 'events', target: 'animation-settings' }
  },
  {
    icon: <Icon.gear />,
    title: 'Tips and TikTok, apart',
    text: 'Events & Alerts now has a Tips and Supporters section and a TikTok LIVE section, each only there once that service is connected.',
    show: { cat: 'events', target: 'other-events-settings' }
  },
  {
    icon: <Icon.reply />,
    title: 'Reply from any message',
    text: 'Point at a message and click the reply arrow, now on messages from your earlier streams too. No right-click needed.'
  },
  {
    icon: <Icon.plug />,
    title: 'A tidier Alerts & Donations card',
    text: 'Reconnect and Log out are small round buttons, blue and red, and on a narrow window everything lines up in the middle of the card.',
    show: { cat: 'connections', target: 'alerts-settings' }
  }
]

/** Shown once per version. Only "Cool!" or "Show me" dismiss it for good. */
export function WhatsNew({ onSettings, onCommands }: { onSettings(f: SettingsFocus): void; onCommands(): void }): JSX.Element | null {
  const version = useStore((s) => s.boot?.version ?? '')
  const seen = useStore((s) => s.settings?.seenVersion ?? '')
  const [closed, setClosed] = useState(false)
  if (closed || !version || seen === version || !NEW_THINGS.length) return null

  const done = (): void => {
    setClosed(true)
    void updateSettings({ seenVersion: version })
  }
  const show = (t: NewThing): void => {
    done()
    if (t.show === 'commands') onCommands()
    else if (t.show) onSettings(t.show)
  }
  return (
    <div className="close-back" role="presentation">
      <div className="popover whats-new" role="dialog" aria-modal="true" aria-labelledby="whats-new-title">
        <header>
          <span className="wn-badge">New</span>
          <h2 id="whats-new-title">What's new in {version}</h2>
        </header>
        <ul>
          {NEW_THINGS.map((t) => (
            <li key={t.title}>
              <span className="wn-icon" aria-hidden="true">{t.icon}</span>
              <div className="wn-text">
                <b>{t.title}{t.fixed && <span className="wn-kind">Fixed</span>}</b>
                <p>{t.text}</p>
              </div>
              {t.show && <button className="btn ghost sm" onClick={() => show(t)}>Show me</button>}
            </li>
          ))}
        </ul>
        <div className="wn-foot">
          <button className="btn" autoFocus onClick={done}>Cool!</button>
        </div>
      </div>
    </div>
  )
}
