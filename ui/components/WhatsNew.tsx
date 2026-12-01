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
    icon: <Icon.star />,
    title: '7TV name paints and badges',
    text: 'Chatters who picked a 7TV paint now show it on their name: gradients, glows and animated pictures, in chat and on their user card, with their 7TV badge next to it.',
    show: { cat: 'chat', target: 'emote-settings' }
  },
  {
    icon: <Icon.palette />,
    title: 'New skin: Tokyo Moonlight',
    text: "Tokyo Night Day's colours after dark: a black sky fading into Twitch purple, with a glowing moon, slow drifting clouds and twinkling stars. Skins are now sorted A to Z.",
    show: { cat: 'appearance', target: 'skins-settings' }
  },
  {
    icon: <Icon.person />,
    title: 'Roomier user cards',
    text: 'A user card always opens with as much room as the window has, wherever you click, and shows 25 messages at a time with Show more at the bottom.'
  },
  {
    icon: <Icon.check />,
    title: 'Readable names on every skin',
    text: 'Black names on dark skins and white or yellow names on light skins are now lightened or darkened just enough to read, keeping their colour.',
    fixed: true
  },
  {
    icon: <Icon.check />,
    title: 'OBS shows the app live',
    text: 'An OBS Window Capture on Automatic now records the app live, Settings and pop-ups included. If an older capture shows black, pick the Multichat Control window in it again.',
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
