import { memo, useEffect, useMemo, useState, type JSX, type MouseEvent } from 'react'
import { firstPreviewLink, plainText, speakable } from '../../shared/parts'
import { isReloginNotice, reloginDone } from '../../shared/relogin'
import { READ_ONLY, type ChatMessage, type HeldInfo, type MessagePart, type SharedChannel } from '../../shared/types'
import { Icon, PlatformIcon, PlatformLink } from './Icons'
import { ChannelPicture } from './SharedChatBar'
import { useStore } from '../lib/store'
import { login as startLogin } from '../lib/login'
import { useChannelGradient } from '../lib/channelColor'
import { mentionsStreamer } from '../lib/mentions'
import { nameColor, paintShadow, useBackdrop } from '../lib/nameColor'
import { EventCard } from './EventCard'
import { LinkPreviewFor } from './LinkPreview'
import { ModBar } from './ModBar'

function Part({ p }: { p: MessagePart }): JSX.Element {
  if (p.type === 'gif') return <img className="gif" src={p.url} alt={p.alt} title={p.alt} />
  if (p.type === 'emote') return <img className={p.giant ? 'emote giant' : 'emote'} src={p.url} alt={p.name} title={p.name} decoding="async" />
  if (p.type === 'link') return <a href={p.url} onClick={(e) => { e.preventDefault(); void window.nnf.openExternal(p.url) }}>{p.text}</a>
  return <>{p.text}</>
}

type Piece = { kind: 'part'; p: MessagePart } | { kind: 'stack'; layers: Extract<MessagePart, { type: 'emote' }>[] }

/** Zero-width emotes (7TV's RainTime etc.) stack on top of the emote before them. */
function stackParts(parts: MessagePart[]): Piece[] {
  const out: Piece[] = []
  for (const p of parts) {
    if (p.type === 'emote' && p.overlay) {
      let i = out.length - 1
      const gap = out[i]
      if (gap?.kind === 'part' && gap.p.type === 'text' && !gap.p.text.trim()) i--
      const base = out[i]
      if (base && (base.kind === 'stack' || base.p.type === 'emote')) {
        out.splice(i + 1)
        out[i] = base.kind === 'stack' ? { kind: 'stack', layers: [...base.layers, p] } : { kind: 'stack', layers: [base.p as Extract<MessagePart, { type: 'emote' }>, p] }
        continue
      }
    }
    out.push({ kind: 'part', p })
  }
  return out
}

export function Pieces({ parts }: { parts: MessagePart[] }): JSX.Element {
  return (
    <>
      {stackParts(parts).map((x, i) => x.kind === 'part'
        ? <Part key={i} p={x.p} />
        : (
          <span key={i} className="emote-stack" title={x.layers.map((l) => l.name).join(' ')}>
            {x.layers.map((l, j) => <img key={j} className={j ? 'emote layer' : l.giant ? 'emote giant' : 'emote'} src={l.url} alt={l.name} decoding="async" />)}
          </span>
        ))}
    </>
  )
}

/** "from LunaPlays" on a partner's message in a Shared Chat, in that streamer's colours. */
function FromChannel({ c }: { c: SharedChannel }): JSX.Element {
  const background = useChannelGradient(c)
  return <span className="from-channel" style={background ? { background } : undefined}>from <b>{c.name}</b></span>
}

interface Props {
  m: ChatMessage
  showPlatform: boolean
  showTime: boolean
  onMenu(e: MouseEvent, m: ChatMessage): void
  onReply(m: ChatMessage): void
  /** The ⋮ quick-actions button, with that button's place on screen. */
  onQuick(m: ChatMessage, anchor: DOMRect): void
  /** This row's quick menu is open, so its buttons stay visible. */
  quickOpen: boolean
}

/**
 * Reply / Copy / Read aloud (Speaker.bot) / ⋮ buttons that show while hovering a message. TikTok is read-only, so it gets none,
 * and held messages aren't in chat yet (Allow/Deny lives on their mod strip).
 */
