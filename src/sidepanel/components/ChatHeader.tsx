import { Settings, SquarePen } from 'lucide-react'
import type { PageAccess } from '../../types'
import { APP_NAME } from '../../types'

function extensionUrl(path: string): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) return chrome.runtime.getURL(path)
  return path
}

function pageLabel(page: PageAccess): string {
  if (page.hostname) return page.hostname
  if (page.state === 'restricted') return 'This browser page'
  if (page.state === 'needs-access') return 'Site access needed'
  if (page.state === 'unsupported') return 'Unsupported page'
  return 'Current tab'
}

export function ChatHeader({
  page,
  onNewChat,
  onOpenSettings,
}: {
  page: PageAccess
  onNewChat: () => void
  onOpenSettings: () => void
}) {
  const label = pageLabel(page)
  return (
    <header className="shrink-0 border-b border-zinc-200/80 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center gap-2">
        <img src={extensionUrl('icons/icon32.png')} alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-semibold tracking-tight">{APP_NAME}</h1>
          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400" title={page.title || label}>
            {label}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="New chat" onClick={onNewChat}>
          <SquarePen size={16} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" aria-label="Settings" onClick={onOpenSettings}>
          <Settings size={16} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}
