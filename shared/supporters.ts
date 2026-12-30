import bundled from './supporters.json'
import { safeMessage, safeName } from './moderation'

/** The app has a copy and reads the latest from GitHub, so new names need no release. */

export interface Supporter {
  name: string
  avatar?: string

  /** in `currency` */

  amount: number
  currency: string
  url?: string
  message?: string

  /** a short line under the name, from supporters-manual.json */

  title?: string

  /** a GitHub Sponsor */

  source?: 'github'

  /** has their own section, amount can be 0 */

  collaborator?: boolean

  /** shown as "& creator of <project>" */

  projects?: { name: string; url?: string }[]
}

export const SUPPORTERS_URL = 'https://raw.githubusercontent.com/nnfisfree/multichat-control/main/shared/supporters.json'

const https = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  try {
    return new URL(v).protocol === 'https:' ? v : undefined
  } catch {
    return undefined
  }
}
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

/** Drops anything odd: unknown fields, other links, long texts. null if it isn't a list. */

export function cleanSupporters(raw: unknown): Supporter[] | null {
  if (!Array.isArray(raw)) return null
  const out: Supporter[] = []
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>

    // again here, the file could be edited by hand

    const name = o.name === undefined ? undefined : safeName(text(o.name, 40))
    const extra = { avatar: https(o.avatar), url: https(o.url), title: safeMessage(text(o.title, 60)) }
    const amount = Number(o.amount)
    const currency = typeof o.currency === 'string' && /^[A-Z]{3}$/.test(o.currency) ? o.currency : undefined
    if (o.collaborator === true) {
      const gave = Number.isFinite(amount) && amount > 0 && !!currency
      const projects = (Array.isArray(o.projects) ? o.projects : []).slice(0, 6).flatMap((x: any) => {
        const n = safeMessage(text(x?.name, 40))
        return n ? [{ name: n, url: https(x?.url) }] : []
      })
      if (name) out.push({ name, amount: gave ? amount : 0, currency: gave ? currency! : 'EUR', collaborator: true, projects, ...extra })
      continue
    }
    if (!name || !Number.isFinite(amount) || amount < 0 || !currency) continue
    out.push({ name, amount, currency, message: safeMessage(text(o.message, 140)), source: o.source === 'github' ? 'github' : undefined, ...extra })
  }
  return out
}

export const BUNDLED_SUPPORTERS: Supporter[] = cleanSupporters(bundled) ?? []
