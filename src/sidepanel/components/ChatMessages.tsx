import { Loader2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ChatMessage, PageAccess } from '../../types'
import { AssistantMarkdown } from './AssistantMarkdown'
import { CopyButton } from './CopyButton'
import { SourceReferences } from './SourceReferences'
import { SuggestedQuestions } from './SuggestedQuestions'

export function ChatMessages({
  messages,
  phase,
  page,
  onAsk,
  onRetry,
  onAllowAndRetry,
  onOpenSettings,
  onOpenUrl,
}: {
  messages: ChatMessage[]
  phase: 'idle' | 'loading'
  page: PageAccess
  onAsk: (question: string) => void
  onRetry: () => void
  onAllowAndRetry: () => void
  onOpenSettings: () => void
  onOpenUrl: (url: string, allowed: string[]) => void
}) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, phase])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3" role="log" aria-live="polite" aria-relevant="additions">
      {messages.length === 0 ? (
        <div className="mx-auto flex max-w-md flex-col gap-4 pt-6">
          <div>
            <p className="text-base font-semibold tracking-tight">Hi! I'm WebMate AI. Ask me anything about the website you're visiting.</p>
            <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
              Answers come from text on the open page, not from a web search.
              {page.hostname ? ` Currently looking at ${page.hostname}.` : ''}
            </p>
          </div>
          <SuggestedQuestions onAsk={onAsk} />
        </div>
      ) : (
        <div className="space-y-3">
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              page={page}
              onRetry={onRetry}
              onAllowAndRetry={onAllowAndRetry}
              onOpenSettings={onOpenSettings}
              onOpenUrl={onOpenUrl}
            />
          ))}
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  )
}

function MessageBubble({
  message,
  page,
  onRetry,
  onAllowAndRetry,
  onOpenSettings,
  onOpenUrl,
}: {
  message: ChatMessage
  page: PageAccess
  onRetry: () => void
  onAllowAndRetry: () => void
  onOpenSettings: () => void
  onOpenUrl: (url: string, allowed: string[]) => void
}) {
  if (message.role === 'user') {
    const showHost = message.pageHostname && message.pageHostname !== page.hostname
    return (
      <div className="flex justify-end">
        <div className="max-w-[90%] rounded-2xl rounded-br-md bg-brand-800 px-3 py-2 text-sm text-white">
          {showHost && <p className="mb-1 text-[10px] text-teal-100">About {message.pageHostname}</p>}
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        </div>
      </div>
    )
  }

  const allowed = message.sources
    ? [message.sources.pageUrl, ...message.sources.links.map((link) => link.href)].filter(Boolean)
    : []
  const showSettings = message.errorCode === 'MISSING_KEY' || message.errorCode === 'INVALID_KEY'
  const showAllow = message.errorCode === 'NEEDS_PERMISSION'

  return (
    <div className="flex justify-start">
      <div className="max-w-[95%] rounded-2xl rounded-bl-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        {message.status === 'streaming' && !message.content ? (
          <p className="flex items-center gap-2 text-zinc-500">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            {message.statusNote || 'Working…'}
          </p>
        ) : (
          <AssistantMarkdown text={message.content} allowed={allowed} onOpen={(url) => onOpenUrl(url, allowed)} />
        )}
        {message.status === 'stopped' && !message.content && <p className="text-zinc-500">Stopped before an answer was ready.</p>}
        {message.notices?.map((notice) => (
          <p key={notice} className="mt-2 text-xs text-zinc-500">
            {notice}
          </p>
        ))}
        {message.status === 'error' && message.errorMessage && (
          <div
            role="alert"
            className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100"
          >
            <p>{message.errorMessage}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {showAllow && (
                <button type="button" className="btn btn-secondary px-2 py-1 text-xs" onClick={onAllowAndRetry}>
                  Allow site access and retry
                </button>
              )}
              {showSettings && (
                <button type="button" className="btn btn-secondary px-2 py-1 text-xs" onClick={onOpenSettings}>
                  Open settings
                </button>
              )}
              {message.retryable && !showAllow && (
                <button type="button" className="btn btn-secondary px-2 py-1 text-xs" onClick={onRetry}>
                  Try again
                </button>
              )}
            </div>
          </div>
        )}
        {message.status === 'stopped' && message.retryable && (
          <button type="button" className="btn btn-secondary mt-2 px-2 py-1 text-xs" onClick={onRetry}>
            Try again
          </button>
        )}
        {message.sources && <SourceReferences sources={message.sources} onOpen={onOpenUrl} />}
        {message.content && message.status !== 'streaming' && (
          <div className="mt-1 flex justify-end">
            <CopyButton value={message.content} label="Copy answer" />
          </div>
        )}
      </div>
    </div>
  )
}