function HoverActions({ m, onReply, onQuick, open }: { m: ChatMessage; onReply(m: ChatMessage): void; onQuick(m: ChatMessage, anchor: DOMRect): void; open: boolean }): JSX.Element {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])
  // same as right-click > Reply: messages from earlier sessions can be replied to as well
  const canReply = !m.held && !m.deleted
  // Speaker.bot connected: a button to hear this message
  const speaker = useStore((s) => !!s.settings?.spEnabled && s.speakerbot.status === 'connected')
  const said = speaker && !m.held ? speakable(m.parts) : ''
  const [spoken, setSpoken] = useState<boolean | null>(null)
  useEffect(() => {
    if (spoken === null) return
    const t = setTimeout(() => setSpoken(null), 1400)
    return () => clearTimeout(t)
  }, [spoken])
  const speak = (): void => {
    void window.nnf.speakerbot.speak(`${m.author.name}: ${said}`).then((r) => setSpoken(r.ok), () => setSpoken(false))
  }
  return (
    <div className={`hover-actions${open ? ' open' : ''}`} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      {canReply && <button className="ha-btn" title="Reply" aria-label={`Reply to ${m.author.name}`} onClick={() => onReply(m)}><Icon.reply /></button>}
      <button className={`ha-btn${copied ? ' done' : ''}`} title={copied ? 'Copied' : 'Copy message'} aria-label="Copy message" onClick={() => void navigator.clipboard.writeText(plainText(m.parts)).then(() => setCopied(true))}>{copied ? <Icon.check /> : <Icon.copy />}</button>
      {said && <button className={`ha-btn${spoken ? ' done' : ''}`} title={spoken ? 'Sent to Speaker.bot' : spoken === false ? "Speaker.bot didn't take it" : 'Read aloud'} aria-label="Read aloud with Speaker.bot" onClick={speak}>{spoken ? <Icon.check /> : <Icon.speak />}</button>}
      <button className="ha-btn" data-quick-toggle title="More actions" aria-label={`More actions for ${m.author.name}`} aria-haspopup="menu" aria-expanded={open} onClick={(e) => onQuick(m, e.currentTarget.getBoundingClientRect())}><Icon.more /></button>
    </div>
  )
}

/**
 * Twitch's own AutoMod notice, word for word what Twitch shows the chatter while their message
 * waits for a mod and after a mod allows it.
 */
const AUTOMOD_SAYS: Record<HeldInfo['status'], string> = {
  pending: 'Hey! Your message is being checked by mods and has not been sent.',
  allowed: 'Mods have allowed your message. Happy chatting!',
  denied: 'Mods have removed your message.',
  expired: 'Hey! Your message is being checked by mods and has not been sent.'
}

function AutoModNotice({ status }: { status: HeldInfo['status'] }): JSX.Element {
  return (
    <div className={`automod-note am-${status}`}>
      <span className="am-shield" aria-hidden="true"><Icon.shield /></span>
      <span className="am-text"><b>AutoMod</b>:<br />{AUTOMOD_SAYS[status]}</span>
    </div>
  )
}

