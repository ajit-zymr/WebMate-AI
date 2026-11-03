import type { AppError, ErrorCode } from '../types'

const ERRORS: Record<ErrorCode, AppError> = {
  MISSING_KEY: {
    code: 'MISSING_KEY',
    message: 'Add your OpenRouter API key in Settings. WebMate uses your own key and does not include one.',
    retryable: true,
  },
  INVALID_KEY: {
    code: 'INVALID_KEY',
    message: 'OpenRouter rejected the API key. Check it in Settings. The key stays on this device and is only sent to OpenRouter.',
    retryable: true,
  },
  RATE_LIMIT: {
    code: 'RATE_LIMIT',
    message:
      'The free-model rate limit was reached. Free requests are limited, and the quota can change. Wait a little, then try again. WebMate will not switch to a paid model.',
    retryable: true,
  },
  PAYMENT_REQUIRED: {
    code: 'PAYMENT_REQUIRED',
    message:
      'OpenRouter says this request needs credits. WebMate will not buy credits or switch to a paid model. Keep the model on openrouter/free and try again later. Free quotas can change.',
    retryable: true,
  },
  FORBIDDEN: {
    code: 'FORBIDDEN',
    message: 'OpenRouter refused this request. Check that your key is allowed to use free models.',
    retryable: false,
  },
  NOT_FOUND: {
    code: 'NOT_FOUND',
    message: 'That free model was not found. Choose openrouter/free in Settings and try again.',
    retryable: true,
  },
  BAD_REQUEST: {
    code: 'BAD_REQUEST',
    message: 'OpenRouter rejected the request. Try a shorter question, or lower the page text limit in Settings.',
    retryable: true,
  },
  NO_FREE_MODEL: {
    code: 'NO_FREE_MODEL',
    message:
      'No verified free model is available for this request. WebMate did not call a paid model. Refresh the free-model list in Settings or try again later.',
    retryable: true,
  },
  NETWORK: {
    code: 'NETWORK',
    message: 'WebMate could not reach OpenRouter. Check your connection. If this is the first request, allow access to openrouter.ai.',
    retryable: true,
  },
  TIMEOUT: {
    code: 'TIMEOUT',
    message: 'The free model took too long to respond. Free models can be slow or busy. Try again.',
    retryable: true,
  },
  BAD_RESPONSE: {
    code: 'BAD_RESPONSE',
    message: 'OpenRouter returned a response WebMate could not read. Try again.',
    retryable: true,
  },
  PROVIDER: {
    code: 'PROVIDER',
    message: 'OpenRouter or the free model had a temporary problem. Try again in a moment. WebMate did not switch to a paid model.',
    retryable: true,
  },
  RESTRICTED_PAGE: {
    code: 'RESTRICTED_PAGE',
    message: 'This browser page cannot be read. Open a normal website and ask again.',
    retryable: false,
  },
  NEEDS_PERMISSION: {
    code: 'NEEDS_PERMISSION',
    message:
      'WebMate does not have permission to read this tab. Allow site access, or click the WebMate icon while this tab is active. Page text is only read after you ask a question.',
    retryable: true,
  },
  EMPTY_PAGE: {
    code: 'EMPTY_PAGE',
    message:
      'WebMate could not read text on this page, so the question was not sent to OpenRouter. The page may be empty, drawn on a canvas, or loaded only after you sign in. WebMate will not try to log in or click anything.',
    retryable: true,
  },
  EMPTY_QUESTION: {
    code: 'EMPTY_QUESTION',
    message: 'Enter a question about this page.',
    retryable: false,
  },
  KEY_IN_QUESTION: {
    code: 'KEY_IN_QUESTION',
    message: 'That message looks like an API key. It was not sent. Remove the key and try again.',
    retryable: false,
  },
  UNSUPPORTED_PAGE: {
    code: 'UNSUPPORTED_PAGE',
    message: 'WebMate can only read normal http and https websites.',
    retryable: false,
  },
  ABORTED: {
    code: 'ABORTED',
    message: 'The request was stopped.',
    retryable: true,
  },
  UNKNOWN: {
    code: 'UNKNOWN',
    message: 'Something went wrong before the answer was ready. Try again. No paid model was used.',
    retryable: true,
  },
}

export function createAppError(code: ErrorCode, message?: string): AppError {
  const base = ERRORS[code]
  return {
    code: base.code,
    message: message ?? base.message,
    retryable: base.retryable,
  }
}

export class AppRequestError extends Error {
  readonly appError: AppError

  constructor(appError: AppError) {
    super(appError.message)
    this.name = 'AppRequestError'
    this.appError = appError
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppRequestError) return error.appError
  if (isAbortError(error)) return createAppError('ABORTED')
  if (error instanceof TypeError) return createAppError('NETWORK')
  return createAppError('UNKNOWN')
}

export function sanitizeErrorText(text: string): string {
  return text
    .replace(/sk-or-[A-Za-z0-9_-]+/gi, '[key]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [key]')
    .slice(0, 300)
}

export function mapProviderError(status: number, providerMessage = ''): AppError {
  const hint = sanitizeErrorText(providerMessage).toLowerCase()
  if (status === 401 || hint.includes('invalid api key') || hint.includes('unauthorized')) {
    return createAppError('INVALID_KEY')
  }
  if (
    status === 402 ||
    hint.includes('insufficient credits') ||
    hint.includes('payment required') ||
    hint.includes('requires more credits') ||
    hint.includes('insufficient quota')
  ) {
    return createAppError('PAYMENT_REQUIRED')
  }
  if (status === 429 || hint.includes('rate limit')) return createAppError('RATE_LIMIT')
  if (status === 400) return createAppError('BAD_REQUEST')
  if (status === 403) return createAppError('FORBIDDEN')
  if (status === 404 || hint.includes('model not found')) return createAppError('NOT_FOUND')
  if (status === 408) return createAppError('TIMEOUT')
  if (
    hint.includes('no allowed providers') ||
    hint.includes('no endpoints') ||
    hint.includes('model_not_available') ||
    hint.includes('no free model')
  ) {
    return createAppError('NO_FREE_MODEL')
  }
  if (status >= 500 && status <= 599) return createAppError('PROVIDER')
  return createAppError('BAD_RESPONSE')
}
