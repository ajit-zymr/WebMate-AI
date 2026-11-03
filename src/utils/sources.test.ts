import { describe, expect, it } from 'vitest'
import type { PageSnapshot } from '../types'
import { buildAnswerSources, resolveVerifiedUrl, selectReferenceLinks } from './sources'

const snapshot: PageSnapshot = {
  url: 'https://acme.test/about',
  title: 'Acme Widgets',
  hostname: 'acme.test',
  headings: ['Contact'],
  text: 'Email hello@acme.test',
  links: [
    { text: 'Pricing', href: 'https://acme.test/pricing' },
    { text: 'Email', href: 'mailto:hello@acme.test' },
    { text: 'Blog', href: 'https://acme.test/blog' },
  ],
  contacts: [
    { type: 'email', value: 'hello@acme.test', context: 'Email us' },
    { type: 'phone', value: '+1 (415) 555-0134', context: 'Call' },
  ],
  addresses: ['500 Market Street, San Francisco, CA'],
  truncated: false,
  thin: false,
  charCount: 20,
}

describe('source references', () => {
  it('only links destinations that were extracted from the page', () => {
    expect(resolveVerifiedUrl('https://evil.example/phish', snapshot.links.map((link) => link.href))).toBeNull()
    expect(resolveVerifiedUrl('javascript:alert(1)', ['javascript:alert(1)'])).toBeNull()
    expect(resolveVerifiedUrl('https://acme.test/pricing', snapshot.links.map((link) => link.href))).toBe(
      'https://acme.test/pricing',
    )
  })

  it('shows a pricing link when the answer mentions it and hides unrelated links', () => {
    const links = selectReferenceLinks(snapshot.links, 'Where is pricing?', 'Pricing is listed on the page.')
    expect(links.map((link) => link.href)).toContain('https://acme.test/pricing')
    expect(links.map((link) => link.href)).not.toContain('https://acme.test/blog')
  })

  it('shows extracted contacts for a contact question even if the answer missed them', () => {
    const sources = buildAnswerSources({
      snapshot,
      question: 'Find contact details',
      answer: 'I could not locate them.',
    })
    expect(sources.contacts.map((contact) => contact.value)).toContain('hello@acme.test')
    expect(sources.contacts.map((contact) => contact.value)).toContain('+1 (415) 555-0134')
    expect(sources.pageUrl).toBe('https://acme.test/about')
    expect(sources.addresses[0]).toContain('500 Market Street')
  })

  it('does not attach contacts to an unrelated summary unless the answer repeats them', () => {
    const sources = buildAnswerSources({
      snapshot,
      question: 'Summarize this page',
      answer: 'The company builds widgets.',
    })
    expect(sources.contacts).toEqual([])
    expect(sources.addresses).toEqual([])
  })
})