/** Chat text only ever goes through React text nodes, so messages can't inject markup. */
export const ChatRow = memo(function ChatRow({ m, showPlatform, showTime, onMenu, onReply, onQuick, quickOpen }: Props): JSX.Element {
  const pronoun = useStore((s) => (s.settings?.showPronouns && m.platform === 'twitch' && m.author.login ? s.pronouns[m.author.login] : undefined))
  // mentions of the streamer get highlighted in the colour of the platform they came from
  const tagged = useStore((s) => mentionsStreamer(m, s.statuses[m.platform]?.mentions))
  // preview card under YouTube videos and clips, like Twitch's own chat does
  const previews = useStore((s) => s.settings?.linkPreviews ?? true)
  // Held/flagged messages never get a card, those are exactly the links we don't want to advertise.
  // A "log in again" notice fades out once the new login has the scopes it asked for.
  const reloginFixed = useStore((s) => isReloginNotice(m) && reloginDone(s.statuses[m.platform]))
  const prefs = useStore((s) => s.settings?.platformPrefs?.[m.platform])
  const backdrop = useBackdrop()
  // 7TV name paint and badge, under the same switch as the 7TV emotes
  const look = useStore((s) => (s.settings?.emoteProviders?.seventv ? s.cosmetics[`${m.platform}:${m.author.id}`] : undefined))
  const paint = look?.paint
  // Settings > Chat > Twitch > Show GIFs off: just the GIF's name in brackets
  const parts = useMemo(() => (prefs?.showGifs === false && m.parts.some((p) => p.type === 'gif')
    ? m.parts.map((p): MessagePart => (p.type === 'gif' ? { type: 'text', text: `[GIF: ${p.alt}]` } : p))
    : m.parts), [prefs?.showGifs, m.parts])
  const starred = useStore((s) => !!m.author.id && `${m.platform}:${m.author.id}` in (s.settings?.highlightedUsers ?? {}))
  const previewUrl = useMemo(() => (previews && !m.deleted && !m.held && !m.flag ? firstPreviewLink(m.parts) : null), [previews, m.deleted, m.held, m.flag, m.parts])
  if (m.divider) return <div className="history-divider" role="separator"><span>{m.divider}</span></div>
  if (m.event) return <div className="row kind-event"><EventCard e={m.event} /></div>
  if (m.kind === 'system') {
    return (
      <div className={`row kind-system sys-${m.platform}${reloginFixed ? ' relogin-done' : ''}`}>
        <PlatformIcon platform={m.platform} size={16} />
        <span>{plainText(m.parts)}</span>
        {isReloginNotice(m) && !reloginFixed && <button className="btn sm" onClick={() => void startLogin(m.platform)}>Log in again</button>}
      </div>
    )
  }
  const mod = m.held ? ` held held-${m.held.status}` : m.flag ? ` flagged flagged-${m.flag.kind}` : ''
  return (
    <div className={`row kind-${m.kind}${m.firstTime ? ' first' : ''}${m.effect ? ` effect-${m.effect}` : ''}${m.effectId ? ` fx-${m.effectId.replace(/[^w-]/g, '')}` : ''}${tagged && !mod ? ` mention mention-${m.platform}` : ''}${starred && !mod && !tagged ? ` user-hl` : ''}${quickOpen ? ' quick-open' : ''}${mod}`} onContextMenu={(e) => onMenu(e, m)}>
      {(m.held || m.flag) && <ModBar m={m} />}
      {m.reply && (
        <div className="reply"><Icon.reply /> Replying to <b>{m.reply.author}</b>: {m.reply.text}</div>
      )}
      {(m.label || m.firstTime) && <div className="tag">{m.label ?? 'FIRST WORDS'}</div>}
      <div className="line">
        {showTime && <time>{new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>}
        {showPlatform && <PlatformLink platform={m.platform} size={16} />}
        {m.shared && <ChannelPicture c={m.shared} title={`From ${m.shared.name}'s chat`} />}
        {(m.author.badges ?? []).map((b, i) => (b.url
          ? <img key={i} className="badge" src={b.url} alt={b.title} title={b.title} />
          : <span key={i} className="badge-text" title={b.title}>{b.title.slice(0, 1)}</span>))}
        {look?.badge?.url && <img className="badge" src={look.badge.url} alt={look.badge.title} title={look.badge.title} />}
        {pronoun && <span className="pronoun" title="Pronouns">{pronoun}</span>}
        <button
          className={paint ? 'name painted' : 'name'}
          style={{ color: nameColor(m, prefs, backdrop), ...(paint && { backgroundImage: paint.image, backgroundSize: paint.size, filter: paintShadow(paint, backdrop) }) }}
          title={paint ? `7TV paint: ${paint.name}. Click for user card, right-click for moderation` : 'Click for user card, right-click for moderation'} onClick={(e) => onMenu(e, m)}>{m.author.name}</button>
        {m.shared?.name && <FromChannel c={m.shared} />}
        <span className="colon">: </span>
        {m.deleted
          ? <span className="deleted" title={plainText(m.parts)}>[message deleted]</span>
          : <span className={m.kind === 'action' ? 'body action' : 'body'}><Pieces parts={parts} /></span>}
      </div>
      {m.held && m.platform === 'twitch' && <AutoModNotice status={m.held.status} />}
      {previewUrl && <LinkPreviewFor url={previewUrl} />}
      {!READ_ONLY.includes(m.platform) && !m.held && <HoverActions m={m} onReply={onReply} onQuick={onQuick} open={quickOpen} />}
    </div>
  )
})
