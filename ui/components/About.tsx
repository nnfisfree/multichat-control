import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react'
import logo from '../../assets/logo.webp'
import { BmcLogo, PlatformIcon } from './Icons'
import { BMC_URL, GithubMark, SPONSOR_URL, SponsorHeart, SupportPill } from './SupportPill'
import { BUNDLED_SUPPORTERS, SUPPORTERS_URL, cleanSupporters, type Supporter } from '../../shared/supporters'
import { ANONYMOUS } from '../../shared/moderation'
import type { Platform } from '../../shared/types'
import { useStore } from '../lib/store'
import { ScrollRow } from './ScrollRow'
import { WidgetStrip } from './WidgetStrip'

const open = (url: string) => (): void => void window.nnf.openExternal(url)

const money = (s: Supporter): string =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency, minimumFractionDigits: s.amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(s.amount)

// always the same colours for the same name

const hue = (name: string): number => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360

function SupporterAvatar({ s }: { s: Supporter }): JSX.Element {
  const [broken, setBroken] = useState(false)
  const h = hue(s.name)
  const initials = s.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'
  return (
    <span className="sup-avatar">
      {s.avatar && !broken
        ? <img src={s.avatar} alt="" width={64} height={64} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : <span className="sup-initials" style={{ background: `linear-gradient(135deg, hsl(${h} 70% 45%), hsl(${(h + 50) % 360} 75% 35%))` }}>{s.name === ANONYMOUS ? '🤍' : initials}</span>}
    </span>
  )
}

const CACHE_KEY = 'nnf.supporters'

// the saved list first, then the one from GitHub

const RECHECK_MS = 5 * 60 * 1000
let latest: Supporter[] | null = null
let loading: Promise<Supporter[] | null> | null = null
let checkedAt = 0

function cached(): Supporter[] | null {
  try {
    return cleanSupporters(JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'))
  } catch {
    return null
  }
}

function fetchSupporters(): Promise<Supporter[] | null> {
  if (loading && Date.now() - checkedAt > RECHECK_MS - 5000) loading = null
  if (!loading) checkedAt = Date.now()
  loading ??= (async () => {
    try {
      const res = await fetch(SUPPORTERS_URL, { cache: 'no-cache', signal: AbortSignal.timeout(8000) })
      const list = res.ok ? cleanSupporters(await res.json()) : null
      if (list) {
        latest = list
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)) } catch {

          // private mode

        }
      }
      return list
    } catch {

      // offline, try again next time

      loading = null
      return null
    }
  })()
  return loading
}

// the demo only shows the built-in list

const demoSupporters = (): Supporter[] => BUNDLED_SUPPORTERS

