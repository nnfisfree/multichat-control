import { useState, type JSX } from 'react'
import { eventBadge, isPurchase, shownAmount, standaloneSource, subMonths } from '../../shared/events'
import { ALERT_SOURCE_LABEL, PLATFORM_LABEL, type ShopItem, type StreamEvent } from '../../shared/types'
import { BadgeIcon } from './BadgeIcons'
import { BmcLogo, DollarIcon, FourthwallLogo, PlatformIcon, PlatformLink, StreamElementsLogo, StreamlabsLogo } from './Icons'
import { PreviewCard } from './LinkPreview'

/** Short type label. Channel points get a round coin. With `months`, a resub reads "SUB ×14". */
export function EventBadge({ e, months }: { e: Pick<StreamEvent, 'type' | 'text'> & Partial<Pick<StreamEvent, 'platform' | 'source'>>; months?: number }): JSX.Element {
  const label = eventBadge(e)
  // Tips say TIP next to the logo of whatever the money came through: SE, SL, BMC, or the platform
  // itself (YouTube Super Chat).
  if (e.type === 'donation' || e.type === 'paid') {
    const from = e.source ? ALERT_SOURCE_LABEL[e.source] : e.type === 'paid' && e.platform ? PLATFORM_LABEL[e.platform] : undefined
    const logo = e.source === 'streamelements' ? <StreamElementsLogo size={14} />
      : e.source === 'streamlabs' ? <StreamlabsLogo size={14} />
      : e.source === 'buymeacoffee' ? <BmcLogo size={14} />
      : e.source === 'fourthwall' ? <FourthwallLogo size={14} />
      : e.type === 'paid' && e.platform ? <PlatformIcon platform={e.platform} size={13} look="badge" />
      : <DollarIcon size={13} />
    // shop purchases (merch from Fourthwall, StreamElements, Streamlabs; BMC shop extras) say MERCH
    const word = isPurchase(e) ? 'MERCH' : 'TIP'
    const what = word === 'MERCH' ? 'Merch' : 'Tip'
    return <span className={`ev-badge badge-tip has-icon${e.source ? ` from-${e.source}` : e.platform ? ` from-${e.platform}` : ''}`} title={from ? `${what} via ${from}` : what}>{logo}{word}</span>
  }
  const cls = `ev-badge badge-${e.type}${e.platform ? ` on-${e.platform}` : ''}${e.source ? ` from-${e.source}` : ''}${label === 'OFF' ? ' badge-off' : ''}`
  // the channel points coin just holds Twitch's glyph
  if (e.type === 'redemption') return <span className={cls} title="Channel points" aria-label="Channel points"><BadgeIcon type="redemption" /></span>
  const icon = BadgeIcon({ type: e.type })
  if (months) return <span className={`${cls} has-icon has-months`} title={`${label === 'MEM' ? 'Member' : 'Subscribed'} for ${months} months`}>{icon}{label}<span className="badge-months">×{months}</span></span>
  return <span className={icon ? `${cls} has-icon` : cls}>{icon}{label}</span>
}

/** The SE, SL, BMC or Fourthwall logo, on events that came through an alert service. */
export function SourceTag({ e }: { e: Pick<StreamEvent, 'source' | 'type'> }): JSX.Element | null {
  // tips already show the service logo in their TIP badge
  if (!e.source || e.type === 'donation') return null
  const logo = e.source === 'buymeacoffee' ? <BmcLogo size={16} /> : e.source === 'fourthwall' ? <FourthwallLogo size={16} /> : e.source === 'streamelements' ? <StreamElementsLogo size={16} /> : <StreamlabsLogo size={16} />
  return <span className={`src-tag ${e.source}`} title={`From ${ALERT_SOURCE_LABEL[e.source]}`}>{logo}</span>
}

/** Test alerts disappear on restart. */
export function TestTag({ e }: { e: Pick<StreamEvent, 'test'> }): JSX.Element | null {
  return e.test ? <span className="test-tag" title="A test alert. It goes away when the app restarts">TEST</span> : null
}

