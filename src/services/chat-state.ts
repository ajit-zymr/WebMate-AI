import type { AnswerSources, AppError, ChatMessage, TranscriptTurn } from '../types'
import { truncateText } from '../utils/text-utils'

export interface ChatState {
  messages: ChatMessage[]
  phase: 'idle' | 'loading'
  activeAssistantId: string | null
  pendingQuestion: string | null
}

export const initialChatState: ChatState = {
  messages: [],
  phase: 'idle',
  activeAssistantId: null,
  pendingQuestion: null,
}

export type ChatAction =
  | {
      type: 'send'
      id: string
      question: string
      createdAt: number
      pageHostname?: string
      pageUrl?: string
    }
  | { type: 'tag-last-user'; pageHostname: string; pageUrl: string }
  | { type: 'prepare-retry' }
  | { type: 'assistant-start'; id: string; createdAt: number }
  | { type: 'delta'; id: string; text: string }
  | { type: 'status-note'; id: string; note: string }
  | { type: 'complete'; id: string; sources?: AnswerSources; notices?: string[] }
  | { type: 'fail'; id: string; error: AppError }
  | { type: 'stop'; id: string; notices?: string[] }
  | { type: 'hydrate'; messages: ChatMessage[] }
  | { type: 'clear' }

function updateMessage(messages: ChatMessage[], id: string, patch: (message: ChatMessage) => ChatMessage): ChatMessage[] {
  return messages.map((message) => (message.id === id ? patch(message) : message))
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'send':
      return {
        ...state,
        phase: 'loading',
        pendingQuestion: action.question,
        activeAssistantId: null,
        messages: [
          ...state.messages,
          {
            id: action.id,
            role: 'user',
            content: action.question,
            createdAt: action.createdAt,
            pageHostname: action.pageHostname,
            pageUrl: action.pageUrl,
          },
        ],
      }
    case 'tag-last-user': {
      const index = [...state.messages].reverse().findIndex((message) => message.role === 'user')
      if (index === -1) return state
      const target = state.messages.length - 1 - index
      return {
        ...state,
        messages: state.messages.map((message, messageIndex) =>
          messageIndex === target ? { ...message, pageHostname: action.pageHostname, pageUrl: action.pageUrl } : message,
        ),
      }
    }
    case 'prepare-retry':
      return {
        ...state,
        phase: 'loading',
        activeAssistantId: null,
        messages: dropTrailingFailedAssistant(state.messages),
      }
    case 'assistant-start':
      return {
        ...state,
        phase: 'loading',
        activeAssistantId: action.id,
        messages: [
          ...state.messages,
          {
            id: action.id,
            role: 'assistant',
            content: '',
            createdAt: action.createdAt,
            status: 'streaming',
          },
        ],
      }
    case 'delta':
      return {
        ...state,
        messages: updateMessage(state.messages, action.id, (message) => ({
          ...message,
          content: message.content + action.text,
          statusNote: undefined,
        })),
      }
    case 'status-note':
      return {
        ...state,
        messages: updateMessage(state.messages, action.id, (message) => ({
          ...message,
          content: '',
          statusNote: action.note,
        })),
      }
    case 'complete':
      return {
        ...state,
        phase: 'idle',
        activeAssistantId: null,
        pendingQuestion: null,
        messages: updateMessage(state.messages, action.id, (message) => ({
          ...message,
          status: 'complete',
          sources: action.sources,
          notices: action.notices,
          errorCode: undefined,
          errorMessage: undefined,
          retryable: false,
          statusNote: undefined,
        })),
      }
    case 'fail': {
      const exists = state.messages.some((message) => message.id === action.id)
      const failed = (message: ChatMessage): ChatMessage => ({
        ...message,
        status: 'error',
        errorCode: action.error.code,
        errorMessage: action.error.message,
        retryable: action.error.retryable,
        statusNote: undefined,
      })
      return {
        ...state,
        phase: 'idle',
        activeAssistantId: null,
        messages: exists
          ? updateMessage(state.messages, action.id, failed)
          : [
              ...state.messages,
              failed({
                id: action.id,
                role: 'assistant',
                content: '',
                createdAt: Date.now(),
              }),
            ],
      }
    }
    case 'stop':
      return {
        ...state,
        phase: 'idle',
        activeAssistantId: null,
        messages: updateMessage(state.messages, action.id, (message) => ({
          ...message,
          status: 'stopped',
          notices: action.notices,
          retryable: true,
          statusNote: undefined,
        })),
      }
    case 'hydrate':
      if (state.phase === 'loading' || state.messages.length > 0) return state
      return { ...state, messages: action.messages }
    case 'clear':
      return initialChatState
    default:
      return state
  }
}

export function dropTrailingFailedAssistant(messages: ChatMessage[]): ChatMessage[] {
  const last = messages[messages.length - 1]
  if (last?.role === 'assistant' && (last.status === 'error' || last.status === 'stopped')) {
    return messages.slice(0, -1)
  }
  return messages
}

export function historyBeforeQuestion(messages: ChatMessage[], question: string): ChatMessage[] {
  const copy = [...messages]
  const last = copy[copy.length - 1]
  if (last?.role === 'user' && last.content.trim() === question.trim()) copy.pop()
  return copy
}

export function lastUserQuestion(messages: ChatMessage[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.role === 'user' && message.content.trim()) return message.content
  }
  return null
}

export function recentTranscript(messages: ChatMessage[], maxMessages = 4, maxChars = 600): TranscriptTurn[] {
  const turns: TranscriptTurn[] = []
  for (const message of messages) {
    if (message.role === 'user') {
      if (!message.content.trim()) continue
      turns.push({ role: 'user', content: message.content })
      continue
    }
    if ((message.status === 'complete' || message.status === 'stopped') && message.content.trim()) {
      turns.push({ role: 'assistant', content: message.content })
    }
  }
  return turns.slice(-maxMessages).map((turn) => ({
    role: turn.role,
    content: truncateText(turn.content, maxChars).text,
  }))
}

export function toPersistedMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-40).map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content.slice(0, 20_000),
    createdAt: message.createdAt,
    status: message.status === 'streaming' ? 'stopped' : message.status,
    errorCode: message.errorCode,
    errorMessage: message.errorMessage,
    retryable: message.retryable,
    sources: message.sources,
    notices: message.notices,
    pageHostname: message.pageHostname,
    pageUrl: message.pageUrl,
  }))
}
