import { useEffect, useState, type JSX } from 'react'
import type { SharedChannel, SharedChat } from '../../shared/types'
import { useStore } from '../lib/store'
import type { Tab } from './Tabs'

const MAX_PICTURES = 5
// "Shared Chat started!" stays this long
const CARD_MS = 7000

/** A channel's round picture, or its first letter until there is one. */
export function ChannelPicture({ c, title }: { c: SharedChannel; title?: string }): JSX.Element {
  const [broken, setBroken] = useState(false)
  return c.avatar && !broken
    ? <img className="channel-pic" src={c.avatar} alt={c.name} title={title} draggable={false} onError={() => setBroken(true)} />
    : <span className="channel-pic" title={title}>{(c.name || '?').slice(0, 1).toUpperCase()}</span>
}

/** On top of chat during a Twitch Shared Chat, styled like Twitch's own bar. */
export function SharedChatBar({ tab }: { tab: Tab }): JSX.Element | null {
  const live = useStore((s) => s.sharedChat)
  // the last one stays in the page while the bar folds away
  const [shown, setShown] = useState<SharedChat | null>(live)
  const [card, setCard] = useState(false)
  useEffect(() => { if (live) setShown(live) }, [live])
  const startedAt = live?.startedAt
  useEffect(() => {
    const left = startedAt ? startedAt + CARD_MS - Date.now() : 0
    setCard(left > 0)
    if (left <= 0) return
    const t = setTimeout(() => setCard(false), left)
    return () => clearTimeout(t)
  }, [startedAt])

  if (!shown) return null
  const open = !!live && (tab === 'all' || tab === 'twitch')
  const names = shown.channels.map((c) => c.name).join(', ')
  const more = shown.channels.length - MAX_PICTURES
  return (
    <aside className={open ? 'shared-chat open' : 'shared-chat'} aria-label="Shared Chat" aria-hidden={!open}>
      <div className="shared-fold">
        <div className="shared-bar" title={`Shared Chat: ${names}`}>
          <span className="shared-pics">
            {shown.channels.slice(0, MAX_PICTURES).map((c) => <ChannelPicture key={c.id} c={c} />)}
            {more > 0 && <span className="channel-pic">+{more}</span>}
          </span>
          Shared Chat
        </div>
        <div className={card ? 'shared-card-fold open' : 'shared-card-fold'} aria-hidden={!card}>
          <div className="shared-fold">
            <div className="shared-card" role="status">
              <span className="shared-pics">{shown.channels.slice(0, 3).map((c) => <ChannelPicture key={c.id} c={c} />)}</span>
              Shared Chat started!
              <i /><i />
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
