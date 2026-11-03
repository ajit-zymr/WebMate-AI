import type { ReactNode } from 'react'
import { resolveVerifiedUrl } from '../../utils/sources'

const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g

function linkify(text: string, allowed: readonly string[], onOpen: (url: string) => void): ReactNode[] {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g)
  return parts.map((part, index) => {
    const cleaned = part.replace(/[.,]$/, '')
    const resolved = part.startsWith('http') ? resolveVerifiedUrl(cleaned, allowed) : null
    if (!resolved) return part
    return (
      <button
        key={`${part}-${index}`}
        type="button"
        className="underline decoration-brand-700/50 underline-offset-2"
        onClick={() => onOpen(resolved)}
      >
        {part}
      </button>
    )
  })
}

function renderInline(text: string, allowed: readonly string[], onOpen: (url: string) => void): ReactNode[] {
  const pieces = text.split(TOKEN)
  return pieces.map((piece, index) => {
    if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) {
      return <strong key={index}>{piece.slice(2, -2)}</strong>
    }
    if (piece.startsWith('`') && piece.endsWith('`') && piece.length > 2) {
      return (
        <code key={index} className="rounded bg-zinc-200/80 px-1 py-0.5 font-mono text-[12px] dark:bg-zinc-800">
          {piece.slice(1, -1)}
        </code>
      )
    }
    const link = piece.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (link) {
      const label = link[1] ?? piece
      const resolved = resolveVerifiedUrl(link[2] ?? '', allowed)
      if (!resolved) return <span key={index}>{label}</span>
      return (
        <button
          key={index}
          type="button"
          className="underline decoration-brand-700/50 underline-offset-2"
          onClick={() => onOpen(resolved)}
        >
          {label}
        </button>
      )
    }
    return <span key={index}>{linkify(piece, allowed, onOpen)}</span>
  })
}

export function AssistantMarkdown({
  text,
  allowed,
  onOpen,
}: {
  text: string
  allowed: readonly string[]
  onOpen: (url: string) => void
}) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let list: string[] = []

  const flushList = () => {
    if (list.length === 0) return
    const items = list
    list = []
    blocks.push(
      <ul key={`list-${blocks.length}`} className="list-disc space-y-1 pl-4">
        {items.map((item, index) => (
          <li key={index}>{renderInline(item, allowed, onOpen)}</li>
        ))}
      </ul>,
    )
  }

  lines.forEach((line, index) => {
    const trimmed = line.trim()
    if (/^[-*]\s+/.test(trimmed)) {
      list.push(trimmed.replace(/^[-*]\s+/, ''))
      return
    }
    flushList()
    if (!trimmed) return
    blocks.push(
      <p key={`p-${index}`} className="break-words">
        {renderInline(trimmed, allowed, onOpen)}
      </p>,
    )
  })
  flushList()

  return <div className="space-y-2">{blocks}</div>
}
