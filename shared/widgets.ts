/** The app has a copy and reads the latest from the website, so new widgets need no release. */

export interface StreamWidget {
  slug: string
  name: string
  tagline: string
  cover?: string
  premium: boolean
  badge?: 'new' | 'updated'
}

export const WIDGETS_SITE = 'https://widgets.nonamefound.lol/'
export const WIDGETS_URL = `${WIDGETS_SITE}api/widgets`

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// pictures only from the website's own storage

const picture = (v: unknown): string | undefined => (typeof v === 'string' && v.startsWith('https://cdn.nonamefound.lol/') ? v : undefined)

/** Drops anything odd. null if there's nothing to show. */

export function cleanWidgets(raw: unknown): StreamWidget[] | null {
  if (!Array.isArray(raw)) return null
  const out = new Map<string, StreamWidget>()
  for (const r of raw.slice(0, 60)) {
    const slug = text(r?.slug, 80)
    const name = text(r?.name, 60)
    if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) continue
    out.set(slug, {
      slug, name, tagline: text(r.tagline, 220), cover: picture(r.cover), premium: r.premium === true,
      badge: r.badge === 'new' || r.badge === 'updated' ? r.badge : undefined
    })
  }
  return out.size ? [...out.values()] : null
}

export const BUNDLED_WIDGETS: StreamWidget[] = [
  { slug: 'genius-bot', name: 'Genius.bot', tagline: 'Your bot account talks to your chat on Twitch, YouTube and Kick, with the AI you choose and the personality you give it.', premium: true },
  { slug: 'stream-alerts', name: 'Stream Alerts', tagline: 'On-screen alerts for Twitch, YouTube, Kick, TikTok and tips, all in one OBS browser source. Pick a theme, make it yours, paste one link.', premium: false },
  { slug: 'streamer-bot-essentials', name: 'Streamer.bot Essentials', tagline: 'A starter pack for Streamer.bot: alerts, chat commands, games, tips and Discord posts for Twitch, Kick and YouTube, set up from one window.', premium: false },
  { slug: 'ticket-bot', name: 'Ticket.bot', tagline: "Prints a thank-you ticket on your thermal printer for every sub, cheer, raid and tip, with spam safety so a Power-Up storm can't set it on fire.", premium: true },
  { slug: 'find-the-sheep', name: 'Find the Sheep', tagline: 'A chat mini-game for Twitch, YouTube and Kick: viewers take turns picking 1 of 4 boxes to find the hidden sheep, live on your stream.', premium: false }
]
