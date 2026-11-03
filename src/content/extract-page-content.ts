import type { PageLink, PageSnapshot, RawPageExtract } from '../types'
import {
  clampPageChars,
  dedupeRepeatedBlocks,
  dedupeStrings,
  extractContacts,
  hostnameFromUrl,
  normalizeWhitespace,
  redactSensitive,
  sanitizeHref,
  sanitizePageUrl,
  truncateText,
} from '../utils/text-utils'

const SHOW_TEXT = 4
const FILTER_REJECT = 2
const FILTER_ACCEPT = 1

const SKIP_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'textarea',
  'select',
  'option',
  'button',
  'nav',
  'video',
  'audio',
  'picture',
  'source',
  'track',
])

const BLOCK_TAGS = new Set([
  'p',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'td',
  'th',
  'blockquote',
  'pre',
  'address',
  'dt',
  'dd',
  'figcaption',
  'summary',
  'caption',
  'div',
  'section',
  'article',
  'tr',
  'main',
])

const COOKIE_PATTERN = /cookie|consent|gdpr|onetrust|cookiebot/i

function isCookieChrome(element: Element): boolean {
  const label = `${element.id} ${element.getAttribute('class') ?? ''}`
  if (!COOKIE_PATTERN.test(label)) return false
  const textLength = element.textContent?.trim().length ?? 0
  return textLength > 0 && textLength < 500
}

function isRejectedElement(element: Element): boolean {
  let current: Element | null = element
  while (current) {
    const tag = current.tagName.toLowerCase()
    if (SKIP_TAGS.has(tag)) return true
    if (current.hasAttribute('hidden')) return true
    const role = current.getAttribute('role')
    if (role === 'navigation' || role === 'search') return true
    if (isCookieChrome(current)) return true
    current = current.parentElement
  }
  return false
}

function isInertContainer(element: Element): boolean {
  let current: Element | null = element
  while (current) {
    const tag = current.tagName.toLowerCase()
    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template' || tag === 'svg') return true
    current = current.parentElement
  }
  return false
}

function nearestBlock(element: Element, root: Element): Element {
  let current: Element | null = element
  while (current) {
    if (BLOCK_TAGS.has(current.tagName.toLowerCase())) return current
    if (current === root) return root
    current = current.parentElement
  }
  return element
}

function contentRoots(body: Element): Element[] {
  const main = body.querySelector('main, article, [role="main"]')
  if (!main) return [body]
  const roots: Element[] = []
  const header = body.querySelector('header, [role="banner"]')
  if (header && !main.contains(header)) roots.push(header)
  roots.push(main)
  const footer = body.querySelector('footer, [role="contentinfo"]')
  if (footer && !main.contains(footer)) roots.push(footer)
  return roots
}

function collectBlocks(doc: Document, root: Element, blocks: string[], headings: string[], addresses: string[]): boolean {
  const groups: { element: Element; parts: string[] }[] = []
  const index = new Map<Element, number>()
  const walker = doc.createTreeWalker(root, SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent || isRejectedElement(parent)) return FILTER_REJECT
      if (!node.textContent?.trim()) return FILTER_REJECT
      return FILTER_ACCEPT
    },
  })
  let limited = false
  let nodes = 0
  let current = walker.nextNode()
  while (current) {
    nodes += 1
    if (nodes > 4000) {
      limited = true
      break
    }
    const parent = current.parentElement
    if (parent) {
      const block = nearestBlock(parent, root)
      let position = index.get(block)
      if (position === undefined) {
        position = groups.length
        index.set(block, position)
        groups.push({ element: block, parts: [] })
      }
      groups[position]?.parts.push(current.textContent ?? '')
    }
    current = walker.nextNode()
  }

  for (const group of groups) {
    const text = group.parts.join(' ').replace(/\s+/g, ' ').trim()
    if (text.length < 2) continue
    const tag = group.element.tagName.toLowerCase()
    if (/^h[1-4]$/.test(tag)) headings.push(text.slice(0, 200))
    if (tag === 'address') addresses.push(text.slice(0, 300))
    blocks.push(text.slice(0, 2000))
    if (blocks.length >= 250) {
      limited = true
      break
    }
  }
  return limited
}

