import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type PointerEvent } from 'react'
import { plainText } from '../../shared/parts'
import { PLATFORM_LABEL, type ActionResult, type ChatMessage, type ModerationRequest, type Platform, type UserCard, type UserEntry } from '../../shared/types'
import { Icon, PlatformIcon } from './Icons'
import { Pieces } from './ChatRow'
import { paintShadow, readable, useBackdrop } from '../lib/nameColor'
import { useStore } from '../lib/store'
import { twitchViewerCardUrl } from '../lib/userMarks'
import { cardPlace, type Place } from '../lib/cardPlace'

const DAY = 86400000
const date = (ts: number): string => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
const stamp = (ts: number): string => new Date(ts).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// "3 years", "5 months", "12 days" or "today"
function age(ts: number): string {
  const days = Math.floor((Date.now() - ts) / DAY)
  if (days >= 365) { const y = Math.floor(days / 365); return `${y} year${y === 1 ? '' : 's'}` }
  if (days >= 60) return `${Math.floor(days / 30)} months`
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}`
  return 'today'
}

interface Props {
  platform: Platform
  user: UserEntry
  /** Click position. The card opens there, see cardPlace. */
  x: number
  y: number
  onClose(): void
  onReply(m: ChatMessage): void
  onResult(r: ActionResult): void
}

/** Messages drawn at a time; more follow as you scroll. */
const PAGE = 40

/** Viewer card: who they are, plus everything they've said in this channel. */
export function UserCardPanel({ platform, user, x, y, onClose, onReply, onResult }: Props): JSX.Element {
  const backdrop = useBackdrop()
  // 7TV name paint, same as in chat
  const paint = useStore((s) => (s.settings?.emoteProviders?.seventv ? s.cosmetics[`${platform}:${user.id}`]?.paint : undefined))
  const box = useRef<HTMLElement>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const moved = useRef(false)
  const channel = useStore((st) => st.statuses.twitch?.channel)
  useLayoutEffect(() => {
    moved.current = false
    const hit = document.elementsFromPoint(x, y).find((el) => el.closest('.row'))?.closest('.row')?.getBoundingClientRect()
    // a very tall message can't be kept clear of the card, just the spot that was clicked
    const row = hit && hit.height <= 160 ? hit : { top: y - 14, bottom: y + 14 }
    const bar = (): number => document.querySelector('.titlebar')?.getBoundingClientRect().bottom ?? 0
    const win = (): { width: number; height: number; from: number } => ({ width: window.innerWidth, height: window.innerHeight, from: bar() })
    setPlace(cardPlace({ x, y }, row, win()))
    // the chat moves when the window changes size, so only stay near the spot and inside
    const fit = (): void => {
      if (moved.current) return setPlace((p) => p && keepIn(p.left, p.top ?? 0, box.current))
      setPlace(cardPlace({ x: Math.min(x, window.innerWidth), y: Math.min(y, window.innerHeight) }, { top: Math.min(row.top, window.innerHeight - 28), bottom: Math.min(row.bottom, window.innerHeight) }, win()))
    }
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [x, y])
  const drag = (e: PointerEvent<HTMLElement>): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button') || !box.current) return
    const head = e.currentTarget
    const at = box.current.getBoundingClientRect()
    const [dx, dy] = [e.clientX - at.left, e.clientY - at.top]
    head.setPointerCapture(e.pointerId)
    head.onpointermove = (m) => {
      moved.current = true
      setPlace(keepIn(m.clientX - dx, m.clientY - dy, box.current))
    }
    head.onpointerup = head.onpointercancel = () => { head.onpointermove = null }
  }
  const [card, setCard] = useState<UserCard | null>(null)
  const [failed, setFailed] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    setCard(null)
    setFailed('')
    window.nnf.userCard(platform, user).then(setCard, (e) => setFailed(String(e?.message ?? e)))
  }, [platform, user.id])

  useEffect(() => {
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [onClose])

  // Busy chatters can have hundreds of messages: show a page at a time, "Show more" at the bottom.
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => setLimit(PAGE), [platform, user.id, q])
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (card?.messages ?? []).filter((m) => !t || plainText(m.parts).toLowerCase().includes(t))
  }, [card, q])
  const shown = matches.slice(0, limit)
  const left = matches.length - shown.length

  const mod = (req: ModerationRequest) => (): void => {
    window.nnf.moderate(platform, req).then(onResult, (e) => onResult({ ok: false, message: String(e) }))
  }
  const who = { userId: user.id, userName: card?.name ?? user.name }
  const self = card?.roles?.includes('Broadcaster')
  const latestLive = card?.messages.find((m) => !m.history && !m.deleted)
  const fresh = card?.createdAt !== undefined && Date.now() - card.createdAt < 30 * DAY
  const worn = card?.badges.now.filter((b) => b.title) ?? []
  const before = card?.badges.before ?? []
  // roles that already show as a badge aren't repeated as a chip
  const roles = (card?.roles ?? []).filter((r) => !worn.some((b) => b.title.toLowerCase().startsWith(r.toLowerCase())))
  const login = card?.login ?? user.login
  const twitchCard = platform === 'twitch' && channel && login ? twitchViewerCardUrl(channel, login) : null

  return (
    <aside ref={box} className="popover user-card" role="dialog" aria-label={`User card: ${user.name}`} style={place ?? { visibility: 'hidden' }}>
      <header className="uc-head" title="Drag to move" onPointerDown={drag}>
        {card?.avatar ? <img className="uc-avatar" src={card.avatar} alt="" /> : <span className="uc-avatar uc-initial">{user.name.slice(0, 1).toUpperCase()}</span>}
        <div className="uc-who">
          <h2 className={paint ? 'painted' : undefined} title={paint ? `7TV paint: ${paint.name}` : undefined} style={{ color: readable(card?.color ?? user.color ?? '', backdrop) || undefined, ...(paint && { backgroundImage: paint.image, backgroundSize: paint.size, filter: paintShadow(paint, backdrop) }) }}>{card?.name ?? user.name}</h2>
          <span className="uc-platform"><PlatformIcon platform={platform} size={14} /> {PLATFORM_LABEL[platform]}{card?.login && card.login.toLowerCase() !== (card.name ?? '').toLowerCase() ? ` · ${card.login}` : ''}</span>
        </div>
        <button className="icon-btn" aria-label="Close user card" onClick={onClose}><Icon.close /></button>
      </header>

      {!card && !failed && <p className="uc-loading">Loading…</p>}
      {failed && <div className="notice bad">{failed}</div>}

      {card && (
        <div className="uc-body">
          {(worn.length > 0 || before.length > 0 || roles.length > 0 || twitchCard) && (
            <div className="uc-badges">
              {roles.map((r) => <span key={r} className="uc-chip">{r}</span>)}
              {[...worn.map((b) => ({ b, now: true })), ...before.map((b) => ({ b, now: false }))].map(({ b, now }) => (b.url
                ? <img key={b.id} className={now ? 'now' : undefined} src={b.url} alt={b.title} title={`${b.title} · ${now ? 'on their latest message' : 'worn in your chat before'}`} width={18} height={18} />
                : <span key={b.id} className="uc-chip">{b.title}</span>))}
              {twitchCard && <button className="linkish" title="Twitch only tells apps which badges people wear. Its own card opens in your browser." onClick={() => void window.nnf.openExternal(twitchCard)}>Twitch's card ↗</button>}
            </div>
          )}
          <dl className="uc-facts">
            {card.createdAt !== undefined && <><dt>Account created</dt><dd className={fresh ? 'warn' : ''}>{date(card.createdAt)} · {age(card.createdAt)} old{fresh ? ' · new account' : ''}</dd></>}
            {card.followedAt !== undefined && <><dt>Following</dt><dd>{card.followedAt ? `Since ${date(card.followedAt)} (${age(card.followedAt)})` : 'Not following'}</dd></>}
            {card.sub !== undefined && <><dt>Subscription</dt><dd>{card.sub ? [card.sub.tier, card.sub.months ? `${card.sub.months} months` : '', card.sub.gift ? 'gifted' : ''].filter(Boolean).join(' · ') || 'Subscribed' : 'Not subscribed'}</dd></>}
            {card.gifted !== undefined && <><dt>Gifted subs</dt><dd title={card.gifted?.at ? (card.gifted.unshared ? `Twitch didn't send a total with their gift on ${date(card.gifted.at)}` : `The total Twitch sent with their gift on ${date(card.gifted.at)}`) : undefined}>
              {!card.gifted ? 'None seen yet' : card.gifted.atLeast ? <><b>{card.gifted.count.toLocaleString()} or more</b> <i>{card.gifted.unshared ? '(total not shared)' : '(exact after their next gift)'}</i></> : <b>{card.gifted.count.toLocaleString()}</b>}
            </dd></>}
            {card.bits !== undefined && <><dt>Bits used</dt><dd>{card.bits === null ? "Twitch didn't answer" : <b>{card.bits.toLocaleString()}</b>}</dd></>}
            {card.member !== undefined && <><dt>Member</dt><dd>{card.member ? 'Yes' : 'No'}</dd></>}
            {card.banned !== undefined && card.banned !== null && <><dt>Status</dt><dd className="bad">{card.banned.until ? `Timed out until ${stamp(card.banned.until)}` : 'Banned'}</dd></>}
          </dl>

          {(card.timeouts > 0 || card.bans > 0 || card.deleted > 0) && (
            <div className="uc-flags">
              {card.timeouts > 0 && <span className="uc-chip warn">Timed out {card.timeouts}×</span>}
              {card.bans > 0 && <span className="uc-chip bad">Banned {card.bans}×</span>}
              {card.deleted > 0 && <span className="uc-chip">{card.deleted} deleted</span>}
            </div>
          )}

          <div className="uc-actions">
            {latestLive && <button className="btn sm" onClick={() => { onReply(latestLive); onClose() }}>Reply</button>}
            {!self && <>
              <button className="btn ghost sm" title="Clears their messages from chat" onClick={mod({ kind: 'timeout', seconds: 1, ...who })}>Timeout 1s</button>
              <button className="btn ghost sm" onClick={mod({ kind: 'timeout', seconds: 60, ...who })}>1 min</button>
              <button className="btn ghost sm" onClick={mod({ kind: 'timeout', seconds: 600, ...who })}>10 min</button>
              <button className="btn ghost sm danger" onClick={mod({ kind: 'ban', ...who })}>Ban</button>
              {platform === 'twitch' && <button className="btn ghost sm" onClick={mod({ kind: 'shoutout', ...who })}>Shoutout</button>}
            </>}
            {card.url && <button className="btn ghost sm" onClick={() => void window.nnf.openExternal(card.url!)}>Open channel</button>}
          </div>

          <div className="uc-history">
            <div className="uc-summary">
              <b>{card.total.toLocaleString()} message{card.total === 1 ? '' : 's'}</b>
              {card.firstSeen && <> · first seen {date(card.firstSeen)}</>}
              {card.total > 0 && (card.ofStreams > 1 ? <> · in {card.streams} of your last {card.ofStreams} streams</> : <> · in this stream</>)}
            </div>
            <label className="users-filter uc-search">
              <Icon.search />
              <input placeholder="Search their messages" aria-label="Search their messages" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <ul tabIndex={0} aria-label="Their messages" onScroll={(e) => { const l = e.currentTarget; if (left > 0 && l.scrollHeight - l.scrollTop - l.clientHeight < 200) setLimit((n) => n + PAGE) }}>
              {shown.length === 0 && <li className="uc-empty">{card.total ? 'No messages match.' : 'No messages in your channel yet.'}</li>}
              {shown.map((m) => (
                <li key={m.id}>
                  <time>{stamp(m.ts)}</time>
                  {m.deleted ? <span className="deleted">[message deleted]</span> : <span className="uc-text"><Pieces parts={m.parts} /></span>}
                </li>
              ))}
            </ul>
            {!q && card.total > card.messages.length && <p className="uc-more">These are the latest {card.messages.length.toLocaleString()} of {card.total.toLocaleString()}. Search to find older ones.</p>}
          </div>
        </div>
      )}
    </aside>
  )
}

/** A dragged card stays inside the window, below the title bar. */
function keepIn(left: number, top: number, el: HTMLElement | null): Place {
  const width = el?.offsetWidth ?? 420
  const from = document.querySelector('.titlebar')?.getBoundingClientRect().bottom ?? 0
  const maxHeight = Math.min(560, window.innerHeight - from - 12)
  const height = Math.min(el?.offsetHeight ?? 0, maxHeight)
  return { width, maxHeight, left: Math.max(6, Math.min(left, window.innerWidth - width - 6)), top: Math.max(from + 6, Math.min(top, window.innerHeight - height - 6)) }
}
