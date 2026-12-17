export const APP_NAME = 'MultichatControl'

/**
 * YouTube's API policies allow keeping data from the API for at most 30 days. Saved YouTube chat
 * and events older than this are deleted (the app's own past-broadcast list is fetched fresh). The
 * check runs once a day, so the limit is 29 days: nothing ever gets past 30.
 */
export const YOUTUBE_KEEP_MS = 29 * 24 * 60 * 60 * 1000
export const youtubeExpired = (item: { platform: string; ts: number }, now = Date.now()): boolean =>
  item.platform === 'youtube' && item.ts < now - YOUTUBE_KEEP_MS

/*
 * Building your own copy? The other values are on the Rust side:
 *   - Twitch Client ID: TWITCH_CLIENT_ID in core/src/auth.rs
 *   - Kick login redirect (register http://localhost:53682/callback in your Kick app): core/src/auth.rs
 *   - where updates come from: UPDATE_REPO in core/src/updater.rs
 */
