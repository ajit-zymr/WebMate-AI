import { describe, expect, it } from 'vitest'
import { classifyPageUrl, describeTab, mapScriptingError } from './page-context.service'

describe('page access', () => {
  it('classifies readable sites, restricted pages, the web store, and pdfs', () => {
    expect(classifyPageUrl('https://acme.test/about').state).toBe('ready')
    expect(classifyPageUrl('https://acme.test/about').hostname).toBe('acme.test')
    expect(classifyPageUrl('chrome://extensions').state).toBe('restricted')
    expect(classifyPageUrl('chrome-extension://abc/index.html').state).toBe('restricted')
    expect(classifyPageUrl('file:///tmp/page.html').message).toMatch(/local files/i)
    expect(classifyPageUrl('https://chromewebstore.google.com/detail/example').message).toMatch(/Web Store/i)
    expect(classifyPageUrl('https://chrome.google.com/webstore/category/extensions').state).toBe('restricted')
    expect(classifyPageUrl('https://acme.test/files/guide.pdf').message).toMatch(/PDF/)
    expect(classifyPageUrl('https://acme.test/files/guide.PDF?download=1').state).toBe('unsupported')
    expect(classifyPageUrl(undefined).state).toBe('needs-access')
    expect(describeTab(undefined).state).toBe('unknown')
  })

  it('maps scripting failures to permission or restricted-page errors', () => {
    expect(mapScriptingError(new Error('Cannot access contents of the page')).code).toBe('NEEDS_PERMISSION')
    expect(mapScriptingError(new Error('The extensions gallery cannot be scripted')).code).toBe('RESTRICTED_PAGE')
    expect(mapScriptingError(new Error('Cannot access a chrome:// URL')).code).toBe('RESTRICTED_PAGE')
  })
})
