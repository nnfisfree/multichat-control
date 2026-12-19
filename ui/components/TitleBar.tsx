import type { JSX } from 'react'
import icon from '../../assets/icon.svg'
import { APP_NAME } from '../../shared/app-config'
import { updateSettings, useStore } from '../lib/store'
import { Icon } from './Icons'

export function TitleBar({ demo }: { demo: boolean }): JSX.Element {
  // version as reported by Rust, same one Settings and the updater use
  const version = useStore((s) => s.boot?.version ?? '')
  // undefined until the settings are loaded, no pin before that
  const onTop = useStore((s) => s.settings?.alwaysOnTop)
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="title-left" data-tauri-drag-region>
        <img className="brand-icon" src={icon} alt="" data-tauri-drag-region />
        <span className="brand" data-tauri-drag-region>
          {APP_NAME}
          {version && <span className="brand-version" data-tauri-drag-region>v{version}</span>}
        </span>
        {demo && <span className="demo-tag" data-tauri-drag-region>DEMO</span>}
      </div>
      {/* empty middle: drags the window like the rest of the bar */}
      <div className="title-status" data-tauri-drag-region />
      <div className="title-right" data-tauri-drag-region>
        {onTop !== undefined && (
          <button className={onTop ? 'win-btn pin on' : 'win-btn pin'} aria-label="Always on top" aria-pressed={onTop} title={onTop ? 'On top of other windows. Click to turn off.' : 'Keep on top of other windows'} onClick={() => void updateSettings({ alwaysOnTop: !onTop })}><Icon.pin /></button>
        )}
        <button className="win-btn" aria-label="Minimize" onClick={() => window.nnf.window('minimize')}>_</button>
        <button className="win-btn max" aria-label="Maximize" onClick={() => window.nnf.window('maximize')}><i className="box" /></button>
        <button className="win-btn close" aria-label="Close" onClick={() => window.nnf.window('close')}>X</button>
      </div>
    </header>
  )
}