function collectLinks(doc: Document): PageLink[] {
  const base = doc.baseURI || doc.URL
  const links: PageLink[] = []
  const seen = new Set<string>()
  doc.querySelectorAll('a[href]').forEach((node) => {
    if (links.length >= 60 || isInertContainer(node)) return
    const rawHref = node.getAttribute('href')
    if (!rawHref) return
    let absolute: string
    try {
      absolute = new URL(rawHref, base).toString()
    } catch {
      return
    }
    const href = sanitizeHref(absolute)
    if (!href || seen.has(href)) return
    seen.add(href)
    let text = (node.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!text) {
      if (href.startsWith('mailto:')) text = href.slice('mailto:'.length).split('?')[0] || 'Email'
      else if (href.toLowerCase().startsWith('tel:')) text = decodeURIComponent(href.slice(4))
      else text = 'Link'
    }
    links.push({ text, href })
  })
  return links
}

export function collectSnapshot(doc: Document): RawPageExtract {
  const title = (doc.title || '').replace(/\s+/g, ' ').trim().slice(0, 300)
  const url = sanitizePageUrl(doc.URL || '')
  if (!doc.body) {
    return { url, title, headings: [], blocks: [], links: collectLinks(doc), addresses: [], limited: false }
  }
  const headings: string[] = []
  const blocks: string[] = []
  const addresses: string[] = []
  let limited = false
  for (const root of contentRoots(doc.body)) {
    if (collectBlocks(doc, root, blocks, headings, addresses)) limited = true
  }
  doc.querySelectorAll('address').forEach((node) => {
    if (addresses.length >= 5 || isRejectedElement(node)) return
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (text.length >= 8 && text.length <= 300) addresses.push(text)
  })
  return {
    url,
    title,
    headings: headings.slice(0, 40),
    blocks,
    links: collectLinks(doc),
    addresses: addresses.slice(0, 5),
    limited,
  }
}

function clipString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : ''
}

function clipList(value: unknown, limit: number, maxItem: number): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    const text = clipString(item, maxItem).trim()
    if (!text) continue
    result.push(text)
    if (result.length >= limit) break
  }
  return result
}

export function sanitizeRawExtract(value: unknown): RawPageExtract | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<RawPageExtract>
  const links: PageLink[] = []
  if (Array.isArray(raw.links)) {
    for (const link of raw.links) {
      if (!link || typeof link !== 'object') continue
      const candidate = link as Partial<PageLink>
      const href = sanitizeHref(clipString(candidate.href, 2000))
      if (!href) continue
      const text = clipString(candidate.text, 120).replace(/\s+/g, ' ').trim() || 'Link'
      links.push({ text, href })
      if (links.length >= 60) break
    }
  }
  return {
    url: sanitizePageUrl(clipString(raw.url, 2000)),
    title: clipString(raw.title, 300),
    headings: clipList(raw.headings, 40, 200),
    blocks: clipList(raw.blocks, 250, 2000),
    links,
    addresses: clipList(raw.addresses, 5, 300),
    limited: Boolean(raw.limited),
  }
}

export function isEmptySnapshot(snapshot: PageSnapshot): boolean {
  return (
    snapshot.text.trim().length < 10 &&
    snapshot.links.length === 0 &&
    snapshot.contacts.length === 0 &&
    snapshot.addresses.length === 0 &&
    snapshot.headings.length === 0
  )
}

export function normalizePageExtract(value: unknown, maxChars: number): PageSnapshot | null {
  const raw = sanitizeRawExtract(value)
  if (!raw) return null
  const headings = dedupeStrings(
    raw.headings.map((heading) => redactSensitive(heading)),
    40,
  )
  const blocks = dedupeRepeatedBlocks(raw.blocks).map((block) => redactSensitive(block))
  const addresses = dedupeStrings(
    raw.addresses.map((address) => redactSensitive(address)).filter((address) => address.length >= 8),
    5,
  )
  const redacted = redactSensitive(normalizeWhitespace(blocks.join('\n\n')).slice(0, 80_000))
  const limitedText = truncateText(redacted, clampPageChars(maxChars))
  const url = sanitizePageUrl(raw.url)
  return {
    url,
    title: redactSensitive(raw.title).slice(0, 300),
    hostname: hostnameFromUrl(url),
    headings,
    text: limitedText.text,
    links: raw.links,
    contacts: extractContacts(redacted, raw.links),
    addresses,
    truncated: limitedText.truncated || raw.limited,
    thin: redacted.trim().length < 80,
    charCount: limitedText.text.length,
  }
}
