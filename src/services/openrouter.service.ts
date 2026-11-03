import type { CatalogCheck, PromptMessage } from '../types'
import { FREE_ROUTER_MODEL } from '../types'
import { evaluateCatalog, type CatalogModel, type FreeModelCatalog, assertCanUseModel } from './free-models'
import { AppRequestError, createAppError, isAbortError, mapProviderError } from '../utils/errors'

export const OPENROUTER_ORIGIN = 'https://openrouter.ai'
export const CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const KEY_URL = 'https://openrouter.ai/api/v1/key'
export const MODELS_URL = 'https://openrouter.ai/api/v1/models'
export const REQUEST_TIMEOUT_MS = 90_000

export interface ChatRequestBody {
  model: string
  messages: PromptMessage[]
  stream: boolean
  temperature: number
  max_tokens: number
}

export type SseParseResult =
  | { type: 'ignore' }
  | { type: 'done' }
  | { type: 'delta'; text: string }
  | { type: 'error'; status: number; providerMessage: string }

const RETRY_STATUSES = new Set([502, 503, 504])

export function buildChatRequest(input: {
  model: string
  messages: PromptMessage[]
  catalog: CatalogCheck
}): ChatRequestBody {
  assertCanUseModel(input.model, input.catalog)
  if (input.messages.length === 0 || input.messages.some((message) => !message.content.trim())) {
    throw new AppRequestError(createAppError('BAD_REQUEST'))
  }
  return {
    model: input.model.trim(),
    messages: input.messages.map((message) => ({ role: message.role, content: message.content })),
    stream: true,
    temperature: 0.2,
    max_tokens: 1000,
  }
}

export function buildHeaders(apiKey: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${apiKey}`)
  headers.set('Content-Type', 'application/json')
  headers.set('Accept', 'text/event-stream, application/json')
  headers.set('X-Title', 'WebMate AI')
  headers.set('HTTP-Referer', 'https://webmate.extension')
  return headers
}

function interpretChatPayload(payload: unknown, streaming: boolean): SseParseResult {
  if (!payload || typeof payload !== 'object') throw new AppRequestError(createAppError('BAD_RESPONSE'))
  const record = payload as {
    error?: { message?: unknown; code?: unknown }
    choices?: { delta?: { content?: unknown }; message?: { content?: unknown }; text?: unknown }[]
  }
  if (record.error) {
    const status = typeof record.error.code === 'number' ? record.error.code : 0
    const providerMessage = typeof record.error.message === 'string' ? record.error.message : ''
    return { type: 'error', status, providerMessage }
  }
  const choice = record.choices?.[0]
  const content = streaming ? choice?.delta?.content : (choice?.message?.content ?? choice?.text)
  if (typeof content !== 'string') return { type: 'delta', text: '' }
  return { type: 'delta', text: content }
}

export function parseSseDataLine(line: string): SseParseResult {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith(':')) return { type: 'ignore' }
  if (!trimmed.startsWith('data:')) return { type: 'ignore' }
  const data = trimmed.slice(5).trim()
  if (!data) return { type: 'ignore' }
  if (data === '[DONE]') return { type: 'done' }
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    throw new AppRequestError(createAppError('BAD_RESPONSE'))
  }
  return interpretChatPayload(json, true)
}

export function readCompletionContent(payload: unknown): string {
  const event = interpretChatPayload(payload, false)
  if (event.type === 'error') throw new AppRequestError(mapProviderError(event.status, event.providerMessage))
  if (event.type !== 'delta') throw new AppRequestError(createAppError('BAD_RESPONSE'))
  return event.text
}

export async function readChatStream(stream: ReadableStream<Uint8Array>, onDelta: (text: string) => void): Promise<string> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  const consume = (line: string) => {
    const event = parseSseDataLine(line)
    if (event.type === 'error') throw new AppRequestError(mapProviderError(event.status, event.providerMessage))
    if (event.type === 'delta' && event.text) {
      full += event.text
      onDelta(event.text)
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) consume(line)
    }
    buffer += decoder.decode()
    if (buffer.trim()) consume(buffer)
  } finally {
    reader.releaseLock()
  }
  return full
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function abortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError && !isAbortError(error)
}

async function providerMessageFromResponse(response: Response): Promise<string> {
  try {
    const text = await response.text()
    const parsed = JSON.parse(text) as { error?: { message?: unknown } }
    return typeof parsed.error?.message === 'string' ? parsed.error.message : ''
  } catch {
    return ''
  }
}

export function parseModelsResponse(payload: unknown): FreeModelCatalog {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { data?: unknown }).data)) {
    throw new AppRequestError(createAppError('BAD_RESPONSE', 'OpenRouter returned an unexpected model list.'))
  }
  return evaluateCatalog((payload as { data: CatalogModel[] }).data)
}

export async function requestChatCompletion(options: {
  apiKey: string
  model: string
  messages: PromptMessage[]
  catalog: CatalogCheck
  signal: AbortSignal
  onDelta: (text: string) => void
  fetchImpl?: typeof fetch
  retryDelayMs?: number
}): Promise<string> {
  const body = buildChatRequest({
    model: options.model || FREE_ROUTER_MODEL,
    messages: options.messages,
    catalog: options.catalog,
  })
  const fetchImpl = options.fetchImpl ?? fetch
  const retryDelayMs = options.retryDelayMs ?? 800
  let response: Response | null = null

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetchImpl(CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: buildHeaders(options.apiKey),
        body: JSON.stringify(body),
        signal: options.signal,
        cache: 'no-store',
      })
    } catch (error) {
      if (isAbortError(error) || options.signal.aborted) throw error
      if (attempt === 0 && isNetworkError(error)) {
        await delay(retryDelayMs, options.signal)
        continue
      }
      throw new AppRequestError(createAppError('NETWORK'))
    }

    if (response && RETRY_STATUSES.has(response.status) && attempt === 0) {
      await response.body?.cancel().catch(() => undefined)
      await delay(retryDelayMs, options.signal)
      continue
    }
    break
  }

  if (!response) throw new AppRequestError(createAppError('NETWORK'))
  if (!response.ok) {
    const providerMessage = await providerMessageFromResponse(response)
    throw new AppRequestError(mapProviderError(response.status, providerMessage))
  }

  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const payload: unknown = await response.json()
    const text = readCompletionContent(payload)
    if (text) options.onDelta(text)
    return text
  }
  if (!response.body) throw new AppRequestError(createAppError('BAD_RESPONSE'))
  return readChatStream(response.body, options.onDelta)
}

export async function testApiKey(apiKey: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<void> {
  const response = await fetchImpl(KEY_URL, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
    cache: 'no-store',
  })
  if (!response.ok) {
    const providerMessage = await providerMessageFromResponse(response)
    throw new AppRequestError(mapProviderError(response.status, providerMessage))
  }
}

export async function fetchFreeModelCatalog(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<FreeModelCatalog> {
  const headers = new Headers()
  if (apiKey.trim()) headers.set('Authorization', `Bearer ${apiKey.trim()}`)
  const response = await fetchImpl(MODELS_URL, { headers, signal, cache: 'no-store' })
  if (!response.ok) {
    const providerMessage = await providerMessageFromResponse(response)
    throw new AppRequestError(mapProviderError(response.status, providerMessage))
  }
  return parseModelsResponse(await response.json())
}
