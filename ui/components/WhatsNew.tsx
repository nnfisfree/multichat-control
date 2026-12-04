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
    title: 'One status pill for your stream',
    text: "Followers, subs and your streaming app now share one small pill under the message box. Point at it for every channel's numbers, the bitrate and the live graph; click it for all the stats. The title bar is clean again."
  },
  {
    icon: <Icon.timer />,
    title: 'A new clock',
    text: "Eight braille dots, like npm's spinner, fill up over each minute, and every digit that changes rolls into place. AM/PM is easier to read too."
  },
  {
    icon: <Icon.palette />,
    title: 'Window lights, your choice',
    text: 'Turn the light around the window and the glowing line under the tabs on or off, each with its own switch and a clearer name.',
    show: { cat: 'appearance', target: 'window-settings' }
  },
  {
    icon: <Icon.bolt />,
    title: 'Power-ups show once',
    text: 'A Twitch Power-up paid with Bits no longer adds a second "cheered" row next to "used Mute me" in Events.',
    fixed: true
  },
  {
    icon: <Icon.check />,
    title: 'No more doubles from StreamElements or Streamlabs',
    text: 'When Twitch, YouTube, Kick or TikTok already listed an event, the same event from StreamElements or Streamlabs is left out, and doubles already saved are cleaned up when the app starts.',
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