function useSupporters(): Supporter[] {
  const demo = useStore((s) => !!s.boot?.demo)
  const [list, setList] = useState<Supporter[]>(() => (demo ? demoSupporters() : latest ?? cached() ?? BUNDLED_SUPPORTERS))
  useEffect(() => {
    if (demo) return
    let alive = true
    const check = (): void => void fetchSupporters().then((l) => { if (alive && l) setList(l) })
    check()

    // new supporters show up while the page is open

    const timer = setInterval(check, RECHECK_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [demo])
  return list
}

function Collaborators({ list }: { list: Supporter[] }): JSX.Element | null {
  if (!list.length) return null
  return (
    <section aria-label="Collaborators">
      <div className="about-row"><span className="about-kicker">Building this with me</span></div>
      <div className="collab-list">
        {list.map((s, i) => (
          <article key={`${s.name}-${i}`} className="collab-card">
            <button className="collab-face" title={s.url ? `Open ${s.name}'s profile` : s.name} disabled={!s.url} onClick={s.url ? open(s.url) : undefined}><SupporterAvatar s={s} /></button>
            <div className="collab-info">
              <button className="collab-name" disabled={!s.url} onClick={s.url ? open(s.url) : undefined}>{s.name}</button>
              <div className="collab-role">
                {s.title && <b>{s.title}</b>}
                {!!s.projects?.length && <>
                  <span>{s.title ? 'creator of' : 'Creator of'}</span>
                  {s.projects.map((pr) => (
                    <button key={pr.name} disabled={!pr.url} title={pr.url ? `Open ${pr.name} on GitHub` : pr.name} onClick={pr.url ? open(pr.url) : undefined}><GithubMark /> {pr.name}{pr.url && ' ↗'}</button>
                  ))}
                </>}
              </div>
            </div>
            {s.amount > 0 && <span className="collab-amount" title="Donated">{money(s)}</span>}
          </article>
        ))}
      </div>
    </section>
  )
}

const SEATS = 6

/** biggest first, then a seat for the next one */

function SupporterWall({ list }: { list: Supporter[] }): JSX.Element {
  return (
    <section aria-label="Supporters">
      <div className="about-row">
        <span className="about-kicker">Wall of supporters</span>
        <span className="sup-count">{list.length ? `${list.length} ${list.length === 1 ? 'hero' : 'heroes'}` : '0 heroes so far'}</span>
      </div>
      <ScrollRow className="sup-row" label="supporters">
        {list.map((s, i) => (
          <button key={`${s.name}-${i}`} className={i === 0 ? 'sup-card top' : 'sup-card'} title={s.url ? `Open ${s.name}'s profile` : s.name} disabled={!s.url} onClick={s.url ? open(s.url) : undefined}>
            {i === 0 && <span className="sup-crown" aria-label="Top supporter">👑</span>}
            <SupporterAvatar s={s} />
            <b className="sup-name">{s.name}</b>
            {s.title && <span className="sup-title" title={s.title}>{s.title}</span>}
            <span className="sup-amount">{s.source === 'github' && <span className="sup-gh" title="GitHub Sponsor"><GithubMark /></span>}{money(s)}</span>
            {s.message && <span className="sup-msg" title={s.message}>“{s.message}”</span>}
          </button>
        ))}
        <button className="sup-card next" onClick={open(SPONSOR_URL)} title="Sponsor the project on GitHub: you'll show up here by yourself">
          <span className="sup-avatar empty" aria-hidden="true">?</span>
          <b className="sup-name">Wanna be next?</b>
          <span className="sup-cta">Sponsor <SponsorHeart size={10} /></span>
        </button>
        {Array.from({ length: Math.max(0, SEATS - 1 - list.length) }, (_, i) => <span key={i} className="sup-card ghost" aria-hidden="true"><i /><i /><i /></span>)}
      </ScrollRow>
    </section>
  )
}

const SITE_URL = 'https://multichat.nonamefound.lol/'

function TellFriend(): JSX.Element {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <button className="about-link" style={{ '--c': 'var(--blue-2)' } as CSSProperties} title="Copies the website's address" onClick={() => void navigator.clipboard.writeText(SITE_URL).then(() => setCopied(true), () => {})}>
      <span aria-live="polite">{copied ? '✅ Link copied' : '📣 Tell a friend'}</span>
    </button>
  )
}

function SupportPage(): JSX.Element {
  const all = useSupporters()
  return (
    <>
      <div className="sup-duo">
        <section className="sup-letter">
          <header>
            <img src={logo} alt="" draggable={false} />
            <div><h2>NoNameFound</h2><div className="story-role">the guy behind the app</div></div>
          </header>
          <p>MultichatControl is a <b>passion project</b> I build in my spare time, with way too much coffee. ☕</p>
          <p>If it makes your streaming life a little easier, even the price of a coffee helps me add features, fix bugs and keep it <b>free and open source for everyone</b>.</p>
          <p>Donations are always optional: everyone gets the same features.</p>
          <p className="story-pull">Every little bit means the world to me.</p>
        </section>
        <section className="sup-pay" aria-label="Become a sponsor">
          <SponsorHeart size={54} />
          <h2>Become a sponsor</h2>
          <span title="No GitHub account? You can make one with Google or Apple.">One-time or monthly, any amount</span>
          <SupportPill />
          <small>or</small>
          <button className="sup-bmc" onClick={open(BMC_URL)}><BmcLogo size={18} /> Buy Me a Coffee</button>
          <p>Sponsors join the wall by themselves. Buy Me a Coffee tips don't, because that's also my stream tip jar.</p>
        </section>
      </div>
      <Collaborators list={all.filter((s) => s.collaborator)} />
      <SupporterWall list={all.filter((s) => !s.collaborator).sort((a, b) => b.amount - a.amount)} />
      <div className="about-row"><span className="about-kicker">Can't donate? This helps just as much</span></div>
      <div className="about-links center">
        <TellFriend />
        <button className="about-link" style={{ '--c': 'var(--bad)' } as CSSProperties} onClick={open(`${REPO_URL}/issues/new`)}>🐛 Report a bug</button>
        <button className="about-link" style={{ '--c': 'var(--orange)' } as CSSProperties} onClick={open(`${REPO_URL}/issues/new`)}>💡 Suggest a feature</button>
      </div>
    </>
  )
}

const REPO_URL = 'https://github.com/nnfisfree/multichat-control'

// the platforms' own colours, from theme.css

const LINKS: { name: string; handle?: string; url: string; color: string; platform?: Platform }[] = [
  { name: 'Twitch', handle: 'nonamefound', url: 'https://www.twitch.tv/nonamefound', color: 'var(--twitch)', platform: 'twitch' },
  { name: 'YouTube', handle: '@NoNameFoundTV', url: 'https://www.youtube.com/@NoNameFoundTV', color: 'var(--youtube)', platform: 'youtube' },
  { name: 'Kick', handle: 'nonameonlive', url: 'https://kick.com/nonameonlive', color: 'var(--kick)', platform: 'kick' }
]

// add every release at the end, only the last five are shown

const TIMELINE: { version: string; date: string; what: string; star?: [big: string, small: string] }[] = [
  { version: '0.8.6', date: 'Dec 20', what: 'Always on Top' },
  { version: '0.8.7', date: 'Dec 21', what: 'Gift bombs in one row' },
  { version: '0.9', date: 'Dec 27', what: 'Twitch Shared Chat' },
  { version: '1.0.1', date: 'Dec 30', what: 'First official release', star: ['100× YouTube quota', '1,010,000 units a day'] },
  { version: '1.1.0', date: 'Jan 1', what: 'New bottom bar, Kick rewards' }
]
const LATEST = TIMELINE.slice(-5)
const STAR = LATEST.find((r) => r.star)

// update every release, yes, by hand

const EXE_SIZE = '8.5 MB'

function LinkButton({ name, handle, url, color, platform }: (typeof LINKS)[number]): JSX.Element {
  return (
    <button className="about-link" style={{ '--c': color } as CSSProperties} title={url} onClick={open(url)}>
      {platform ? <span className="about-link-logo"><PlatformIcon platform={platform} size={18} /></span> : <span className="about-link-dot" aria-hidden="true" />}{name}{handle && <small>{handle}</small>}
    </button>
  )
}

const FEATURES: [string, string, string][] = [
  ['🆓', '100% Free', 'No subscriptions, hidden fees, or paywalls.'],
  ['💻', 'Open Source', 'Anyone can explore the code, contribute, improve it, or learn from it.'],
  ['🔒', 'Privacy First', 'No tracking, no harvesting, no collecting your personal data. Period.'],
  ['🎮', 'Made by a Streamer, for Streamers', 'Built from real streaming needs, not corporate decisions.']
]

// the author's own words, don't change them

const CHAPTERS: { id: string; label: ReactNode; body: () => JSX.Element }[] = [
  {
    id: 'story',
    label: 'My Story',
    body: () => (
      <>
        <header className="story-hero">
          <img src={logo} alt="NoNameFound logo" />
          <h2>NoNameFound</h2>
          <div className="story-role">streamer · IT engineer</div>
          <div className="story-chips">
            <span>🐧 Linux, obviously</span>
            <span>💜 On Twitch since 2017</span>
            <span className="fun">🌾 Korean farmer</span>
          </div>
          <p>Hey there! I'm <b>NoNameFound</b>, just a streamer like you. Not a big company or a team of developers, just one guy who enjoys building things and sharing them. I tried different tools to manage my stream, but none of them perfectly fit my needs.</p>
          <p className="story-pull">So, one day, I thought: "Why not just build my own?"</p>
          <div className="about-links center">{LINKS.map((l) => <LinkButton key={l.name} {...l} />)}</div>
        </header>
        <WidgetStrip />
        <div className="about-row">
          <span className="about-kicker">Fresh from the keyboard · our last five releases</span>
          {STAR && <span className="rel-star" title={STAR.star![1]}>{STAR.star![0]} in {STAR.version}</span>}
        </div>
        <ol className="rel-row">
          {LATEST.map((r, i) => (
            <li key={r.version} className={i === LATEST.length - 1 ? 'now' : ''}><b>{r.version}</b> <span className="rel-date">{r.date}</span><span className="rel-what">{r.what}</span></li>
          ))}
        </ol>
      </>
    )
  },
  {
    id: 'free',
    label: 'Free & Open',
    body: () => (
      <>
        <header className="story-hero free-hero">
          <SponsorHeart size={46} />
          <h2>Free, Open Source, and Privacy First</h2>
          <p>I strongly believe that useful software should be accessible to everyone. That's why <b>MultichatControl is completely FREE and OPEN SOURCE</b>, and it always will be.</p>
          <div className="free-stats">
            {([['0 €', 'forever'], ['0', 'trackers or ads'], ['0', 'servers of mine'], ['MIT', 'licence'], ['1 file', `${EXE_SIZE}, no install`]] as const).map(([big, small]) => (
              <div key={small}><b>{big}</b><span>{small}</span></div>
            ))}
          </div>
        </header>
        <div className="about-cards">
          {FEATURES.map(([icon, title, text]) => (
            <div key={title} className="about-card"><b><span aria-hidden="true">{icon}</span> {title}</b><span>{text}</span></div>
          ))}
        </div>
        <div className="about-row free-row"><span className="about-kicker">Where your data lives</span></div>
        <div className="free-data">
          <div className="free-panel">
            <h4>💻 Stays on your PC</h4>
            <ul>
              <li>Your logins, encrypted by Windows <small>(only your Windows account can open them)</small></li>
              <li>Chat history, events and settings, in the folder next to the app</li>
              <li>YouTube chat is deleted after 30 days by itself</li>
              <li>Delete the folder and everything is gone</li>
            </ul>
          </div>
          <div className="free-panel out">
            <h4>🌐 The app only talks to</h4>
            <ul>
              <li>The platforms and services <b>you</b> connect</li>
              <li>Emote and pronoun services, while they're on</li>
              <li>GitHub, to check for updates</li>
              <li>Never to me: there's no server in between</li>
            </ul>
          </div>
        </div>
        <p className="free-end"><b className="story-pull">Your data belongs to you, not to me.</b><br />I have absolutely no interest in collecting, monitoring, or selling anyone's information.</p>
        <span className="about-kicker free-tag">Just a useful tool, built with passion, shared with everyone</span>
        <div className="about-links center">
          <LinkButton name="Read the code on GitHub" url={REPO_URL} color="var(--text)" />
          <LinkButton name="Privacy policy" url="https://multichat.nonamefound.lol/privacy/" color="var(--good)" />
          <LinkButton name="Report a bug or idea" url={`${REPO_URL}/issues`} color="var(--orange)" />
        </div>
      </>
    )
  },
  {
    id: 'support',
    label: 'Support',
    body: () => <SupportPage />
  },
  {
    id: 'memory',
    label: <>🕊️ In Memory</>,
    body: () => (
      <section className="memorial" aria-label="In Loving Memory">
        <header className="memorial-head">
          <span className="memorial-dove" aria-hidden="true">🕊️</span>
          <h2>In Loving Memory</h2>
          <p><b>This project is lovingly dedicated to my beloved Dad, Francesco, and my beloved Mum, Adriana.</b></p>
        </header>
        <div className="memorial-pair">
          {([['Francesco', 'Dad'], ['Adriana', 'Mum']] as const).map(([name, who]) => (
            <div key={name} className="memorial-person">
              <div className="memorial-candle" aria-hidden="true"><i /></div>
              <b>{name}</b><span>{who}</span>
            </div>
          ))}
        </div>
        <div className="memorial-words">
          <p>Everything I create carries a little piece of you both.</p>
          <p>Your love, your memories, and everything you taught me will forever remain part of who I am and everything I do.</p>
          <p className="memorial-heart"><b>Forever loved, never forgotten, and always in my heart. ❤️</b></p>
          <p className="memorial-always"><i>For you, Dad Francesco and Mum Adriana. Always.</i> ❤️🕊️❤️</p>
          <p className="memorial-signature">Your son, Omar ❤️</p>
        </div>
      </section>
    )
  }
]

export function About({ chapter: start }: { chapter?: string } = {}): JSX.Element {
  const [chapter, setChapter] = useState(CHAPTERS.some((c) => c.id === start) ? start! : CHAPTERS[0].id)
  const page = useRef<HTMLDivElement>(null)
  const current = CHAPTERS.find((c) => c.id === chapter) ?? CHAPTERS[0]
  const pick = (id: string): void => {
    setChapter(id)
    page.current?.scrollTo({ top: 0 })
  }
  return (
    <div className="about-page">
      <nav className="about-chapters" role="tablist" aria-label="About chapters">
        {CHAPTERS.map((c) => (
          <button key={c.id} role="tab" aria-selected={c.id === chapter} className={c.id === chapter ? 'on' : ''} onClick={() => pick(c.id)}>{c.label}</button>
        ))}
      </nav>
      <div className="about-body" ref={page} role="tabpanel">
        <div className="about-inner"><current.body /></div>
      </div>
    </div>
  )
}
