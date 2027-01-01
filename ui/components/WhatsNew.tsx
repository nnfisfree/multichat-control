import { useState, type JSX, type ReactNode } from 'react'
import { updateSettings, useStore } from '../lib/store'
import { Icon } from './Icons'
import type { SettingsFocus } from './Settings'

/** Only this version, replace the list every release. */

interface NewThing {
  icon: ReactNode
  title: string
  text: string

  /** gets a small "Fixed" label */

  fixed?: boolean

  /** where "Show me" goes */

  show?: SettingsFocus | 'commands'
}

const NEW_THINGS: NewThing[] = [
  {
    icon: <Icon.timer />,
    title: 'A new bottom bar',
    text: 'Clock on the left, your stream and every platform in the middle, with a sign that lights up when you go live.',
    show: { cat: 'app', target: 'stats-settings' }
  },
  {
    icon: <Icon.gem />,
    title: 'Kick rewards',
    text: 'The rewards window now has your Kick channel points next to the Twitch ones. Kick asks you to log in there once.'
  },
  {
    icon: <Icon.trash />,
    title: 'Read deleted messages',
    text: 'Click "message deleted" to see what it said on Twitch, YouTube and Kick. Another click hides it.'
  },
  {
    icon: <Icon.info />,
    title: 'A shorter About',
    text: 'The last five releases, and my stream widgets, which update by themselves.',
    show: { cat: 'about', target: 'story' }
  },
  {
    icon: <Icon.reset />,
    title: 'Reset the App',
    text: 'Start over with the default settings and no logins. It asks twice, just in case.',
    show: { cat: 'app', target: 'reset-settings' }
  }
]

/** comes back until they click "Cool!" or "Show me" */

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
