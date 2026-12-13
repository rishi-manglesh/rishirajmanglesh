/**
 * Where a book sample lead came from.
 *
 * The browser keeps the first touch of the visit in sessionStorage (this tab,
 * until it closes; no cookie, no third-party script): the landing page, the
 * referrer at landing and the UTM values on the landing address. The book
 * sample form sends them, plus the page it is submitted from; /api/subscribe
 * checks them again with sanitizeLeadAttribution and writes them to the
 * HubSpot contact. They are used for attribution only.
 *
 * Addresses are kept without credentials, query string or fragment, so nothing
 * but the UTM values is read from a URL.
 */

export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const
const URL_KEYS = ['landing_page', 'referrer', 'page_uri'] as const

export type LeadAttributionKey = (typeof URL_KEYS)[number] | (typeof UTM_KEYS)[number]
export type LeadAttribution = Partial<Record<LeadAttributionKey, string>>

const STORAGE_KEY = 'rrm:lead-source'
const MAX_URL_LENGTH = 2000
const MAX_TEXT_LENGTH = 200

/** An http(s) address without credentials, query or fragment; undefined for anything else. */
export function cleanUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return undefined
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    return `${url.origin}${url.pathname}`
  } catch {
    return undefined
  }
}

function cleanText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text || text.length > MAX_TEXT_LENGTH || /[\u0000-\u001f\u007f]/.test(text)) return undefined
  return text
}

/** Keeps only known keys with valid values; anything else is dropped. */
export function sanitizeLeadAttribution(input: unknown): LeadAttribution {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const source = input as Record<string, unknown>
  const out: LeadAttribution = {}
  for (const key of URL_KEYS) {
    const value = cleanUrl(source[key])
    if (value) out[key] = value
  }
  for (const key of UTM_KEYS) {
    const value = cleanText(source[key])
    if (value) out[key] = value
  }
  return out
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function readStored(storage: StorageLike): LeadAttribution {
  try {
    return sanitizeLeadAttribution(JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null'))
  } catch {
    return {}
  }
}

/** Records the first touch of the visit; later pages leave it as it is. Never throws. */
export function recordFirstTouch(storage: StorageLike, href: string, referrer: string): void {
  try {
    if (readStored(storage).landing_page) return
    const landingPage = cleanUrl(href)
    if (!landingPage) return
    const url = new URL(href)
    const firstTouch: LeadAttribution = { landing_page: landingPage }
    const firstReferrer = cleanUrl(referrer)
    if (firstReferrer) firstTouch.referrer = firstReferrer
    for (const key of UTM_KEYS) {
      const value = cleanText(url.searchParams.get(key))
      if (value) firstTouch[key] = value
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(firstTouch))
  } catch {
    // Storage blocked, full or disabled: attribution is best effort.
  }
}

/** Browser only: record the first touch. Safe during server rendering (does nothing). */
export function trackFirstTouch(): void {
  if (typeof window === 'undefined') return
  try {
    recordFirstTouch(window.sessionStorage, window.location.href, document.referrer)
  } catch {
    // window.sessionStorage itself can throw when storage is blocked.
  }
}

/** Browser only: what the form sends, including the page it is submitted from. Never throws. */
export function readLeadAttribution(): LeadAttribution {
  if (typeof window === 'undefined') return {}
  try {
    const stored = readStored(window.sessionStorage)
    const pageUri = cleanUrl(window.location.href)
    return pageUri ? { ...stored, page_uri: pageUri } : stored
  } catch {
    return {}
  }
}