/** Platform icon, or for tips, BMC and Fourthwall, the service's own logo. */
export function EventIcon({ e, size, card, link }: { e: StreamEvent; size: number; card?: boolean; link?: boolean }): JSX.Element {
  const from = standaloneSource(e)
  if (!from && link) return <PlatformLink platform={e.platform} size={size} look={card ? 'card' : undefined} />
  if (!from) return <span className={`pf ${e.platform}`}><PlatformIcon platform={e.platform} size={size} look={card ? 'card' : undefined} /></span>
  const logo = from === 'streamelements' ? <StreamElementsLogo size={size} />
    : from === 'streamlabs' ? <StreamlabsLogo size={size} />
    : from === 'buymeacoffee' ? <BmcLogo size={size} />
    : from === 'fourthwall' ? <FourthwallLogo size={size} />
    : <DollarIcon size={size} />
  return <span className={`pf src-${from}`} title={ALERT_SOURCE_LABEL[from]}>{logo}</span>
}

// rows shown on a merch card; the rest are named in one line under them
const ITEM_ROWS = 3

/** The item's picture, or a T-shirt outline when there's none or it won't load. */
function ItemPicture({ src }: { src?: string }): JSX.Element {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <span className="ev-item-img none" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M8.5 3 3.6 5.4a1 1 0 0 0-.5.6L1.9 9.6a1 1 0 0 0 .5 1.2l2.6 1.3V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7.9l2.6-1.3a1 1 0 0 0 .5-1.2L20.9 6a1 1 0 0 0-.5-.6L15.5 3C15 4.6 13.6 5.6 12 5.6S9 4.6 8.5 3Z" /></svg>
      </span>
    )
  }
  return <img className="ev-item-img" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(true)} />
}

/** What was bought (Fourthwall merch): a small picture of each item, its name, colour and size. */
function ShopItems({ items }: { items: ShopItem[] }): JSX.Element {
  const rest = items.slice(ITEM_ROWS)
  return (
    <div className="ev-items">
      {items.slice(0, ITEM_ROWS).map((it, i) => (
        <div key={i} className="ev-item">
          <ItemPicture src={it.image} />
          <span className="ev-item-text">
            <b>{it.name}{it.qty ? <span className="ev-item-qty">×{it.qty}</span> : null}</b>
            {it.variant && <span className="ev-item-variant">{it.swatch && <i className="ev-swatch" style={{ background: it.swatch }} />}{it.variant}</span>}
          </span>
        </div>
      ))}
      {rest.length > 0 && <div className="ev-items-more">+{rest.length} more {rest.length === 1 ? 'item' : 'items'}: {rest.map((r) => r.name).join(', ')}</div>}
    </div>
  )
}

/** An event inline in chat, so subs, gifts and raids can't be missed. In a pop-up the badge also shows resub months. */
export function EventCard({ e, popup }: { e: StreamEvent; popup?: boolean }): JSX.Element {
  return (
    <div className={`ev ev-${e.type} on-${e.platform}${standaloneSource(e) ? ` from-${standaloneSource(e)}` : ''}${e.big ? ' ev-big' : ''}${e.type === 'powerup' && /celebration/i.test(e.subject ?? '') ? ' ev-celebration' : ''}`}>
      <div className="ev-top">
        <EventIcon e={e} size={18} card link={!popup} />
        <span className="ev-title">{e.actor && <b>{e.actor} </b>}{e.text}{e.image && <img className="ev-img" src={e.image} alt="" loading="lazy" draggable={false} />}{e.subject && <b> {e.subject}</b>}</span>
        <SourceTag e={e} />
        <TestTag e={e} />
        {e.amount && <span className="ev-amount">{shownAmount(e)}</span>}
        <EventBadge e={e} months={popup ? subMonths(e) : undefined} />
      </div>
      {e.products?.length ? <ShopItems items={e.products} /> : null}
      {e.message && <div className="ev-msg">{e.message}</div>}
      {e.preview && <PreviewCard p={e.preview} />}
    </div>
  )
}
