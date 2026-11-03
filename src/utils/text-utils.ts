import { DEFAULT_MAX_PAGE_CHARS, MAX_PAGE_CHARS, MIN_PAGE_CHARS, type PageContact, type PageLink } from '../types'

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}\b/gi
const NANP_PATTERN = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)[\s.-]?|\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g
const INTL_PATTERN = /\+\d{1,3}(?:[\s().-]*\d){8,14}\b/g
const CARD_PATTERN = /\b(?:\d[ -]?){13,19}\b/g
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/g
const KEY_PATTERN = /\bsk-(?:or-)?[A-Za-z0-9_-]{8,}\b/g
const IMAGE_EXTENSION = /\.(png|jpe?g|gif|svg|webp|css|js|map)$/i
const SENSITIVE_QUERY = /password|token|api[_-]?key|secret|auth|session|card|cvv|ssn/i

export function clampPageChars(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_PAGE_CHARS
  return Math.min(MAX_PAGE_CHARS, Math.max(MIN_PAGE_CHARS, Math.round(value)))
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

export function truncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  const limit = Math.max(1, maxChars)
  if (text.length <= limit) return { text, truncated: false }
  const note = '\n\n[Content truncated to fit the free-model context limit.]'
  const budget = Math.max(1, limit - note.length)
  const slice = text.slice(0, budget)
  const breakAt = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('\n'), slice.lastIndexOf('. '))
  const cut = breakAt > budget * 0.6 ? slice.slice(0, breakAt) : slice
  const next = `${cut.trimEnd()}${note}`
  return { text: next.slice(0, limit), truncated: true }
}

export function dedupeRepeatedBlocks(blocks: string[]): string[] {
  const cleaned = blocks.map((block) => block.replace(/\s+/g, ' ').trim()).filter((block) => block.length > 1)
  const counts = new Map<string, number>()
  for (const block of cleaned) counts.set(block, (counts.get(block) ?? 0) + 1)
  const seen = new Map<string, number>()
  const result: string[] = []
  for (const block of cleaned) {
    const seenCount = (seen.get(block) ?? 0) + 1
    seen.set(block, seenCount)
    if ((counts.get(block) ?? 1) > 2 && seenCount > 1) continue
    result.push(block)
  }
  return result
}

export function dedupeStrings(values: string[], limit: number): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    const trimmed = value.replace(/\s+/g, ' ').trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
    if (result.length >= limit) break
  }
  return result
}

export function passesLuhn(digits: string): boolean {
  let sum = 0
  let alternate = false
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = digits.charCodeAt(index) - 48
    if (digit < 0 || digit > 9) return false
    if (alternate) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    alternate = !alternate
  }
  return sum % 10 === 0 && digits.length > 0
}

export function redactSensitive(text: string): string {
  const withoutKeys = text.replace(KEY_PATTERN, '[redacted api key]')
  const withoutSsn = withoutKeys.replace(SSN_PATTERN, '[redacted id]')
  return withoutSsn.replace(CARD_PATTERN, (match) => {
    const digits = match.replace(/\D/g, '')
    if (digits.length < 13 || digits.length > 19) return match
    return passesLuhn(digits) ? '[redacted card number]' : match
  })
}

export function sanitizeHref(href: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(href)
  } catch {
    return null
  }
  if (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:') return parsed.toString()
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  for (const key of [...parsed.searchParams.keys()]) {
    if (SENSITIVE_QUERY.test(key)) parsed.searchParams.set(key, 'redacted')
  }
  if (parsed.hash.length > 1 && SENSITIVE_QUERY.test(parsed.hash)) parsed.hash = ''
  return parsed.toString()
}

export function sanitizePageUrl(url: string): string {
  const sanitized = sanitizeHref(url)
  if (!sanitized) return ''
  if (sanitized.startsWith('mailto:') || sanitized.startsWith('tel:')) return ''
  return sanitized
}

export function hostnameFromUrl(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function contextAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 48)
  const end = Math.min(text.length, index + length + 48)
  return text.slice(start, end).replace(/\s+/g, ' ').trim()
}

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length
}

function pushContact(contacts: PageContact[], seen: Set<string>, contact: PageContact): void {
  const key = contact.type === 'email' ? `email:${contact.value.toLowerCase()}` : `phone:${contact.value.replace(/\D/g, '')}`
  if (seen.has(key)) return
  seen.add(key)
  contacts.push(contact)
}

export function extractContacts(text: string, links: PageLink[] = []): PageContact[] {
  const contacts: PageContact[] = []
  const seen = new Set<string>()

  for (const link of links) {
    if (link.href.startsWith('mailto:')) {
      const email = link.href.slice('mailto:'.length).split('?')[0]?.trim() ?? ''
      if (email && !IMAGE_EXTENSION.test(email)) {
        pushContact(contacts, seen, { type: 'email', value: email, context: link.text || email })
      }
    }
    if (link.href.toLowerCase().startsWith('tel:')) {
      const value = decodeURIComponent(link.href.slice(4)).trim()
      const digits = digitCount(value)
      if (digits >= 10 && digits <= 15) {
        pushContact(contacts, seen, { type: 'phone', value, context: link.text || value })
      }
    }
  }

  const source = text.slice(0, 80_000)
  for (const match of source.matchAll(EMAIL_PATTERN)) {
    const value = match[0]
    if (IMAGE_EXTENSION.test(value)) continue
    const index = match.index ?? 0
    pushContact(contacts, seen, { type: 'email', value, context: contextAround(source, index, value.length) })
  }

  const phoneMatches = [...source.matchAll(INTL_PATTERN), ...source.matchAll(NANP_PATTERN)]
  for (const match of phoneMatches) {
    const value = match[0].replace(/\s+/g, ' ').trim()
    const digits = digitCount(value)
    if (digits < 10 || digits > 15) continue
    const index = match.index ?? 0
    pushContact(contacts, seen, { type: 'phone', value, context: contextAround(source, index, value.length) })
  }

  return contacts.slice(0, 8)
}

export function questionLooksLikeKey(question: string): boolean {
  return /sk-or-[A-Za-z0-9_-]{8,}/i.test(question)
}
