import { SendHorizontal, Square } from 'lucide-react'
import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react'
import type { AppError } from '../../types'

export function ChatInput({
  value,
  busy,
  error,
  onChange,
  onSend,
  onStop,
  onOpenSettings,
}: {
  value: string
  busy: boolean
  error: AppError | null
  onChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  onOpenSettings: () => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const element = textareaRef.current
    if (!element) return
    element.style.height = '0px'
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`
  }, [value])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!busy) onSend()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (!busy) onSend()
    }
  }

  return (
    <form onSubmit={submit} className="shrink-0 border-t border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
      {error && (
        <div role="alert" className="mb-2 rounded-lg border border-red-200 bg-red-50 px-2 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100">
          <p>{error.message}</p>
          {(error.code === 'MISSING_KEY' || error.code === 'INVALID_KEY') && (
            <button type="button" className="btn btn-secondary mt-2 px-2 py-1 text-xs" onClick={onOpenSettings}>
              Open settings
            </button>
          )}
        </div>
      )}
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor="question">
          Question about this page
        </label>
        <textarea
          id="question"
          ref={textareaRef}
          rows={1}
          maxLength={2000}
          value={value}
          placeholder="Ask about this page"
          className="field max-h-36 min-h-10 resize-none"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {busy ? (
          <button type="button" className="btn btn-secondary h-10 w-10 shrink-0 px-0" aria-label="Stop generation" onClick={onStop}>
            <Square size={14} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="submit"
            className="btn btn-primary h-10 w-10 shrink-0 px-0"
            aria-label="Send"
            disabled={!value.trim()}
          >
            <SendHorizontal size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-4 text-zinc-500">
        Your question and visible text from this page are sent to OpenRouter. Only free models are used. Enter sends, Shift+Enter adds a line.
      </p>
    </form>
  )
}
