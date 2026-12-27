import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react'
import logo from '../../assets/logo.webp'
import { BmcLogo } from './Icons'
import { BMC_URL, GithubMark, SPONSOR_URL, SponsorHeart, SupportPill } from './SupportPill'
import { BUNDLED_SUPPORTERS, SUPPORTERS_URL, cleanSupporters, type Supporter } from '../../shared/supporters'
import { ANONYMOUS } from '../../shared/moderation'
import { useStore } from '../lib/store'


const open = (url: string) => (): void => void window.nnf.openExternal(url)

function SupportButtons(): JSX.Element {
  return (
    <div className="support-buttons">
      <button className="support-btn bmc" onClick={open(BMC_URL)}><BmcLogo size={20} /> Buy Me a Coffee</button>
    </div>
  )
}

const money = (s: Supporter): string =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: s.currency, minimumFractionDigits: s.amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(s.amount)

// a stable pair of colours per name, for supporters without a picture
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
// The wall shows the cached (or built-in) list right away, then whatever GitHub has. Checked again
// when the page is opened and the last check is older than this.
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
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 8000)
      const res = await fetch(SUPPORTERS_URL, { cache: 'no-cache', signal: ctl.signal })
      clearTimeout(t)
      const list = res.ok ? cleanSupporters(await res.json()) : null
      if (list) {
        latest = list
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)) } catch { /* private mode etc. */ }
      }
      return list
    } catch {
      // offline or GitHub unreachable: keep what we have, try again next time the page opens
      loading = null
      return null
    }
  })()
  return loading
}

// Demo mode doesn't fetch from GitHub; it shows the list built into the app.
const demoSupporters = (): Supporter[] => BUNDLED_SUPPORTERS

/** The supporters list from GitHub, falling back to the last one seen, then the built-in one. */
function useSupporters(): Supporter[] {
  const demo = useStore((s) => !!s.boot?.demo)
  const [list, setList] = useState<Supporter[]>(() => (demo ? demoSupporters() : latest ?? cached() ?? BUNDLED_SUPPORTERS))
  useEffect(() => {
    if (demo) return
    let alive = true
    const check = (): void => void fetchSupporters().then((l) => { if (alive && l) setList(l) })
    check()
    // keeps checking while the page stays open, so a new supporter pops in without reopening it
    const timer = setInterval(check, RECHECK_MS)
    return () => { alive = false; clearInterval(timer) }
  }, [demo])
  return list
}

