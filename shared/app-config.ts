/** The engine and the window keep the same number, or they argue about what exists. */

export const MAX_MESSAGES = 3000
export const MAX_EVENTS = 1500

export const APP_NAME = 'MultichatControl'

/** YouTube allows 30 days. 29, because we only check once a day. */

export const YOUTUBE_KEEP_MS = 29 * 24 * 60 * 60 * 1000
export const youtubeExpired = (item: { platform: string; ts: number }, now = Date.now()): boolean =>
  item.platform === 'youtube' && item.ts < now - YOUTUBE_KEEP_MS

// For your own build, TWITCH_CLIENT_ID is in core/src/auth.rs and UPDATE_REPO in core/src/updater.rs.
