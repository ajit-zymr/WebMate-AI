import { useEffect, useReducer, useRef, useState } from 'react'
import { historyBeforeQuestion, chatReducer, dropTrailingFailedAssistant, initialChatState, lastUserQuestion, recentTranscript } from '../services/chat-state'
import { fetchFreeModelCatalog, requestChatCompletion, REQUEST_TIMEOUT_MS } from '../services/openrouter.service'
import { describeTab, queryActiveTab, readActivePage } from '../services/page-context.service'
import { OPENROUTER_PERMISSION, SITE_ORIGINS, requestOrigins } from '../services/permissions'
import { chromeStorage, clearHistory, loadHistory, saveHistory } from '../services/storage.service'
import type { PageAccess, Settings } from '../types'
import { FREE_ROUTER_MODEL } from '../types'
import { AppRequestError, createAppError, isAbortError, toAppError } from '../utils/errors'
import { buildConversationMessages } from '../utils/prompts'
import { buildAnswerSources } from '../utils/sources'
import { questionLooksLikeKey } from '../utils/text-utils'

const EMPTY_PAGE: PageAccess = { state: 'unknown', url: '', title: '', hostname: '', message: '' }
const MODEL_REFRESH_MS = 60 * 60 * 1000

function abortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

export function useChat(options: {
  settings: Settings
  loaded: boolean
  persistSettings: (patch: Partial<Settings>) => Promise<void>
  openSettings: () => void
}) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState)
  const [page, setPage] = useState<PageAccess>(EMPTY_PAGE)
  const [draft, setDraft] = useState('')
  const [composerError, setComposerError] = useState<ReturnType<typeof createAppError> | null>(null)
  const settingsRef = useRef(options.settings)
  const persistRef = useRef(options.persistSettings)
  const openSettingsRef = useRef(options.openSettings)
  const messagesRef = useRef(state.messages)
  const requestRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)
  const generationTab = useRef<number | null>(null)
  const tabChangedRef = useRef(false)
  const hydratedRef = useRef(false)
  settingsRef.current = options.settings
  persistRef.current = options.persistSettings
  openSettingsRef.current = options.openSettings
  messagesRef.current = state.messages

  const refreshPage = async () => {
    try {
      const tab = await queryActiveTab()
      setPage(describeTab(tab))
    } catch {
      setPage({
        state: 'unknown',
        url: '',
        title: '',
        hostname: '',
        message: 'WebMate could not identify the active tab.',
      })
    }
  }

  useEffect(() => {
    void refreshPage()
    const onActivated = (info: chrome.tabs.OnActivatedInfo) => {
      void (async () => {
        const current = await chrome.windows.getCurrent()
        if (info.windowId !== current.id) return
        if (generationTab.current && info.tabId !== generationTab.current) tabChangedRef.current = true
        await refreshPage()
      })()
    }
    const onUpdated = (tabId: number, info: chrome.tabs.OnUpdatedInfo, tab: chrome.tabs.Tab) => {
      if (tabId !== tab.id || !tab.active || (!info.url && info.status !== 'complete' && !info.title)) return
      void (async () => {
        const current = await chrome.windows.getCurrent()
        if (tab.windowId !== current.id) return
        if (info.url && generationTab.current === tab.id) tabChangedRef.current = true
        await refreshPage()
      })()
    }
    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
    }
  }, [])

  useEffect(() => {
    if (!options.loaded) return
    if (!options.settings.persistHistory) {
      hydratedRef.current = true
      return
    }
    let cancelled = false
    void loadHistory(chromeStorage()).then((messages) => {
      if (cancelled) return
      dispatch({ type: 'hydrate', messages })
      hydratedRef.current = true
    })
    return () => {
      cancelled = true
    }
  }, [options.loaded, options.settings.persistHistory])

  useEffect(() => {
    if (!options.loaded || !hydratedRef.current || state.phase === 'loading') return
    if (options.settings.persistHistory) void saveHistory(chromeStorage(), state.messages)
    else void clearHistory(chromeStorage())
  }, [options.loaded, options.settings.persistHistory, state.messages, state.phase])

  const updateDraft = (value: string) => {
    setDraft(value)
    setComposerError(null)
  }

  async function runGeneration(question: string, reuseUserMessage: boolean) {
    const settings = settingsRef.current
    const model = settings.model
    const apiKey = settings.apiKey.trim()
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const requestId = ++requestRef.current
    tabChangedRef.current = false
    generationTab.current = null
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, REQUEST_TIMEOUT_MS)

    const history = recentTranscript(
      historyBeforeQuestion(
        reuseUserMessage ? dropTrailingFailedAssistant(messagesRef.current) : messagesRef.current,
        question,
      ),
    )
    const createdAt = Date.now()
    if (reuseUserMessage) dispatch({ type: 'prepare-retry' })
    else {
      dispatch({
        type: 'send',
        id: crypto.randomUUID(),
        question,
        createdAt,
        pageHostname: page.hostname,
        pageUrl: page.url,
      })
    }
    const assistantId = crypto.randomUUID()
    dispatch({ type: 'assistant-start', id: assistantId, createdAt: createdAt + 1 })

    const current = () => requestRef.current === requestId

    try {
      let catalog = {
        verifiedIds: settings.verifiedModels.map((modelOption) => modelOption.id),
        routerStatus: settings.freeRouterStatus,
      }
      if (model !== FREE_ROUTER_MODEL && Date.now() - settings.verifiedAt > MODEL_REFRESH_MS) {
        const fresh = await fetchFreeModelCatalog(apiKey, fetch, controller.signal)
        catalog = {
          verifiedIds: fresh.models.map((modelOption) => modelOption.id),
          routerStatus: fresh.routerStatus,
        }
        await persistRef.current({
          verifiedModels: fresh.models,
          verifiedAt: Date.now(),
          freeRouterStatus: fresh.routerStatus,
        })
      }
      if (!current()) return

      const snapshot = await readActivePage(settings.maxPageChars, (tabId) => {
        generationTab.current = tabId
      })
      if (!current()) return
      dispatch({ type: 'tag-last-user', pageHostname: snapshot.hostname, pageUrl: snapshot.url })

      const prompt = buildConversationMessages({ snapshot, question, history })
      let content = ''
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (!current()) return
        if (controller.signal.aborted) throw abortError()
        content = await requestChatCompletion({
          apiKey,
          model,
          messages: prompt,
          catalog,
          signal: controller.signal,
          onDelta: (text) => {
            if (current()) dispatch({ type: 'delta', id: assistantId, text })
          },
        })
        if (!current()) return
        if (controller.signal.aborted) throw abortError()
        if (content.trim()) break
        if (attempt === 0) {
          dispatch({
            type: 'status-note',
            id: assistantId,
            note: 'The first reply was empty. Trying once more.',
          })
        }
      }
      if (!current()) return
      if (controller.signal.aborted) throw abortError()
      if (!content.trim()) {
        throw new AppRequestError(createAppError('BAD_RESPONSE', 'The free model returned an empty answer. Try again.'))
      }
      const notices: string[] = []
      if (snapshot.truncated) {
        notices.push('The page text was shortened before it was sent so the free-model request stays within a safe size.')
      }
      if (snapshot.thin) notices.push('Very little text could be read from this page. The answer uses only that text.')
      if (tabChangedRef.current) {
        notices.push(
          `You left ${snapshot.hostname || 'that page'} while this answer was generating. This answer is about that page, not the tab you are on now.`,
        )
      }
      dispatch({
        type: 'complete',
        id: assistantId,
        sources: buildAnswerSources({ snapshot, answer: content, question }),
        notices,
      })
    } catch (error) {
      if (!current()) return
      if (controller.signal.aborted && !timedOut) {
        dispatch({
          type: 'stop',
          id: assistantId,
          notices: tabChangedRef.current ? ['Stopped. The active tab also changed while this was generating.'] : ['Stopped.'],
        })
        return
      }
      if (timedOut) {
        dispatch({ type: 'fail', id: assistantId, error: createAppError('TIMEOUT') })
        return
      }
      if (isAbortError(error)) {
        dispatch({ type: 'stop', id: assistantId, notices: ['Stopped.'] })
        return
      }
      dispatch({ type: 'fail', id: assistantId, error: toAppError(error) })
    } finally {
      clearTimeout(timer)
      if (abortRef.current === controller) abortRef.current = null
      generationTab.current = null
    }
  }

  function startSend(question: string, reuseUserMessage: boolean) {
    const trimmed = question.trim()
    if (!trimmed) {
      setComposerError(createAppError('EMPTY_QUESTION'))
      return
    }
    if (trimmed.length > 2000) {
      setComposerError(createAppError('BAD_REQUEST', 'That question is too long. Keep it under 2,000 characters.'))
      return
    }
    if (questionLooksLikeKey(trimmed)) {
      setComposerError(createAppError('KEY_IN_QUESTION'))
      return
    }
    if (!settingsRef.current.apiKey.trim()) {
      setDraft(trimmed)
      setComposerError(createAppError('MISSING_KEY'))
      openSettingsRef.current()
      return
    }
    if (busyRef.current) return
    busyRef.current = true
    setComposerError(null)
    if (!reuseUserMessage) setDraft('')
    const restore = trimmed
    void (async () => {
      try {
        const permitted = await requestOrigins([OPENROUTER_PERMISSION])
        if (!permitted) {
          if (!reuseUserMessage) setDraft(restore)
          setComposerError(
            createAppError('NEEDS_PERMISSION', 'Allow WebMate to contact openrouter.ai, then try again. The question was not sent.'),
          )
          return
        }
        await runGeneration(trimmed, reuseUserMessage)
      } finally {
        busyRef.current = false
      }
    })()
  }

  const sendDraft = () => startSend(draft, false)
  const ask = (question: string) => startSend(question, false)
  const retry = () => {
    const question = lastUserQuestion(messagesRef.current)
    if (question) startSend(question, true)
  }
  const allowAndRetry = () => {
    const question = lastUserQuestion(messagesRef.current)
    if (!question || busyRef.current) return
    busyRef.current = true
    void (async () => {
      try {
        const granted = await requestOrigins([OPENROUTER_PERMISSION, ...SITE_ORIGINS])
        if (!granted) return
        await refreshPage()
        await runGeneration(question, true)
      } finally {
        busyRef.current = false
      }
    })()
  }
  const stop = () => {
    abortRef.current?.abort()
  }
  const clearConversation = (silent = false) => {
    if (!silent && state.messages.length > 0 && !window.confirm('Start a new chat? This clears the current conversation.')) return
    abortRef.current?.abort()
    requestRef.current += 1
    busyRef.current = false
    dispatch({ type: 'clear' })
    setDraft('')
    setComposerError(null)
    void clearHistory(chromeStorage())
  }

  return {
    messages: state.messages,
    phase: state.phase,
    page,
    draft,
    composerError,
    updateDraft,
    sendDraft,
    ask,
    retry,
    allowAndRetry,
    stop,
    clearConversation,
    refreshPage,
  }
}
