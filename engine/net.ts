import { core, type Reply, type Service } from './core'

export class HttpError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message)
  }
}

/** Every API words its errors differently, a standard would be too easy. */

function errorText(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const b = body as Record<string, any>

    // Google puts HTML links in its messages

    const text = String(b.message || b.error?.message || b.error_description || (typeof b.error === 'string' ? b.error : '') || fallback).replace(/<[^>]*>/g, '')

    // the useful part is often in the hint

    return typeof b.hint === 'string' && b.hint ? `${text} ${b.hint}` : text
  }
  return typeof body === 'string' && body ? body.slice(0, 200) : fallback
}

function parse(text: string): any {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function settle(r: Reply, label: string): any {
  const body = parse(r.body)
  if (r.status < 200 || r.status >= 300) throw new HttpError(r.status, errorText(body, `${label} error ${r.status}`), body)
  return body
}

const asText = (body: unknown): string | undefined => (body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body))

/** Through Rust, so CORS doesn't matter. `init` only knows what we use. */

export async function fetchJson(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<any> {
  return settle(await core.fetch(init?.method ?? 'GET', url, init?.headers, init?.body), 'HTTP')
}

export async function api(service: Service, method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<any> {
  const text = asText(body)
  const h = text !== undefined && typeof body !== 'string' ? { 'Content-Type': 'application/json', ...headers } : headers
  return settle(await core.api(service, method, url, h, text), service)
}

export function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** doubles each time up to 60 s, plus a bit of random */

export function backoff(attempt: number): number {
  return Math.min(60000, 1000 * 2 ** Math.min(attempt, 6)) * (0.75 + Math.random() * 0.5)
}
