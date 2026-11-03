import { describe, expect, it } from 'vitest'
import { FREE_ROUTER_MODEL } from '../types'
import {
  API_KEY_KEY,
  HISTORY_KEY,
  SETTINGS_KEY,
  clearAllData,
  clearHistory,
  loadHistory,
  memoryStore,
  sanitizeHistory,
  sanitizeSettings,
  saveHistory,
  saveSettings,
} from './storage.service'
import type { ChatMessage } from '../types'

describe('settings and history storage', () => {
  it('resets a paid model id to the free router and clamps page size', () => {
    const settings = sanitizeSettings({ model: 'openai/gpt-4o', maxPageChars: 5, apiKey: '  secret-key  ' })
    expect(settings.model).toBe(FREE_ROUTER_MODEL)
    expect(settings.maxPageChars).toBe(2000)
    expect(settings.apiKey).toBe('secret-key')
  })

  it('stores the API key apart from settings and chat history', async () => {
    const store = memoryStore()
    await saveSettings(store, sanitizeSettings({ apiKey: 'sk-or-test-value', model: FREE_ROUTER_MODEL }))
    const saved = await store.get([SETTINGS_KEY, API_KEY_KEY])
    expect(saved[API_KEY_KEY]).toBe('sk-or-test-value')
    expect(JSON.stringify(saved[SETTINGS_KEY])).not.toContain('sk-or-test-value')

    const message = {
      id: '1',
      role: 'user',
      content: 'hello',
      createdAt: 1,
      apiKey: 'sk-or-v1-shouldnotpersist',
    } as ChatMessage & { apiKey: string }
    await saveHistory(store, [message])
    const history = await loadHistory(store)
    expect(JSON.stringify(history)).not.toContain('shouldnotpersist')
    await clearHistory(store)
    const afterClear = await store.get([API_KEY_KEY, HISTORY_KEY])
    expect(afterClear[API_KEY_KEY]).toBe('sk-or-test-value')
    expect(afterClear[HISTORY_KEY]).toBeUndefined()
    await clearAllData(store)
    expect(await store.get([API_KEY_KEY, SETTINGS_KEY, HISTORY_KEY])).toEqual({})
  })

  it('drops malformed history entries', () => {
    expect(sanitizeHistory([{ role: 'system', content: 'nope' }, { role: 'user', id: '1', content: 'Hi', createdAt: 2 }])).toEqual([
      expect.objectContaining({ role: 'user', content: 'Hi' }),
    ])
  })
})
