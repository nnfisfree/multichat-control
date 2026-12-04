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
    icon: <Icon.plug />,
    title: 'Fourthwall, live in chat',
    text: 'Log in to your Fourthwall shop and its orders, donations, gifts and gift draws, memberships, newsletter sign-ups, products and thank-yous show up in chat and Recent events. The login window closes by itself, and your API login stays encrypted on this PC.',
    show: { cat: 'connections', target: 'fourthwall-settings' }
  },
  {
    icon: <Icon.gem />,
    title: 'See the merch they bought',
    text: 'Merch orders get a MERCH badge and a small picture of each item, in the colour they picked, with its name, colour and size. Orders with several items list the first three.'
  },
  {
    icon: <Icon.send />,
    title: 'Up arrow remembers everything',
    text: 'Press Up in the message box to bring back anything you sent this session: messages and commands, even ones that failed, so a typo is one key away from fixed.'
  },
  {
    icon: <Icon.reset />,
    title: 'Updates restart on their own',
    text: 'After installing an update the app comes back by itself again, instead of closing and waiting to be reopened.',
    fixed: true
  },
  {
    icon: <Icon.timer />,
    title: 'A smoother start',
    text: 'The window now appears when the app is ready, instead of showing a white or empty frame for a moment.',
    fixed: true
  },
  {
    icon: <Icon.check />,
    title: 'Fewer doubles, tidier cards',
    text: 'Power-ups with an unknown price no longer swallow a real cheer, old doubles stay gone after a restart, the platform logos stay in the status pill, and the Alerts card buttons fit again.',
    fixed: true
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
