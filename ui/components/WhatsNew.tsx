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
    icon: <Icon.users />,
    title: 'Twitch Shared Chat',
    text: 'Streaming together? A bar on top of chat shows everyone, and messages from the other channels say where they came from.',
    show: { cat: 'chat', target: 'platform-settings' }
  },
  {
    icon: <Icon.palette />,
    title: 'MCC Black and MCC Light',
    text: 'Our own skins, with northern lights and a logo that peeks out and cheers for your subs. Four older skins are gone.',
    show: { cat: 'appearance', target: 'skins-settings' }
  },
  {
    icon: <Icon.check />,
    title: 'Names you can always read',
    text: 'Black, white and very dark or pale names now fit the background of your skin, 7TV paints too.',
    fixed: true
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
