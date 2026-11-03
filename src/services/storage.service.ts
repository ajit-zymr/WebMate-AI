import type { AnswerSources, ChatMessage, FreeModelOption, FreeRouterStatus, PageContact, PageLink, Settings, ThemeSetting } from '../types'
import { DEFAULT_MAX_PAGE_CHARS, FREE_ROUTER_MODEL } from '../types'
import { toPersistedMessages } from './chat-state'
import { isSelectableFreeId } from './free-models'
import { clampPageChars } from '../utils/text-utils'

export const SETTINGS_KEY = 'settings'
export const API_KEY_KEY = 'apiKey'
export const HISTORY_KEY = 'chatHistory'

export interface KeyValueStore {
  get(keys: string[]): Promise<Record<string, unknown>>
  set(items: Record<string, unknown>): Promise<void>
  remove(keys: string[]): Promise<void>
  clear(): Promise<void>
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: FREE_ROUTER_MODEL,
  theme: 'system',
  maxPageChars: DEFAULT_MAX_PAGE_CHARS,
  persistHistory: false,
  verifiedModels: [],
  verifiedAt: 0,
  freeRouterStatus: 'absent',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function isPageLink(value: unknown): value is PageLink {
  return isRecord(value) && typeof value.text === 'string' && typeof value.href === 'string'
}

function isPageContact(value: unknown): value is PageContact {
  return (
    isRecord(value) &&
    (value.type === 'email' || value.type === 'phone') &&
    typeof value.value === 'string' &&
    typeof value.context === 'string'
  )
}

function isAnswerSources(value: unknown): value is AnswerSources {
  if (!isRecord(value)) return false
  if (typeof value.pageTitle !== 'string' || typeof value.pageUrl !== 'string' || typeof value.hostname !== 'string') {
    return false
  }
  if (!Array.isArray(value.sections) || !value.sections.every((item) => typeof item === 'string')) return false
  if (!Array.isArray(value.links) || !value.links.every(isPageLink)) return false
  if (!Array.isArray(value.contacts) || !value.contacts.every(isPageContact)) return false
  if (!Array.isArray(value.addresses) || !value.addresses.every((item) => typeof item === 'string')) return false
  return true
}

function sanitizeTheme(value: unknown): ThemeSetting {
  return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
}

function sanitizeRouterStatus(value: unknown): FreeRouterStatus {
  return value === 'free' || value === 'paid' || value === 'absent' ? value : 'absent'
}

function sanitizeModels(value: unknown): FreeModelOption[] {
  if (!Array.isArray(value)) return []
  const models: FreeModelOption[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isSelectableFreeId(item.id)) continue
    if (item.id.trim() === FREE_ROUTER_MODEL) continue
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.id.trim()
    models.push({ id: item.id.trim(), name })
    if (models.length >= 40) break
  }
  return models
}

export function sanitizeSettings(value: unknown): Settings {
  const record = isRecord(value) ? value : {}
  const requestedModel = typeof record.model === 'string' ? record.model.trim() : ''
  const model = requestedModel && isSelectableFreeId(requestedModel) ? requestedModel : FREE_ROUTER_MODEL
  const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : ''
  return {
    apiKey,
    model,
    theme: sanitizeTheme(record.theme),
    maxPageChars: clampPageChars(typeof record.maxPageChars === 'number' ? record.maxPageChars : DEFAULT_MAX_PAGE_CHARS),
    persistHistory: record.persistHistory === true,
    verifiedModels: sanitizeModels(record.verifiedModels),
    verifiedAt: typeof record.verifiedAt === 'number' && Number.isFinite(record.verifiedAt) ? record.verifiedAt : 0,
    freeRouterStatus: sanitizeRouterStatus(record.freeRouterStatus),
  }
}

export function sanitizeHistory(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return []
  const messages: ChatMessage[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    if (item.role !== 'user' && item.role !== 'assistant') continue
    if (typeof item.id !== 'string' || typeof item.content !== 'string' || typeof item.createdAt !== 'number') continue
    const status = item.status
    messages.push({
      id: item.id,
      role: item.role,
      content: item.content.slice(0, 20_000),
      createdAt: item.createdAt,
      status:
        status === 'complete' || status === 'error' || status === 'stopped' || status === 'streaming'
          ? status === 'streaming'
            ? 'stopped'
            : status
          : undefined,
      errorCode: typeof item.errorCode === 'string' ? (item.errorCode as ChatMessage['errorCode']) : undefined,
      errorMessage: typeof item.errorMessage === 'string' ? item.errorMessage.slice(0, 500) : undefined,
      retryable: item.retryable === true,
      sources: isAnswerSources(item.sources) ? item.sources : undefined,
      notices: Array.isArray(item.notices) ? item.notices.filter((notice) => typeof notice === 'string').slice(0, 6) : undefined,
      pageHostname: typeof item.pageHostname === 'string' ? item.pageHostname : undefined,
      pageUrl: typeof item.pageUrl === 'string' ? item.pageUrl : undefined,
    })
  }
  return messages.slice(-40)
}

export function memoryStore(initial: Record<string, unknown> = {}): KeyValueStore {
  const data: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(initial)) data[key] = structuredClone(value)
  return {
    async get(keys) {
      const result: Record<string, unknown> = {}
      for (const key of keys) {
        if (key in data) result[key] = structuredClone(data[key])
      }
      return result
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) data[key] = structuredClone(value)
    },
    async remove(keys) {
      for (const key of keys) delete data[key]
    },
    async clear() {
      for (const key of Object.keys(data)) delete data[key]
    },
  }
}

export function chromeStorage(): KeyValueStore {
  return {
    async get(keys) {
      return chrome.storage.local.get(keys)
    },
    async set(items) {
      await chrome.storage.local.set(items)
    },
    async remove(keys) {
      await chrome.storage.local.remove(keys)
    },
    async clear() {
      await chrome.storage.local.clear()
    },
  }
}

export async function loadSettings(store: KeyValueStore): Promise<{ settings: Settings; modelReset: boolean }> {
  const data = await store.get([SETTINGS_KEY, API_KEY_KEY])
  const stored = data[SETTINGS_KEY]
  const apiKey = typeof data[API_KEY_KEY] === 'string' ? data[API_KEY_KEY] : ''
  const merged = { ...(isRecord(stored) ? stored : {}), apiKey }
  const settings = sanitizeSettings(merged)
  const storedModel = isRecord(stored) && typeof stored.model === 'string' ? stored.model.trim() : ''
  const modelReset = storedModel.length > 0 && storedModel !== settings.model
  if (modelReset) await saveSettings(store, settings)
  return { settings, modelReset }
}

export async function saveSettings(store: KeyValueStore, settings: Settings): Promise<void> {
  const sanitized = sanitizeSettings(settings)
  const { apiKey, ...rest } = sanitized
  await store.set({
    [SETTINGS_KEY]: rest,
    [API_KEY_KEY]: apiKey,
  })
}

export async function saveHistory(store: KeyValueStore, messages: ChatMessage[]): Promise<void> {
  await store.set({ [HISTORY_KEY]: toPersistedMessages(messages) })
}

export async function loadHistory(store: KeyValueStore): Promise<ChatMessage[]> {
  const data = await store.get([HISTORY_KEY])
  return sanitizeHistory(data[HISTORY_KEY])
}

export async function clearHistory(store: KeyValueStore): Promise<void> {
  await store.remove([HISTORY_KEY])
}

export async function clearAllData(store: KeyValueStore): Promise<void> {
  await store.clear()
}
