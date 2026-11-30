import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../types'
import { createAppError } from '../utils/errors'
import {
  chatReducer,
  dropTrailingFailedAssistant,
  historyBeforeQuestion,
  initialChatState,
  lastUserQuestion,
  recentTranscript,
  toPersistedMessages,
} from './chat-state'

function user(content: string): ChatMessage {
  return { id: `user-${content}`, role: 'user', content, createdAt: 1 }
}

describe('conversation state', () => {
  it('tracks send, streaming, failure, retry, and clear', () => {
    let state = chatReducer(initialChatState, {
      type: 'send',
      id: 'u1',
      question: 'Summarize this page',
      createdAt: 1,
      pageHostname: 'acme.test',
    })
    expect(state.phase).toBe('loading')
    expect(state.messages[0]?.content).toBe('Summarize this page')

    state = chatReducer(state, { type: 'assistant-start', id: 'a1', createdAt: 2 })
    state = chatReducer(state, { type: 'delta', id: 'a1', text: 'Hello' })
    state = chatReducer(state, { type: 'delta', id: 'a1', text: ' there' })
    expect(state.messages[1]?.content).toBe('Hello there')

    state = chatReducer(state, { type: 'fail', id: 'a1', error: createAppError('RATE_LIMIT') })
    expect(state.phase).toBe('idle')
    expect(state.messages[1]).toMatchObject({
      content: 'Hello there',
      status: 'error',
      errorCode: 'RATE_LIMIT',
      retryable: true,
    })

    state = chatReducer(state, { type: 'prepare-retry' })
    expect(state.messages).toHaveLength(1)
    expect(state.phase).toBe('loading')
    state = chatReducer(state, { type: 'clear' })
    expect(state).toEqual(initialChatState)
  })

  it('shows an empty-reply retry note without keeping it in the answer', () => {
    let state = chatReducer(initialChatState, { type: 'send', id: 'u1', question: 'Summarize this page', createdAt: 1 })
    state = chatReducer(state, { type: 'assistant-start', id: 'a1', createdAt: 2 })
    state = chatReducer(state, { type: 'status-note', id: 'a1', note: 'The first reply was empty. Trying once more.' })
    expect(state.messages[1]).toMatchObject({
      content: '',
      status: 'streaming',
      statusNote: 'The first reply was empty. Trying once more.',
    })
    state = chatReducer(state, { type: 'delta', id: 'a1', text: 'A short summary.' })
    expect(state.messages[1]?.content).toBe('A short summary.')
    expect(state.messages[1]?.statusNote).toBeUndefined()
  })

  it('keeps a stopped partial answer retryable and ignores hydrate while a chat exists', () => {
    let state = chatReducer(initialChatState, { type: 'send', id: 'u1', question: 'Hi', createdAt: 1 })
    state = chatReducer(state, { type: 'assistant-start', id: 'a1', createdAt: 2 })
    state = chatReducer(state, { type: 'delta', id: 'a1', text: 'Partial' })
    state = chatReducer(state, { type: 'stop', id: 'a1', notices: ['Stopped.'] })
    expect(state.messages[1]).toMatchObject({ status: 'stopped', content: 'Partial', retryable: true })
    const hydrated = chatReducer(state, { type: 'hydrate', messages: [user('old')] })
    expect(hydrated.messages[0]?.content).toBe('Hi')
  })

  it('builds a short transcript and strips secrets from persisted messages', () => {
    const messages: ChatMessage[] = [
      user('What services are listed?'),
      { id: 'a1', role: 'assistant', content: 'B'.repeat(2000), createdAt: 2, status: 'complete' },
      user('Find the phone'),
    ]
    expect(historyBeforeQuestion(messages, 'Find the phone').map((message) => message.content)).toEqual([
      'What services are listed?',
      'B'.repeat(2000),
    ])
    expect(recentTranscript(messages)[1]?.content.length).toBeLessThan(800)
    expect(lastUserQuestion(dropTrailingFailedAssistant(messages))).toBe('Find the phone')

    const dirty = user('hello') as ChatMessage & { apiKey?: string }
    dirty.apiKey = 'sk-or-v1-shouldnotpersist'
    const persisted = toPersistedMessages([dirty])
    expect(JSON.stringify(persisted)).not.toContain('shouldnotpersist')
    expect('apiKey' in persisted[0]!).toBe(false)
  })
})
