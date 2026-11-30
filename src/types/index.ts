export const APP_NAME = 'WebMate AI'
export const APP_VERSION = '1.0.0'
export const FREE_ROUTER_MODEL = 'openrouter/free'
export const DEFAULT_MAX_PAGE_CHARS = 12_000
export const MIN_PAGE_CHARS = 2_000
export const MAX_PAGE_CHARS = 20_000

export type ThemeSetting = 'system' | 'light' | 'dark'
export type FreeRouterStatus = 'absent' | 'free' | 'paid'

export type ErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'RATE_LIMIT'
  | 'PAYMENT_REQUIRED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'NO_FREE_MODEL'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'BAD_RESPONSE'
  | 'PROVIDER'
  | 'RESTRICTED_PAGE'
  | 'NEEDS_PERMISSION'
  | 'EMPTY_PAGE'
  | 'EMPTY_QUESTION'
  | 'KEY_IN_QUESTION'
  | 'UNSUPPORTED_PAGE'
  | 'ABORTED'
  | 'UNKNOWN'

export interface AppError {
  code: ErrorCode
  message: string
  retryable: boolean
}

export interface PageLink {
  text: string
  href: string
}

export interface PageContact {
  type: 'email' | 'phone'
  value: string
  context: string
}

export interface RawPageExtract {
  url: string
  title: string
  headings: string[]
  blocks: string[]
  links: PageLink[]
  addresses: string[]
  limited: boolean
}

export interface PageSnapshot {
  url: string
  title: string
  hostname: string
  headings: string[]
  text: string
  links: PageLink[]
  contacts: PageContact[]
  addresses: string[]
  truncated: boolean
  thin: boolean
  charCount: number
}

export type PageState = 'ready' | 'restricted' | 'needs-access' | 'unsupported' | 'unknown'

export interface PageAccess {
  state: PageState
  url: string
  title: string
  hostname: string
  message: string
}

export interface AnswerSources {
  pageTitle: string
  pageUrl: string
  hostname: string
  sections: string[]
  links: PageLink[]
  contacts: PageContact[]
  addresses: string[]
}

export type MessageStatus = 'streaming' | 'complete' | 'error' | 'stopped'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
  status?: MessageStatus
  errorCode?: ErrorCode
  errorMessage?: string
  retryable?: boolean
  sources?: AnswerSources
  notices?: string[]
  statusNote?: string
  pageHostname?: string
  pageUrl?: string
}

export interface PromptMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface FreeModelOption {
  id: string
  name: string
}

export interface Settings {
  apiKey: string
  model: string
  theme: ThemeSetting
  maxPageChars: number
  persistHistory: boolean
  verifiedModels: FreeModelOption[]
  verifiedAt: number
  freeRouterStatus: FreeRouterStatus
}

export interface CatalogCheck {
  verifiedIds: readonly string[]
  routerStatus: FreeRouterStatus
}

export interface TranscriptTurn {
  role: 'user' | 'assistant'
  content: string
}
