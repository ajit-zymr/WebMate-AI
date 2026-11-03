import { describe, expect, it } from 'vitest'
import { FREE_ROUTER_MODEL } from '../types'
import { AppRequestError, mapProviderError, toAppError } from '../utils/errors'
import {
  CHAT_COMPLETIONS_URL,
  buildChatRequest,
  parseSseDataLine,
  readChatStream,
  requestChatCompletion,
} from './openrouter.service'

const catalog = { verifiedIds: [] as string[], routerStatus: 'absent' as const }
const messages = [
  { role: 'system' as const, content: 'You are WebMate AI.' },
  { role: 'user' as const, content: 'What is this page about?' },
]

describe('API request construction', () => {
  it('builds a free-model chat request without paid tools', () => {
    const body = buildChatRequest({ model: FREE_ROUTER_MODEL, messages, catalog })
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'stream', 'temperature'])
    expect(body).toMatchObject({ model: 'openrouter/free', stream: true, temperature: 0.2, max_tokens: 1000 })
    expect(JSON.stringify(body)).not.toMatch(/plugin|tools|web_search|:online/i)
    expect(JSON.stringify(body)).not.toContain('secret-key')
  })

  it('does not build a request for a paid model', () => {
    expect(() => buildChatRequest({ model: 'openai/gpt-4o', messages, catalog })).toThrow(AppRequestError)
  })
})

describe('provider errors', () => {
  it('maps status codes to actionable messages without echoing secrets', () => {
    const cases = [400, 401, 402, 403, 404, 429, 500, 503]
    for (const status of cases) {
      const error = mapProviderError(status, 'bad key sk-or-v1-supersecretvalue')
      expect(error.message).not.toContain('sk-or-')
      expect(error.message.length).toBeGreaterThan(10)
    }
    expect(mapProviderError(401).code).toBe('INVALID_KEY')
    expect(mapProviderError(402).code).toBe('PAYMENT_REQUIRED')
    expect(mapProviderError(429).message).toMatch(/rate limit/i)
    expect(mapProviderError(429).message).toMatch(/paid model/)
    expect(mapProviderError(404).code).toBe('NOT_FOUND')
    expect(mapProviderError(500).code).toBe('PROVIDER')
    expect(toAppError(new Error('failed sk-or-v1-supersecretvalue')).message).not.toContain('sk-or-')
  })
})

describe('streaming and retries', () => {
  it('reads streamed deltas and stops at done', async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" there"}}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const parts: string[] = []
    await expect(readChatStream(stream, (text) => parts.push(text))).resolves.toBe('Hello there')
    expect(parts).toEqual(['Hello', ' there'])
  })

  it('rejects a malformed stream', () => {
    expect(() => parseSseDataLine('data: {"choices":')).toThrow(AppRequestError)
  })

  it('sends the key only in the Authorization header and retries a gateway error once', async () => {
    const calls: RequestInit[] = []
    const fetchImpl: typeof fetch = async (_input, init) => {
      calls.push(init ?? {})
      if (calls.length === 1) return new Response('busy', { status: 503 })
      const encoder = new TextEncoder()
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Done"}}]}\n\n'))
          controller.enqueue(encoder.encode('data: [DONE]\n\n'))
          controller.close()
        },
      })
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }
    const text = await requestChatCompletion({
      apiKey: 'test-key',
      model: FREE_ROUTER_MODEL,
      messages,
      catalog,
      signal: new AbortController().signal,
      onDelta: () => undefined,
      fetchImpl,
      retryDelayMs: 0,
    })
    expect(text).toBe('Done')
    expect(calls).toHaveLength(2)
    const headers = new Headers(calls[0]?.headers)
    expect(headers.get('Authorization')).toBe('Bearer test-key')
    expect(String(calls[0]?.body)).not.toContain('test-key')
    expect(calls[0]?.body && JSON.parse(String(calls[0].body)).model).toBe('openrouter/free')
  })

  it('does not retry a rate limit or call fetch for a paid model', async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      return new Response(JSON.stringify({ error: { message: 'rate limit' } }), { status: 429 })
    }
    await expect(
      requestChatCompletion({
        apiKey: 'test-key',
        model: FREE_ROUTER_MODEL,
        messages,
        catalog,
        signal: new AbortController().signal,
        onDelta: () => undefined,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ appError: { code: 'RATE_LIMIT' } })
    expect(calls).toBe(1)

    calls = 0
    await expect(
      requestChatCompletion({
        apiKey: 'test-key',
        model: 'openai/gpt-4o-mini',
        messages,
        catalog,
        signal: new AbortController().signal,
        onDelta: () => undefined,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).rejects.toBeInstanceOf(AppRequestError)
    expect(calls).toBe(0)
    expect(CHAT_COMPLETIONS_URL).toBe('https://openrouter.ai/api/v1/chat/completions')
  })

  it('retries one network failure and does not hide an abort', async () => {
    let calls = 0
    const fetchImpl: typeof fetch = async () => {
      calls += 1
      if (calls === 1) throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Recovered' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    await expect(
      requestChatCompletion({
        apiKey: 'test-key',
        model: FREE_ROUTER_MODEL,
        messages,
        catalog,
        signal: new AbortController().signal,
        onDelta: () => undefined,
        fetchImpl,
        retryDelayMs: 0,
      }),
    ).resolves.toBe('Recovered')
    expect(calls).toBe(2)

    const abort = new Error('Aborted')
    abort.name = 'AbortError'
    const abortingFetch: typeof fetch = async () => {
      throw abort
    }
    await expect(
      requestChatCompletion({
        apiKey: 'test-key',
        model: FREE_ROUTER_MODEL,
        messages,
        catalog,
        signal: new AbortController().signal,
        onDelta: () => undefined,
        fetchImpl: abortingFetch,
        retryDelayMs: 0,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})
