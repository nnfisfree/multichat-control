import type { Platform, SevenTvLook } from '../../shared/types'
import { fetchJson, message } from '../net'
import { log } from '../log'

/**
 * 7TV name paints and badges, the cosmetics 7TV subscribers (and event participants) pick.
 * Uses 7TV's public v4 GraphQL API: one query for the whole paint and badge catalogue, then
 * small batched lookups of which paint and badge each chatter has on. Every chatter gets asked
 * about once per session.
 */

const GQL = 'https://7tv.io/v4/gql'
const BATCH = 40 // 50 is about 7TV's complexity limit for this query, keep some room
const WAIT_MS = 400 // gather the chatters of a burst into one request
const MAX_CACHE = 5000
const CATALOGUE_RETRY_MS = 5 * 60_000

type Service = 'twitch' | 'kick'
const PLATFORM: Record<Service, string> = { twitch: 'TWITCH', kick: 'KICK' }

interface Catalogue { paints: Map<string, NonNullable<SevenTvLook['paint']>>; badges: Map<string, NonNullable<SevenTvLook['badge']>> }

const CATALOGUE_QUERY = `{
  paints { paints { id name data {
    layers { opacity ty { __typename
      ... on PaintLayerTypeSingleColor { color { hex } }
      ... on PaintLayerTypeLinearGradient { angle repeating stops { at color { hex } } }
      ... on PaintLayerTypeRadialGradient { repeating shape stops { at color { hex } } }
      ... on PaintLayerTypeImage { images { url mime scale frameCount } } } }
    shadows { color { hex } offsetX offsetY blur } } } }
  badges { badges { id name description images { url mime scale frameCount } } }
}`

const gql = async (query: string): Promise<any> => {
  const res = await fetchJson(GQL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })
  if (!res?.data) throw new Error(res?.errors?.[0]?.message ?? '7TV sent no data')
  return res.data
}

const stops = (list: any[]): string => (list ?? []).map((s: any) => `${s.color.hex} ${Math.round(s.at * 1000) / 10}%`).join(', ')

/** Picks the animated WebP when there is one, at 2x for crisp text. */
function pickImage(images: any[], scale = 2): string | undefined {
  const webp = (images ?? []).filter((i: any) => i.mime === 'image/webp')
  const animated = webp.filter((i: any) => i.frameCount > 1)
  const pool = animated.length ? animated : webp.length ? webp : images ?? []
  return (pool.find((i: any) => i.scale === scale) ?? pool[0])?.url
}

/** Turns a 7TV paint into CSS: background layers clipped to the text, shadows as drop-shadow filters. */
function paintCss(p: any): NonNullable<SevenTvLook['paint']> | undefined {
  const images: string[] = []
  const sizes: string[] = []
  // 7TV lists layers bottom first, CSS paints the first background on top
  for (const layer of [...(p.data?.layers ?? [])].reverse()) {
    const t = layer.ty ?? {}
    switch (t.__typename) {
      case 'PaintLayerTypeSingleColor':
        images.push(`linear-gradient(${t.color.hex}, ${t.color.hex})`); sizes.push('100% 100%'); break
      case 'PaintLayerTypeLinearGradient':
        images.push(`${t.repeating ? 'repeating-' : ''}linear-gradient(${t.angle}deg, ${stops(t.stops)})`); sizes.push('100% 100%'); break
      case 'PaintLayerTypeRadialGradient':
        images.push(`${t.repeating ? 'repeating-' : ''}radial-gradient(${t.shape === 'CIRCLE' ? 'circle' : 'ellipse'}, ${stops(t.stops)})`); sizes.push('100% 100%'); break
      case 'PaintLayerTypeImage': {
        const url = pickImage(t.images)
        if (url) { images.push(`url("${url.replace(/"/g, '%22')}")`); sizes.push('cover') }
        break
      }
    }
  }
  const shadow = (p.data?.shadows ?? []).map((s: any) => `drop-shadow(${s.offsetX}px ${s.offsetY}px ${s.blur}px ${s.color.hex})`).join(' ')
  if (!images.length && !shadow) return undefined
  return { name: p.name, image: images.join(', ') || undefined, size: sizes.join(', ') || undefined, shadow: shadow || undefined }
}

export class SevenTvCosmetics {
  private catalogue: Promise<Catalogue> | null = null
  private catalogueFailedAt = 0
  private known = new Set<string>()
  private queue: { key: string; service: Service; id: string }[] = []
  private timer: ReturnType<typeof setTimeout> | null = null

  /** `found` gets "platform:userId" and the look; only called for chatters that have something on. */
  constructor(private found: (key: string, look: SevenTvLook) => void) {}

  request(platform: Platform, userId: string): void {
    if (platform !== 'twitch' && platform !== 'kick') return
    if (!userId || !/^\d+$/.test(userId)) return
    const key = `${platform}:${userId}`
    if (this.known.has(key)) return
    if (this.known.size >= MAX_CACHE) this.known.delete(this.known.values().next().value!)
    this.known.add(key)
    this.queue.push({ key, service: platform, id: userId })
    this.timer ??= setTimeout(() => {
      this.timer = null
      void this.flush()
    }, WAIT_MS)
  }

  private load(): Promise<Catalogue> {
    if (!this.catalogue && Date.now() - this.catalogueFailedAt < CATALOGUE_RETRY_MS) return Promise.reject(new Error('7TV catalogue unavailable'))
    this.catalogue ??= gql(CATALOGUE_QUERY).then((d) => {
      const paints = new Map<string, NonNullable<SevenTvLook['paint']>>()
      for (const p of d.paints?.paints ?? []) {
        const css = paintCss(p)
        if (css) paints.set(p.id, css)
      }
      const badges = new Map<string, NonNullable<SevenTvLook['badge']>>()
      for (const b of d.badges?.badges ?? []) {
        const url = pickImage(b.images)
        if (url) badges.set(b.id, { id: `7tv-${b.id}`, title: b.description || b.name, url })
      }
      log('7tv', `cosmetics: ${paints.size} paints, ${badges.size} badges`)
      return { paints, badges }
    }).catch((err) => {
      this.catalogue = null
      this.catalogueFailedAt = Date.now()
      log('7tv', `cosmetics catalogue failed: ${message(err)}`)
      throw err
    })
    return this.catalogue
  }

  private async flush(): Promise<void> {
    while (this.queue.length) {
      const batch = this.queue.splice(0, BATCH)
      try {
        const query = `{ users { ${batch.map((u, i) => `u${i}: userByConnection(platform: ${PLATFORM[u.service]}, platformId: "${u.id}") { style { activePaintId activeBadgeId } }`).join(' ')} } }`
        const [users, cat] = await Promise.all([gql(query).then((d) => d.users ?? {}), this.load()])
        batch.forEach((u, i) => {
          const style = users[`u${i}`]?.style
          const paint = style?.activePaintId ? cat.paints.get(style.activePaintId) : undefined
          const badge = style?.activeBadgeId ? cat.badges.get(style.activeBadgeId) : undefined
          if (paint || badge) this.found(u.key, { paint, badge })
        })
      } catch {
        // temporary trouble: let these chatters be asked about again on their next message
        for (const u of batch) this.known.delete(u.key)
        return
      }
    }
  }
}
