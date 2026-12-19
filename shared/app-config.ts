export const APP_NAME = 'MultichatControl'

/** YouTube's API policy allows keeping its data for 30 days at most. 29, because the check only runs once a day. */
export const YOUTUBE_KEEP_MS = 29 * 24 * 60 * 60 * 1000
export const youtubeExpired = (item: { platform: string; ts: number }, now = Date.now()): boolean =>
  item.platform === 'youtube' && item.ts < now - YOUTUBE_KEEP_MS

/* Building your own copy? TWITCH_CLIENT_ID and the Kick redirect (http://localhost:53682/callback) are in
   core/src/auth.rs, and UPDATE_REPO is in core/src/updater.rs. */
