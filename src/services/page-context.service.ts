import { isEmptySnapshot, normalizePageExtract, sanitizeRawExtract } from '../content/extract-page-content'
import type { PageAccess, PageSnapshot, RawPageExtract } from '../types'
import { AppRequestError, createAppError } from '../utils/errors'

const BLOCKED_PROTOCOLS = new Set([
  'chrome:',
  'chrome-extension:',
  'chrome-untrusted:',
  'edge:',
  'about:',
  'devtools:',
  'view-source:',
  'brave:',
  'opera:',
  'vivaldi:',
  'file:',
  'data:',
  'blob:',
  'javascript:',
  'filesystem:',
  'moz-extension:',
])

export function classifyPageUrl(url: string | undefined, title = ''): PageAccess {
  if (!url) {
    return {
      state: 'needs-access',
      url: '',
      title,
      hostname: '',
      message:
        'WebMate cannot see this tab’s address yet. Click the WebMate icon while this tab is active, or allow site access in Settings.',
    }
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return {
      state: 'unsupported',
      url,
      title,
      hostname: '',
      message: 'This tab’s address is not a page WebMate can read.',
    }
  }

  const hostname = parsed.hostname
  if (parsed.protocol === 'file:') {
    return restricted(url, title, hostname, 'WebMate cannot read local files.')
  }
  if (isWebStore(parsed)) {
    return restricted(url, title, hostname, 'Chrome Web Store pages cannot be read by extensions.')
  }
  if (BLOCKED_PROTOCOLS.has(parsed.protocol)) {
    return restricted(url, title, hostname, 'This browser page cannot be read. Open a normal website and ask again.')
  }
  if (isPdf(parsed)) {
    return {
      state: 'unsupported',
      url,
      title,
      hostname,
      message: 'This looks like a PDF. WebMate can only read text from regular web pages, and it cannot open the PDF viewer.',
    }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      state: 'unsupported',
      url,
      title,
      hostname,
      message: 'WebMate can only read normal http and https websites.',
    }
  }
  return { state: 'ready', url, title, hostname, message: '' }
}

function restricted(url: string, title: string, hostname: string, message: string): PageAccess {
  return { state: 'restricted', url, title, hostname, message }
}

function isWebStore(url: URL): boolean {
  return (
    url.hostname === 'chromewebstore.google.com' ||
    (url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore'))
  )
}

function isPdf(url: URL): boolean {
  return /\.pdf$/i.test(url.pathname)
}

export function describeTab(tab: { url?: string; title?: string } | undefined): PageAccess {
  if (!tab) {
    return {
      state: 'unknown',
      url: '',
      title: '',
      hostname: '',
      message: 'No active tab is available.',
    }
  }
  return classifyPageUrl(tab.url, tab.title ?? '')
}

export function mapScriptingError(error: unknown): ReturnType<typeof createAppError> {
  const message = error instanceof Error ? error.message : ''
  if (/gallery|web store|cannot be scripted/i.test(message)) {
    return createAppError('RESTRICTED_PAGE', 'Chrome Web Store pages cannot be read by extensions.')
  }
  if (/chrome:\/\/|edge:\/\/|devtools:|cannot access a chrome/i.test(message)) {
    return createAppError('RESTRICTED_PAGE', 'This browser page cannot be read. Open a normal website and ask again.')
  }
  if (/pdf/i.test(message)) {
    return createAppError('UNSUPPORTED_PAGE', 'This looks like a PDF or a viewer WebMate cannot read.')
  }
  if (/cannot access|permission|access denied|host permission/i.test(message)) {
    return createAppError('NEEDS_PERMISSION')
  }
  return createAppError(
    'UNSUPPORTED_PAGE',
    'WebMate could not read this page. It may be restricted, or Chrome may need you to allow site access.',
  )
}

export async function queryActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  try {
    const current = await chrome.windows.getCurrent()
    const tabs = await chrome.tabs.query({ active: true, windowId: current.id })
    if (tabs[0]) return tabs[0]
  } catch {
    // Fall through to the last focused window.
  }
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  return tabs[0]
}

interface ExtractMessage {
  type: 'WEBMATE_PAGE_EXTRACT'
  ok: boolean
  payload?: unknown
  error?: string
}

interface Waiter {
  tabId: number
  resolve: (value: RawPageExtract) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

let waiter: Waiter | null = null
let listening = false

function isExtractMessage(value: unknown): value is ExtractMessage {
  if (!value || typeof value !== 'object') return false
  const message = value as Partial<ExtractMessage>
  return message.type === 'WEBMATE_PAGE_EXTRACT' && typeof message.ok === 'boolean'
}

function ensureListener(): void {
  if (listening || !globalThis.chrome?.runtime?.onMessage) return
  listening = true
  chrome.runtime.onMessage.addListener((message: unknown, sender) => {
    if (!waiter || !isExtractMessage(message) || sender.tab?.id !== waiter.tabId) return
    const current = waiter
    waiter = null
    clearTimeout(current.timer)
    if (!message.ok) {
      current.reject(new Error('EXTRACT_FAILED'))
      return
    }
    const raw = sanitizeRawExtract(message.payload)
    if (!raw) {
      current.reject(new Error('EXTRACT_FAILED'))
      return
    }
    current.resolve(raw)
  })
}

function waitForExtract(tabId: number, timeoutMs = 8000): Promise<RawPageExtract> {
  ensureListener()
  if (waiter) {
    clearTimeout(waiter.timer)
    waiter.reject(new Error('REPLACED'))
    waiter = null
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (waiter?.timer === timer) waiter = null
      reject(new Error('TIMEOUT'))
    }, timeoutMs)
    waiter = { tabId, resolve, reject, timer }
  })
}

export function cancelExtractWait(): void {
  if (!waiter) return
  clearTimeout(waiter.timer)
  const current = waiter
  waiter = null
  current.reject(new Error('CANCELLED'))
}

export async function readActivePage(maxChars: number, onTab?: (tabId: number) => void): Promise<PageSnapshot> {
  const tab = await queryActiveTab()
  const access = describeTab(tab)
  if (!tab?.id) throw new AppRequestError(createAppError('UNKNOWN', 'No active tab is available.'))
  onTab?.(tab.id)
  if (access.state === 'needs-access') throw new AppRequestError(createAppError('NEEDS_PERMISSION', access.message))
  if (access.state === 'restricted') throw new AppRequestError(createAppError('RESTRICTED_PAGE', access.message))
  if (access.state !== 'ready') throw new AppRequestError(createAppError('UNSUPPORTED_PAGE', access.message || undefined))

  const pending = waitForExtract(tab.id)
  void pending.catch(() => undefined)
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content/extract-page-content.js'],
    })
  } catch (error) {
    cancelExtractWait()
    throw new AppRequestError(mapScriptingError(error))
  }

  let raw: RawPageExtract
  try {
    raw = await pending
  } catch (error) {
    if (error instanceof Error && (error.message === 'TIMEOUT' || error.message === 'EXTRACT_FAILED')) {
      throw new AppRequestError(
        createAppError('UNSUPPORTED_PAGE', 'The page did not return content. It may be restricted or still loading.'),
      )
    }
    throw new AppRequestError(createAppError('UNSUPPORTED_PAGE'))
  }

  const snapshot = normalizePageExtract(raw, maxChars)
  if (!snapshot) throw new AppRequestError(createAppError('BAD_RESPONSE'))
  if (isEmptySnapshot(snapshot)) throw new AppRequestError(createAppError('EMPTY_PAGE'))
  return snapshot
}
