import type { JSX } from 'react'
import { PLATFORMS, PLATFORM_LABEL } from '../../shared/types'
import { connected, useStore } from '../lib/store'
import { ConnectionsMenu } from './Connections'
import { Icon } from './Icons'

interface Props {
  searchOpen: boolean
  usersOpen: boolean
  settingsOpen: boolean
  onSearch(): void
  onUsers(): void
  onSettings(): void
}

/** Title bar buttons for the whole app: connections, search, users, settings. */
export function TopTools({ searchOpen, usersOpen, settingsOpen, onSearch, onUsers, onSettings }: Props): JSX.Element {
  const statuses = useStore((s) => s.statuses)
  const users = useStore((s) => s.users)
  const watching = PLATFORMS.filter((p) => connected(statuses, p) && users[p]?.viewers).map((p) => `${PLATFORM_LABEL[p]} ${users[p]!.viewers!.toLocaleString()}`)
  const cls = (on: boolean): string => (on ? 'icon-btn on' : 'icon-btn')
  return (
    <>
      <ConnectionsMenu />
      <button className={cls(searchOpen)} aria-label="Search chat" aria-expanded={searchOpen} title="Search chat (Ctrl+F)" onClick={onSearch}><Icon.search /></button>
      <button className={cls(usersOpen)} aria-label="Users in chat" aria-expanded={usersOpen} title={watching.length ? `Users in chat · watching: ${watching.join(' · ')}` : 'Users in chat'} onClick={onUsers}><Icon.users /></button>
      <button className={cls(settingsOpen)} aria-label="Settings" aria-expanded={settingsOpen} title="Settings" onClick={onSettings}><Icon.gear /></button>
    </>
  )
}
