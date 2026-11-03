import { ExternalLink } from 'lucide-react'
import type { AnswerSources } from '../../types'
import { CopyButton } from './CopyButton'

export function SourceReferences({
  sources,
  onOpen,
}: {
  sources: AnswerSources
  onOpen: (url: string, allowed: string[]) => void
}) {
  const allowed = [sources.pageUrl, ...sources.links.map((link) => link.href)].filter(Boolean)
  const hasDetails =
    sources.sections.length > 0 || sources.links.length > 0 || sources.contacts.length > 0 || sources.addresses.length > 0
  if (!sources.pageUrl && !hasDetails) return null

  return (
    <div className="mt-3 space-y-2 border-t border-zinc-200 pt-2 dark:border-zinc-800">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">From this page</p>
      {sources.pageTitle && <p className="text-xs font-medium text-zinc-800 dark:text-zinc-100">{sources.pageTitle}</p>}
      {sources.pageUrl && (
        <button
          type="button"
          className="flex max-w-full items-center gap-1 text-left text-xs text-brand-800 underline-offset-2 hover:underline dark:text-brand-100"
          onClick={() => onOpen(sources.pageUrl, allowed)}
        >
          <span className="truncate">{sources.pageUrl}</span>
          <ExternalLink size={12} aria-hidden="true" />
        </button>
      )}
      {sources.sections.length > 0 && (
        <p className="text-xs text-zinc-500">Section: {sources.sections.join(', ')}</p>
      )}
      {sources.contacts.length > 0 && (
        <div className="space-y-1.5">
          {sources.contacts.map((contact) => (
            <div
              key={`${contact.type}-${contact.value}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-950"
              title={contact.context}
            >
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide text-zinc-500">{contact.type}</p>
                <p className="truncate text-sm">{contact.value}</p>
              </div>
              <CopyButton value={contact.value} label={`Copy ${contact.type}`} />
            </div>
          ))}
        </div>
      )}
      {sources.addresses.map((address) => (
        <div
          key={address}
          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">Address</p>
            <p className="text-sm">{address}</p>
          </div>
          <CopyButton value={address} label="Copy address" />
        </div>
      ))}
      {sources.links.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Related links</p>
          {sources.links.map((link) => (
            <button
              key={link.href}
              type="button"
              className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
              onClick={() => onOpen(link.href, allowed)}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{link.text}</span>
                <span className="block truncate text-zinc-500">{link.href}</span>
              </span>
              <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
