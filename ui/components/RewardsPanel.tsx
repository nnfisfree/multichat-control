import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react'
import { PLATFORM_LABEL, type PanelColors, type PanelSite, type PanelState, type Platform } from '../../shared/types'
import { Icon, PlatformIcon } from './Icons'
import { useStore } from '../lib/store'
import { skinById } from '../styles/skins'

const SITES: PanelSite[] = ['twitch', 'kick']
const KEY = 'nnf.rewards'
const FOOT: Record<PanelSite, { note: string; label: string; url: string }> = {
  twitch: { note: 'Power-ups spend real Bits.', label: 'Manage on Twitch', url: 'https://dashboard.twitch.tv/viewer-rewards/channel-points/rewards' },
  kick: { note: 'Channel points are free to use.', label: 'Open Kick dashboard', url: 'https://dashboard.kick.com/' }
}

interface Saved { site: PanelSite; pinned: boolean }

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null
    return { site: v?.site === 'kick' ? 'kick' : 'twitch', pinned: v?.pinned === true }
  } catch {
    return { site: 'twitch', pinned: false }
  }
}

function skinColors(id: string | undefined, rounding: number): PanelColors {
  const vars = skinById(id).vars
  const v = (name: string): string => vars[name] ?? ''
  return {
    window: v('--window'), base: v('--solid'), alt: v('--solid-2'), text: v('--text'), muted: v('--muted'),
    accent: v('--purple'), accentHover: v('--purple-2'), onAccent: v('--on-accent'), line: v('--line'), round: rounding / 100
  }
}

function balance(site: PanelSite, s: PanelState): string {
  if (s.signedIn === false) return 'Sign in once'
  const parts = [s.points && `${s.points} points`, s.bits && `${s.bits} Bits`].filter(Boolean)
  return parts.join(' · ') || (site === 'twitch' ? 'Rewards & Power-ups' : 'Channel points')
}

/** Only holds the space. The real Twitch or Kick page sits on top of it. */

export function RewardsPanel({ scope, onClose }: { scope: Platform | 'all'; onClose(): void }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const [saved, setSaved] = useState(load)
  const [site, setSite] = useState<PanelSite>(scope === 'twitch' || scope === 'kick' ? scope : saved.site)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const skin = useStore((s) => s.settings?.theme)
  const rounding = useStore((s) => s.settings?.cornerRounding ?? 0)
  const panels = useStore((s) => s.panels)
  const status = useStore((s) => s.statuses[site]?.status)

  const save = (next: Saved): void => {
    setSaved(next)
    localStorage.setItem(KEY, JSON.stringify(next))
  }
  const pick = (next: PanelSite): void => {
    setError('')
    setSite(next)
    save({ ...saved, site: next })
  }

  // they used a reward, so close this

  const redeemed = useStore((s) => s.selfRedeemAt)
  const lastRedeem = useRef(redeemed)
  useEffect(() => {
    if (redeemed === lastRedeem.current) return
    lastRedeem.current = redeemed
    if (!saved.pinned) onClose()
  }, [redeemed, saved.pinned, onClose])

  // status is here so it tries again once that platform is connected

  useEffect(() => {
    const el = host.current!
    let gone = false
    const place = (): void => {
      const r = el.getBoundingClientRect()
      window.nnf.showPanel(site, { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), colors: skinColors(skin, rounding) })
        .then((res) => { if (!gone) setError(res.ok ? '' : res.message ?? 'Could not open the panel.') }, () => { if (!gone) setError('Could not open the panel.') })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    window.addEventListener('resize', place)
    return () => {
      gone = true
      ro.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [site, skin, rounding, status])
  useEffect(() => () => void window.nnf.hidePanel(), [])

  useEffect(() => {
    void window.nnf.findReward(site, query)
    return () => void window.nnf.findReward(site, '')
  }, [site, query])

  const foot = FOOT[site]
  return (
    <div className="popover rewards" data-site={site} role="dialog" aria-label="Rewards">
      <div className="rw-head">
        <h2>Rewards</h2>
        <div className="grow" />
        <button className={saved.pinned ? 'icon-btn on' : 'icon-btn'} aria-pressed={saved.pinned} aria-label="Keep open after a redeem" title={saved.pinned ? 'Stays open after a redeem' : 'Keep open after a redeem'} onClick={() => save({ ...saved, pinned: !saved.pinned })}><Icon.pin /></button>
        <button className="icon-btn" aria-label="Reload rewards" title="Reload" onClick={() => void window.nnf.reloadPanel(site)}><Icon.reload /></button>
        <button className="icon-btn" aria-label="Close rewards" title="Close" onClick={onClose}><Icon.close /></button>
      </div>
      <div className="rw-switch" role="tablist" aria-label="Platform" style={{ '--at': SITES.indexOf(site) } as CSSProperties}>
        {SITES.map((s) => (
          <button key={s} role="tab" aria-selected={s === site} className={s === site ? `${s} on` : s} onClick={() => pick(s)}>
            <PlatformIcon platform={s} size={22} />
            <span><b>{PLATFORM_LABEL[s]}</b><small>{balance(s, panels[s])}</small></span>
          </button>
        ))}
      </div>
      <label className="rw-find">
        <Icon.search />
        <input value={query} maxLength={60} placeholder="Find a reward" aria-label="Find a reward" onChange={(e) => setQuery(e.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><Icon.close /></button>}
      </label>
      <div className="rewards-host" ref={host}>
        {error && <div className="rw-empty" role="alert"><PlatformIcon platform={site} size={34} /><p>{error}</p></div>}
      </div>
      <div className="rw-foot">
        <span>{foot.note}</span>
        <button onClick={() => void window.nnf.openExternal(foot.url)}>{foot.label} <Icon.external /></button>
      </div>
    </div>
  )
}
