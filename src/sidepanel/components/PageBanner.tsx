import { AlertCircle } from 'lucide-react'
import type { PageAccess } from '../../types'

export function PageBanner({ page, onAllow }: { page: PageAccess; onAllow: () => void }) {
  if (!page.message || page.state === 'ready') return null
  return (
    <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="flex gap-2">
        <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <p>{page.message}</p>
          {page.state === 'needs-access' && (
            <button type="button" className="btn btn-secondary px-2 py-1 text-xs" onClick={onAllow}>
              Allow site access
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
