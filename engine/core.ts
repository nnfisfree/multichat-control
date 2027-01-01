import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { SecretState } from '../shared/types'

/** Every call into Rust. The engine names a service and Rust adds the token. */

export type Service = 'twitch' | 'kick' | 'youtube' | 'streamelements' | 'streamlabs' | 'buymeacoffee' | 'fourthwall'

export interface Reply { status: number; body: string }

export interface TikTokRoom { handle: string; nickname: string; avatar?: string; roomId?: string; live: boolean; title?: string; followers?: number }

/** 'key' and 'limit' are Euler key problems */

export type TikTokEndCode = 'offline' | 'key' | 'limit' | 'network' | 'error' | 'closed'

export const onTikTok = {
  open: (cb: (d: { id: number }) => void) => listen<{ id: number }>('tiktok:open', (e) => cb(e.payload)),
  items: (cb: (d: { id: number; items: any[]; initial?: boolean }) => void) => listen<{ id: number; items: any[]; initial?: boolean }>('tiktok:items', (e) => cb(e.payload)),
  end: (cb: (d: { id: number; code: TikTokEndCode; message: string }) => void) => listen<{ id: number; code: TikTokEndCode; message: string }>('tiktok:end', (e) => cb(e.payload))
}

export const core = {
  api: (service: Service, method: string, url: string, headers?: Record<string, string>, body?: string) =>
    invoke<Reply>('api_request', { service, method, url, headers, body }),

  /** for servers that refuse browsers */

  fetch: (method: string, url: string, headers?: Record<string, string>, body?: string) =>
    invoke<Reply>('net_fetch', { method, url, headers, body }),

  login: (service: Service) => invoke<void>('auth_login', { service }),

  /** resolves once the login works */

  siteLogin: (service: 'streamelements' | 'streamlabs' | 'fourthwall') => invoke<void>('site_login', { service }),
  streamlabsFetch: () => invoke<any>('streamlabs_fetch'),

  /** Buy Me a Coffee has no OAuth. Rust tests the token first. */

  setToken: (service: Service, token: string) => invoke<void>('auth_set_token', { service, token }),
  cancelLogin: (service: Service) => invoke<void>('auth_cancel', { service }),
  logout: (service: Service) => invoke<void>('auth_logout', { service }),

  /** every login, key and website cookie */

  resetLogins: () => invoke<void>('logins_reset'),
  authState: (service: Service) => invoke<{ loggedIn: boolean; configured: boolean }>('auth_state', { service }),
  builtInLogins: () => invoke<{ youtube: boolean }>('built_in_logins'),
  socketToken: (service: Service) => invoke<string>('socket_token', { service }),
  obsAuth: (salt: string, challenge: string) => invoke<string>('obs_auth', { salt, challenge }),

  /** with the token in it, null if there's none */

  slobsAuth: (id: number) => invoke<string | null>('slobs_auth', { id }),
  streamAppVersion: (app: 'streamlabs' | 'meld') => invoke<string | null>('stream_app_version', { app }),
  sbAuth: (salt: string, challenge: string) => invoke<string>('sb_auth', { salt, challenge }),

  secretState: () => invoke<SecretState>('secret_state'),
  saveSecret: (key: 'youtubeSecret' | 'kickSecret' | 'obsPassword' | 'sbPassword' | 'slToken', value: string | null) => invoke<SecretState>('secret_save', { key, value }),

  readFile: (name: string) => invoke<string | null>('file_read', { name }),
  writeFile: (name: string, text: string) => invoke<void>('file_write', { name, text }),
  appendFile: (name: string, text: string) => invoke<void>('file_append', { name, text }),
  removeFile: (name: string) => invoke<void>('file_remove', { name }),
  listFolder: (folder: 'chat-history' | 'emote-cache' | 'logs/streamer.bot-actions-history') => invoke<string[]>('folder_list', { folder }),
  openSbLogs: () => invoke<void>('sb_logs_open'),
  clearHistory: () => invoke<void>('history_clear'),

  /** stays open while a raid counts down */

  raidPage: (open: boolean, channel?: string) => invoke<void>('raid_page', { openPage: open, channel: channel ?? null }),
  raidNow: (channel?: string) => invoke<{ ok: boolean; message?: string }>('raid_now', { channel: channel ?? null }),

  /** free, no Euler quota */

  tiktokRoom: (username: string) => invoke<TikTokRoom>('tiktok_room', { username }),

  /** null forgets it, returns the connections a day */

  tiktokKey: (key: string | null) => invoke<number | null>('tiktok_key', { key }),
  tiktokConnect: (roomId: string) => invoke<number>('tiktok_connect', { roomId }),
  tiktokDisconnect: (id: number) => invoke<void>('tiktok_disconnect', { id }),
  diagnosticsInfo: () => invoke<{ windows: string; webview2: string; log: string }>('diagnostics_info'),
  openUrl: (url: string) => invoke<void>('plugin:opener|open_url', { url }),
  log: (scope: string, text: string) => invoke<void>('log_line', { scope, text }).catch(() => {})
}

/** the code to show while the user confirms */

export const onDeviceCode = (cb: (d: { service: Service; code: string; url: string }) => void) =>
  listen<{ service: Service; code: string; url: string }>('auth:device', (e) => cb(e.payload))

/** also when Rust finds an expired token */

export const onAuthChanged = (cb: (d: { service: Service; loggedIn: boolean }) => void) =>
  listen<{ service: Service; loggedIn: boolean }>('auth:changed', (e) => cb(e.payload))
