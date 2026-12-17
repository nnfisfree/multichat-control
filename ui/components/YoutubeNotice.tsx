import { useEffect, useRef, useState, type JSX } from 'react'
import { updateSettings } from '../lib/store'
import { YOUTUBE_NOTICE_EVENT, type YoutubeNoticeDetail } from '../lib/login'
import { Icon, PlatformIcon } from './Icons'

const REPO = 'https://github.com/nnfisfree/multichat-control'
const YOUTUBE_TERMS = 'https://www.youtube.com/t/terms'
const APP_PRIVACY = 'https://multichat.nonamefound.lol/privacy/'
const GOOGLE_PRIVACY = 'https://policies.google.com/privacy'

/** YouTube's API policies require users to agree to the YouTube Terms of Service before they log in. */
export function YoutubeTerms(): JSX.Element {
  const open = (url: string) => (e: { stopPropagation(): void }): void => { e.stopPropagation(); void window.nnf.openExternal(url) }
  return (
    <p className="yt-terms">
      Uses YouTube API Services. By logging in you agree to the{' '}
      <button className="linkish" onClick={open(YOUTUBE_TERMS)}>YouTube Terms of Service</button> and
      MultichatControl's <button className="linkish" onClick={open(APP_PRIVACY)}>Privacy Policy</button>. See also the{' '}
      <button className="linkish" onClick={open(GOOGLE_PRIVACY)}>Google Privacy Policy</button>.
    </p>
  )
}

/**
 * Google verified the app's YouTube login (youtube.force-ssl) on 2026-12-05, so its consent screen
 * no longer warns. This round green check says so wherever the YouTube login appears.
 */
export function VerifiedBadge({ short = false }: { short?: boolean }): JSX.Element {
  return (
    <span className="verified" title="Google reviewed and verified MultichatControl's YouTube login">
      <span className="verified-dot" aria-hidden="true"><Icon.check /></span>
      {short ? 'Verified' : 'Verified by Google'}
    </span>
  )
}

/**
 * Shown before the YouTube login (see lib/login.ts). Google words the chat permission in its
 * broadest terms, so this says the app is verified and what it really does with it.
 */
export function YoutubeNotice(): JSX.Element | null {
  const answer = useRef<YoutubeNoticeDetail | null>(null)
  const [open, setOpen] = useState(false)
  const [hide, setHide] = useState(false)

  useEffect(() => {
    const show = (e: Event): void => {
      answer.current?.(false)
      answer.current = (e as CustomEvent<YoutubeNoticeDetail>).detail
      setHide(false)
      setOpen(true)
    }
    window.addEventListener(YOUTUBE_NOTICE_EVENT, show)
    return () => window.removeEventListener(YOUTUBE_NOTICE_EVENT, show)
  }, [])

  const close = (go: boolean): void => {
    setOpen(false)
    if (go && hide) void updateSettings({ youtubeNoticeSeen: true })
    answer.current?.(go)
    answer.current = null
  }

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  if (!open) return null
  return (
    <div className="close-back yt-notice-back" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false) }}>
      <div className="popover whats-new yt-notice" role="dialog" aria-modal="true" aria-labelledby="yt-notice-title">
        <header>
          <span className="pf youtube"><PlatformIcon platform="youtube" size={20} /></span>
          <h2 id="yt-notice-title">Before you log in to YouTube</h2>
        </header>

        <div className="yt-verified">
          <span className="verified-dot big" aria-hidden="true"><Icon.check /></span>
          <p><b>Verified by Google.</b> Google reviewed how MultichatControl uses your YouTube account and approved it, so its login page shows no warnings. Your account is safe.</p>
        </div>

        <ul className="yt-why">
          <li>
            <span className="wn-icon" aria-hidden="true"><Icon.shield /></span>
            <p><b>What the app does with it.</b> Google describes the permission in broad words ("see, edit and delete your YouTube videos…") because chat comes in the same package. The app only reads your channel name, subscriber count, live streams and viewer count, looks up a chatter's public profile when you open it, and reads, sends and moderates <b>live chat</b>. It never touches your videos, comments or settings.</p>
          </li>
          <li>
            <span className="wn-icon" aria-hidden="true"><Icon.check /></span>
            <p><b>Your login stays with you.</b> It's saved on this PC, encrypted by Windows, and is never sent to us or anyone else. You can check every line of the <button className="linkish" onClick={() => void window.nnf.openExternal(REPO)}>source code</button>, and remove access any time in your Google account.</p>
          </li>
        </ul>

        <ol className="yt-steps" aria-label="How to continue on Google's page">
          <li><span className="yt-num">1</span>Pick your account</li>
          <li><span className="yt-num">2</span>Click <span className="yt-g">Continue</span> to allow chat access</li>
        </ol>

        <YoutubeTerms />

        <div className="wn-foot yt-buttons">
          <label className="close-remember">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Don't show this again
          </label>
          <button className="btn ghost" onClick={() => close(false)}>Cancel</button>
          <button className="btn" autoFocus onClick={() => close(true)}>Continue to Google</button>
        </div>
      </div>
    </div>
  )
}
