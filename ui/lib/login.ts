import type { Platform } from '../../shared/types'
import { getState } from './store'

/** `detail` says if we go on to Google */

export const YOUTUBE_NOTICE_EVENT = 'nnf:youtube-notice'
export type YoutubeNoticeDetail = (go: boolean) => void

/** Every login button goes through here, so YouTube's note always comes first. */

export function login(platform: Platform): Promise<unknown> {

  // only a name and a key in Settings

  if (platform === 'tiktok') {
    window.dispatchEvent(new CustomEvent('nnf:open-settings', { detail: { cat: 'connections', target: 'tiktok-settings' } }))
    return Promise.resolve()
  }
  const { boot, settings } = getState()
  const builtIn = !!boot?.builtInYoutube
  if (platform !== 'youtube' || !builtIn || settings?.youtubeNoticeSeen) return window.nnf.login(platform)
  return new Promise((resolve, reject) => {
    const answer: YoutubeNoticeDetail = (go) => (go ? window.nnf.login('youtube').then(resolve, reject) : resolve(undefined))
    window.dispatchEvent(new CustomEvent<YoutubeNoticeDetail>(YOUTUBE_NOTICE_EVENT, { detail: answer }))
  })
}
