import type { AnswerSources, PageContact, PageLink, PageSnapshot } from '../types'

const LINK_HINT = /contact|about|pricing|price|support|email|phone|location|address|mailto:|tel:/i
const CONTACT_QUESTION = /contact|phone|e-?mail|call|address|location|where (are|is|can)|reach/i
const ADDRESS_QUESTION = /address|location|where (are|is)|office|visit|contact/i

export function normalizeHref(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ''
    const text = parsed.toString()
    return text.endsWith('/') && parsed.pathname !== '/' ? text.slice(0, -1) : text
  } catch {
    return url.trim()
  }
}

export function resolveVerifiedUrl(url: string, allowed: readonly string[]): string | null {
  const map = new Map(allowed.map((href) => [normalizeHref(href), href]))
  const match = map.get(normalizeHref(url))
  if (!match) return null
  let parsed: URL
  try {
    parsed = new URL(match)
  } catch {
    return null
  }
  if (!['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) return null
  return match
}

export function scoreLink(link: PageLink, haystack: string): number {
  const href = link.href.toLowerCase()
  const text = link.text.toLowerCase()
  const lowered = haystack.toLowerCase()
  let score = 0
  if ((href.startsWith('mailto:') || href.startsWith('tel:')) && CONTACT_QUESTION.test(lowered)) score += 5
  if (LINK_HINT.test(`${href} ${text}`) && LINK_HINT.test(lowered)) score += 3
  if (lowered.includes(href) || (text.length > 3 && lowered.includes(text))) score += 4
  return score
}

export function selectPromptLinks(links: PageLink[], question: string): PageLink[] {
  const ranked = links.map((link, index) => ({ link, index, score: scoreLink(link, question) }))
  ranked.sort((left, right) => right.score - left.score || left.index - right.index)
  const picked = ranked.filter((item) => item.score > 0).slice(0, 20)
  if (picked.length >= 8) return picked.map((item) => item.link)
  const used = new Set(picked.map((item) => item.link.href))
  for (const item of ranked) {
    if (used.has(item.link.href)) continue
    picked.push(item)
    used.add(item.link.href)
    if (picked.length >= 12) break
  }
  return picked.map((item) => item.link)
}

export function selectReferenceLinks(links: PageLink[], question: string, answer: string): PageLink[] {
  const haystack = `${question}\n${answer}`
  return links
    .map((link, index) => ({ link, index, score: scoreLink(link, haystack) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, 5)
    .map((item) => item.link)
}

function contactAppears(contact: PageContact, answer: string): boolean {
  if (contact.type === 'email') return answer.toLowerCase().includes(contact.value.toLowerCase())
  const digits = contact.value.replace(/\D/g, '')
  const answerDigits = answer.replace(/\D/g, '')
  return digits.length >= 10 && answerDigits.includes(digits)
}

export function selectRelevantContacts(contacts: PageContact[], question: string, answer: string): PageContact[] {
  if (CONTACT_QUESTION.test(question)) return contacts.slice(0, 6)
  return contacts.filter((contact) => contactAppears(contact, answer)).slice(0, 6)
}

export function selectRelevantAddresses(addresses: string[], question: string, answer: string): string[] {
  const lowered = answer.toLowerCase()
  if (ADDRESS_QUESTION.test(question)) return addresses.slice(0, 3)
  return addresses.filter((address) => address.length > 8 && lowered.includes(address.toLowerCase())).slice(0, 3)
}

export function matchSections(headings: string[], answer: string): string[] {
  const haystack = answer.toLowerCase()
  const matches: string[] = []
  for (const heading of headings) {
    const trimmed = heading.trim()
    if (trimmed.length < 4 || trimmed.length > 80) continue
    if (!haystack.includes(trimmed.toLowerCase())) continue
    matches.push(trimmed)
    if (matches.length >= 3) break
  }
  return matches
}

export function buildAnswerSources(input: { snapshot: PageSnapshot; answer: string; question: string }): AnswerSources {
  return {
    pageTitle: input.snapshot.title,
    pageUrl: input.snapshot.url,
    hostname: input.snapshot.hostname,
    sections: matchSections(input.snapshot.headings, input.answer),
    links: selectReferenceLinks(input.snapshot.links, input.question, input.answer),
    contacts: selectRelevantContacts(input.snapshot.contacts, input.question, input.answer),
    addresses: selectRelevantAddresses(input.snapshot.addresses, input.question, input.answer),
  }
}
