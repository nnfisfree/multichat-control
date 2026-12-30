import type { ChatMessage, ConnectionState } from './types'

/** for logins that miss something a newer feature needs */

export const isReloginNotice = (m: ChatMessage): boolean => m.kind === 'system' && m.id.startsWith('relogin-')

export const reloginDone = (s: ConnectionState | undefined): boolean => s?.status === 'connected' && !s.relogin
