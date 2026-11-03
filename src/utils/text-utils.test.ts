import { describe, expect, it } from 'vitest'
import {
  clampPageChars,
  dedupeRepeatedBlocks,
  extractContacts,
  passesLuhn,
  redactSensitive,
  sanitizePageUrl,
  truncateText,
} from './text-utils'

describe('text limits', () => {
  it('truncates long text inside the requested limit', () => {
    const result = truncateText(`${'Paragraph one. '.repeat(50)}\n\n${'Paragraph two. '.repeat(50)}`, 240)
    expect(result.truncated).toBe(true)
    expect(result.text.length).toBeLessThanOrEqual(240)
    expect(result.text).toContain('truncated')
  })

  it('leaves short text unchanged', () => {
    expect(truncateText('Short page.', 100)).toEqual({ text: 'Short page.', truncated: false })
  })

  it('clamps the page budget', () => {
    expect(clampPageChars(10)).toBe(2000)
    expect(clampPageChars(999_999)).toBe(20_000)
    expect(clampPageChars(Number.NaN)).toBe(12_000)
  })

  it('drops repeated blocks', () => {
    const blocks = dedupeRepeatedBlocks(['Same line', 'Same line', 'Same line', 'Unique line'])
    expect(blocks).toEqual(['Same line', 'Unique line'])
  })
})

describe('sensitive text', () => {
  it('redacts card numbers that pass the Luhn check and leaves phone numbers', () => {
    expect(passesLuhn('4242424242424242')).toBe(true)
    const text = 'Call +1 (415) 555-0134. Card 4242 4242 4242 4242. SSN 123-45-6789. Key sk-or-v1-abcdefghijklmnop.'
    const redacted = redactSensitive(text)
    expect(redacted).toContain('+1 (415) 555-0134')
    expect(redacted).toContain('[redacted card number]')
    expect(redacted).toContain('[redacted id]')
    expect(redacted).toContain('[redacted api key]')
    expect(redacted).not.toContain('4242')
    expect(redacted).not.toContain('sk-or-v1-abcdefghijklmnop')
  })

  it('removes sensitive query parameters from a page url', () => {
    const url = sanitizePageUrl('https://acme.test/about?token=sekret&plan=basic')
    expect(url).not.toContain('sekret')
    expect(url).toContain('plan=basic')
  })
})

describe('contact extraction', () => {
  it('finds emails and phone numbers without treating ordinary numbers as phones', () => {
    const contacts = extractContacts(
      'Updated in 2024 for 150 people. Email hello@acme.test. Call +1 (415) 555-0134. Order 100200300400. File sprite@2x.png.',
      [{ text: 'Email', href: 'mailto:sales@acme.test' }],
    )
    const emails = contacts.filter((contact) => contact.type === 'email').map((contact) => contact.value)
    const phones = contacts.filter((contact) => contact.type === 'phone').map((contact) => contact.value)
    expect(emails).toContain('hello@acme.test')
    expect(emails).toContain('sales@acme.test')
    expect(emails.some((email) => email.includes('sprite'))).toBe(false)
    expect(phones).toEqual(['+1 (415) 555-0134'])
  })

  it('reads tel links', () => {
    const contacts = extractContacts('', [{ text: 'Call', href: 'tel:+44-20-7946-0958' }])
    expect(contacts).toEqual([expect.objectContaining({ type: 'phone', value: '+44-20-7946-0958' })])
  })
})
