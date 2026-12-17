import type { Emote, PinataRewards } from '../../../shared/types'
import type { Helix } from './connector'

const MY_CHANNEL_GROUP = 'My Channel Emotes'

export interface Owner { name: string; avatar: string }

/** Avatars render at 20px, so ask for 70x70 instead of the 300x300 default. */
export const smallAvatar = (url: string | undefined): string => (url ?? '').replace('300x300', '70x70')

const toEmote = (e: any, group: string, groupIcon?: string): Emote => ({
  id: e.id,
  name: e.name,
  url: `https://static-cdn.jtvnw.net/emoticons/v2/${e.id}/${e.format?.includes('animated') ? 'default' : 'static'}/dark/2.0`,
  provider: 'twitch',
  platform: 'twitch',
  group,
  groupIcon,
  animated: e.format?.includes('animated')
})

/** Your channel first, then each channel you're subbed to (by name), then the rest. */
export function buildEmoteList(self: { id: string; avatar: string }, channel: any[], user: any[], global: any[], owners: ReadonlyMap<string, Owner>): Emote[] {
  const mine: Emote[] = channel.map((e) => toEmote(e, MY_CHANNEL_GROUP, self.avatar))
  const byChannel = new Map<string, Emote[]>()
  const other: Emote[] = []
  for (const e of user) {
    const owner = owners.get(e.owner_id)
    if (e.owner_id === self.id) mine.push(toEmote(e, MY_CHANNEL_GROUP, self.avatar))
    else if (owner) {
      if (!byChannel.has(owner.name)) byChannel.set(owner.name, [])
      byChannel.get(owner.name)!.push(toEmote(e, `${owner.name} Emotes`, owner.avatar))
    } else other.push(toEmote(e, 'Other Emotes'))
  }
  const channels = [...byChannel.keys()].sort((a, b) => a.localeCompare(b)).flatMap((name) => byChannel.get(name)!)
  const seen = new Set<string>()
  return [...mine, ...channels, ...other, ...global.map((e) => toEmote(e, 'Twitch Global'))]
    .filter((e) => !seen.has(e.name) && !!seen.add(e.name))
}

/** Helix takes 100 ids per call, so big collections get fetched in parallel batches. */
export async function fetchOwners(helix: Helix, ids: string[]): Promise<Map<string, Owner>> {
  const unique = [...new Set(ids.filter((id) => /^[1-9]\d*$/.test(id)))]
  const pages: string[][] = []
  for (let i = 0; i < unique.length; i += 100) pages.push(unique.slice(i, i + 100))
  const results = await Promise.all(pages.map(async (page) => {
    const url = new URLSearchParams(page.map((id) => ['id', id]))
    return helix('GET', `/users?${url}`).catch(() => null)
  }))
  const owners = new Map<string, Owner>()
  for (const r of results) for (const u of r?.data ?? []) owners.set(u.id, { name: u.display_name, avatar: smallAvatar(u.profile_image_url) })
  return owners
}

const bigUrl = (e: any): string => `https://static-cdn.jtvnw.net/emoticons/v2/${e.id}/${e.format?.includes('animated') ? 'default' : 'static'}/dark/3.0`
// what twitch.tv itself shows when it has no break emote to show
const TROPHY = 'https://static-cdn.jtvnw.net/twilight-static-assets/trophy.png'

/**
 * The emotes a Piñata gives out. A channel's own Piñata emote comes back from Get Channel Emotes with
 * no emote type ("none", "" before Dec 9 2026: twitchdev/issues#1243); without one Twitch hands out its
 * default FeelingGoated. GloatGoat is the consolation when time runs out. Those two aren't public global
 * emotes (only handed out for 24 hours), so they're looked up by name in the ones the streamer owns and,
 * failing that, in the ones the app has seen in chat (learnPinataEmotes).
 */
export function pinataRewards(channel: any[], others: any[], learned: LearnedEmotes): PinataRewards {
  const own = channel.find((e) => !e.emote_type || e.emote_type === 'none' || /pi(n|ñ)ata/i.test(e.emote_type))
  const named = (name: string): any => others.find((e) => e.name === name) ?? channel.find((e) => e.name === name) ?? (learned[name] && { name, ...learned[name] })
  const goated = named('FeelingGoated'), gloat = named('GloatGoat')
  return {
    win: own ? { name: own.name, url: bigUrl(own), custom: true } : goated ? { name: goated.name, url: bigUrl(goated) } : { name: '', url: TROPHY },
    lose: gloat ? { name: gloat.name, url: bigUrl(gloat) } : undefined
  }
}

/** The default Piñata emotes, by name: their ids aren't published anywhere. */
const PINATA_DEFAULTS = ['FeelingGoated', 'GloatGoat']
export type LearnedEmotes = Record<string, { id: string; format: string[] }>

/**
 * Twitch sends each emote's id along with the chat message it's in, so the first time someone uses
 * FeelingGoated or GloatGoat in chat, the app learns what they look like. Returns the newly learned ones.
 */
export function learnPinataEmotes(fragments: any[] | undefined, learned: LearnedEmotes): string[] {
  const found: string[] = []
  for (const f of fragments ?? []) {
    if (f?.type !== 'emote' || !PINATA_DEFAULTS.includes(f.text) || !f.emote?.id) continue
    const known = learned[f.text]
    if (known?.id === f.emote.id) continue
    learned[f.text] = { id: f.emote.id, format: Array.isArray(f.emote.format) ? f.emote.format : ['static'] }
    found.push(f.text)
  }
  return found
}