/** People who helped build the project. Their own section, no amounts. Hidden when there are none. */
function Collaborators({ list }: { list: Supporter[] }): JSX.Element | null {
  if (!list.length) return null
  return (
    <section className="sup-wall collab" aria-label="Collaborators">
      <header className="sup-head">
        <h3>🛠️ Collaborators</h3>
        <span className="sup-count">Thank you for building this with me</span>
      </header>
      <div className="collab-list">
        {list.map((s, i) => (
          <article key={`${s.name}-${i}`} className="collab-card">
            <button className="collab-face" title={s.url ? `Open ${s.name}'s profile` : s.name} disabled={!s.url} onClick={s.url ? open(s.url) : undefined}>
              <span className="sup-crown" aria-hidden="true">👑</span>
              <SupporterAvatar s={s} />
            </button>
            <div className="collab-info">
              <button className="collab-name" disabled={!s.url} onClick={s.url ? open(s.url) : undefined}>{s.name}</button>
              <div className="collab-role">
                {s.title && <span className="collab-badge">{s.title}</span>}
                {!!s.projects?.length && <>
                  <span className="collab-of">{s.title ? '& creator of' : 'Creator of'}</span>
                  {s.projects.map((pr) => (
                    <button key={pr.name} className="collab-repo" disabled={!pr.url} title={pr.url ? `Open ${pr.name} on GitHub` : pr.name} onClick={pr.url ? open(pr.url) : undefined}>
                      <GithubMark /> {pr.name}{pr.url && <span className="collab-arrow" aria-hidden="true">↗</span>}
                    </button>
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

/** Approved supporters, biggest first, then an open seat for whoever's next. Collaborators get their own section above. */
function SupporterWall(): JSX.Element {
  const all = useSupporters()
  const list = all.filter((s) => !s.collaborator).sort((a, b) => b.amount - a.amount)
  return (
    <>
    <Collaborators list={all.filter((s) => s.collaborator)} />
    <section className="sup-wall" aria-label="Supporters">
      <header className="sup-head">
        <h3>💜 Wall of Supporters</h3>
        <span className="sup-count">{list.length} {list.length === 1 ? 'hero' : 'heroes'}</span>
      </header>
      <div className="sup-grid">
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
          <span className="sup-cta">Sponsor on GitHub <SponsorHeart size={10} /></span>
        </button>
      </div>
    </section>
    </>
  )
}

const REPO_URL = 'https://github.com/nnfisfree/multichat-control'

// Colours are the platforms' own (var names from theme.css).
const LINKS: { name: string; handle?: string; url: string; color: string }[] = [
  { name: 'Twitch', handle: 'nonamefound', url: 'https://www.twitch.tv/nonamefound', color: 'var(--twitch)' },
  { name: 'YouTube', handle: '@NoNameFoundTV', url: 'https://www.youtube.com/@NoNameFoundTV', color: 'var(--youtube)' },
  { name: 'Kick', handle: 'nonameonlive', url: 'https://kick.com/nonameonlive', color: 'var(--kick)' },
  { name: 'GitHub', handle: 'nnfisfree', url: 'https://github.com/nnfisfree', color: 'var(--text)' },
  { name: 'nonamefound.lol', url: 'https://nonamefound.lol/', color: 'var(--blue)' }
]

// Update every release when a version is worth a dot: the last one is "now".
const TIMELINE: [version: string, date: string, what: string][] = [
  ['First release', 'Nov 7', 'NNF MultiChat'],
  ['0.2', 'Nov 10', 'Rebuilt, lighter'],
  ['0.4', 'Nov 20', 'TikTok LIVE'],
  ['0.5', 'Nov 25', 'StreamElements & Streamlabs'],
  ['0.6', 'Nov 30', 'Speaker.bot, pop‑ups'],
  ['0.7', 'Dec 4', 'Status dock'],
  ['0.7.5', 'Dec 7', 'Verified by Google'],
  ['0.7.6', 'Dec 9', 'AutoMod notices'],
  ['0.8.1', 'Dec 10', 'Twitch Piñatas'],
  ['0.8.2', 'Dec 13', 'Chat search, signed updates'],
  ['0.8.3', 'Dec 15', 'Microsoft Store'],
  ['0.8.4', 'Dec 17', 'A calmer look'],
  ['0.8.5', 'Dec 17', 'Streamer.bot actions'],
  ['0.8.6', 'Dec 20', 'Always on Top'],
  ['0.8.7', 'Dec 21', 'Gift bombs in one row'],
  ['0.9', 'Dec 27', 'Twitch Shared Chat']
]
// Update every release: shown on the timeline and in Free & Open.
const RELEASES = 40
const EXE_SIZE = '8.9 MB'

function LinkButton({ name, handle, url, color }: (typeof LINKS)[number]): JSX.Element {
  return (
    <button className="about-link" style={{ '--c': color } as CSSProperties} title={url} onClick={open(url)}>
      <span className="about-link-dot" aria-hidden="true" />{name}{handle && <small>{handle}</small>}
    </button>
  )
}

/** The neofetch box, like the terminal on nonamefound.lol. */
function Neofetch(): JSX.Element {
  const version = useStore((s) => s.boot?.version ?? '')
  const rows: [string, string][] = [
    ['OS', 'Linux, obviously'], ['Role', 'streamer · IT engineer'], ['Live on', 'Twitch · YouTube · Kick'],
    ['Since', '2017'], ['Loves', 'coding, streaming, gaming'], ['Building', `MultichatControl ${version}`.trim()], ['Web', 'nonamefound.lol']
  ]
  return (
    <div className="about-term" aria-label="About NoNameFound, terminal style">
      <div className="about-term-bar" aria-hidden="true"><i /><i /><i /><span>kitty — nnf@nonamefound</span></div>
      <pre>
        <span className="t-prompt">nnf@nonamefound ~ &gt;</span> neofetch{'\n'}
        <span className="t-head">NoNameFound</span>{'\n'}-----------{'\n'}
        {rows.map(([k, v]) => <span key={k}><span className="t-key">{k.padEnd(10)}</span>{v}{'\n'}</span>)}
        <span className="t-prompt">nnf@nonamefound ~ &gt;</span> <span className="t-cursor" />
      </pre>
    </div>
  )
}

const FEATURES: [string, string, string][] = [
  ['🆓', '100% Free', 'No subscriptions, hidden fees, or paywalls.'],
  ['💻', 'Open Source', 'Anyone can explore the code, contribute, improve it, or learn from it.'],
  ['🔒', 'Privacy First', 'No tracking, no harvesting, no collecting your personal data. Period.'],
  ['🎮', 'Made by a Streamer, for Streamers', 'Built from real streaming needs, not corporate decisions.']
]

// Author's own words, keep them exactly as written.
const CHAPTERS: { id: string; label: ReactNode; body: () => JSX.Element }[] = [
  {
    id: 'story',
    label: 'My Story',
    body: () => (
      <>
        <header className="story-hero">
          <img src={logo} alt="NoNameFound logo" />
          <div>
            <h2>NoNameFound</h2>
            <div className="story-role">streamer · IT engineer</div>
            <div className="story-chips">
              <span>🐧 Linux, obviously</span>
              <span>💜 On Twitch since 2017</span>
              <span>⌨️ coding · 📡 streaming · 🎮 gaming</span>
              <span className="fun">🌾 Korean farmer (says my Twitch bio)</span>
            </div>
          </div>
        </header>
        <div className="story-two">
          <div>
            <h3>👋 Who Am I?</h3>
            <p>Hey there! I'm <b>NoNameFound</b>, just a streamer like you, a passionate <b>Linux enthusiast</b>, and someone who loves <b>coding, streaming, and gaming</b>.</p>
            <p>I'm not a big company or a team of developers. I'm just one guy who enjoys building things, solving problems, and sharing what he creates with others.</p>
          </div>
          <Neofetch />
        </div>
        <h3>💡 Why I Created MultichatControl</h3>
        <p>The idea behind <b>MultichatControl</b> came from a simple frustration: I tried different tools and applications to manage my streaming experience, but none of them perfectly fit my needs.</p>
        <p>There was always something missing, something I wished worked differently, or a feature I really wanted.</p>
        <p className="story-pull">So, one day, I thought: "Why not just build my own?"</p>
        <p>And that's how MultichatControl was born.</p>
        <p>What started as a personal project became something I wanted to share with the entire streaming community. Because if I needed a tool like this, chances are someone else does too!</p>
        <span className="about-kicker">From idea to today · one month, {RELEASES} versions</span>
        <ol className="story-timeline">
          {TIMELINE.map(([v, date, what], i) => (
            <li key={v} className={i === TIMELINE.length - 1 ? 'now' : ''}><b>{v}</b><span className="tl-date">{date}</span>{what}</li>
          ))}
        </ol>
        <span className="about-kicker">Come hang out in chat</span>
        <div className="about-links">{LINKS.map((l) => <LinkButton key={l.name} {...l} />)}</div>
      </>
    )
  },
  {
    id: 'free',
    label: 'Free & Open',
    body: () => (
      <>
        <div className="free-head">
          <h3>❤️ Free, Open Source, and Privacy First</h3>
          <p>I strongly believe that useful software should be accessible to everyone.</p>
          <p>That's why <b>MultichatControl is completely FREE and OPEN SOURCE</b>, and it always will be.</p>
        </div>
        <div className="free-stats">
          {([['0 €', 'forever'], ['0', 'trackers or ads'], ['0', 'servers of mine'], ['MIT', 'licence'], ['1 file', `${EXE_SIZE}, no install`]] as const).map(([big, small]) => (
            <div key={small}><b>{big}</b><span>{small}</span></div>
          ))}
        </div>
        <div className="about-cards">
          {FEATURES.map(([icon, title, text]) => (
            <div key={title} className="about-card"><span className="about-card-icon">{icon}</span><b>{title}</b><span>{text}</span></div>
          ))}
        </div>
        <span className="about-kicker">Where your data lives</span>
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
        <p className="free-callout"><b>Your data belongs to you, not to me.</b> I have absolutely no interest in collecting, monitoring, or selling anyone's information.</p>
        <p className="free-end">Just a useful tool, built with passion, shared with everyone.</p>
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
    body: () => (
      <>
        <h3>☕ Support MultichatControl</h3>
        <SupporterWall />
        <div className="support-letter">
        <p>MultichatControl is a passion project, developed and maintained independently in my spare time.</p>
        <p>Behind every feature, bug fix, and improvement are countless hours of coding, testing, debugging, and probably way too much coffee! ☕</p>
        <p>If MultichatControl makes your streaming life a little easier, and you'd like to support its development, <b>please consider making a small donation</b>.</p>
        <p>Even the price of a coffee can make a difference!</p>
        <p>Your support helps me dedicate more time to improving the app, creating new features, fixing bugs, and keeping the project <b>free and open source for everyone</b>.</p>
        <p>Donations are completely optional. You'll always have access to the same features whether you donate or not.</p>
        <p>And if you can't donate, that's perfectly fine! Sharing MultichatControl with your friends, reporting bugs, suggesting features, or contributing to the code is just as appreciated.</p>
        <p><b>Every little bit of support means the world to me. ❤️</b></p>
        <p>Thank you for being part of this journey!</p>
        <p className="about-sign">— <b>NoNameFound</b> 🎮🐧</p>
        </div>
        <SupportPill big />
        <p className="support-how">Pick <b>one-time</b> or <b>monthly</b>, any amount, and you'll appear on the wall above by yourself.<br />No GitHub account? Make one in seconds with <b>Continue with Google</b> (or Apple).</p>
        <p className="support-wall-note">💜 Only GitHub sponsors appear on the Wall of Supporters. Buy Me a Coffee is also my stream tip jar, so tips there can't be told apart and won't show on the wall.</p>
        <SupportButtons />
      </>
    )
  },
  {
    id: 'memory',
    label: <>🕊️ In Memory</>,
    body: () => (
      <section className="memorial" aria-label="In Loving Memory">
        <h3><span className="memorial-dove" aria-hidden="true">🕊️</span> In Loving Memory</h3>
        <p className="memorial-dedication"><b>This project is lovingly dedicated to my beloved Dad, Francesco, and my beloved Mum, Adriana.</b></p>
        <div className="memorial-pair">
          {([['Francesco', 'Dad'], ['Adriana', 'Mum']] as const).map(([name, who]) => (
            <div key={name} className="memorial-person">
              <div className="memorial-candle" aria-hidden="true"><i /></div>
              <b>{name}</b><span>{who}</span>
            </div>
          ))}
        </div>
        <div className="memorial-line" aria-hidden="true" />
        <p>Everything I create carries a little piece of you both.</p>
        <p>Your love, your memories, and everything you taught me will forever remain part of who I am and everything I do.</p>
        <p><b>Forever loved, never forgotten, and always in my heart. ❤️</b></p>
        <p className="memorial-always"><i>For you, Dad Francesco and Mum Adriana. Always.</i> ❤️🕊️❤️</p>
        <p className="memorial-signature">Your son, Omar ❤️</p>
      </section>
    )
  }
]

/** Split into chapters so the dedication gets a page of its own. */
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
      <div className={current.id === 'memory' ? 'about-body memory' : 'about-body'} ref={page} role="tabpanel">
        <div className="about-inner"><current.body /></div>
      </div>
    </div>
  )
}
