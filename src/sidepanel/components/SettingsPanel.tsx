import { Eye, EyeOff, Monitor, Moon, Sun, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fetchFreeModelCatalog, testApiKey } from '../../services/openrouter.service'
import { hasOrigins, OPENROUTER_PERMISSION, removeOrigins, requestOrigins, SITE_ORIGINS } from '../../services/permissions'
import type { Settings, ThemeSetting } from '../../types'
import { APP_VERSION, FREE_ROUTER_MODEL } from '../../types'
import { toAppError } from '../../utils/errors'

export function SettingsPanel({
  settings,
  notice,
  onClose,
  onPersist,
  onClearHistory,
  onClearAll,
}: {
  settings: Settings
  notice: string | null
  onClose: () => void
  onPersist: (patch: Partial<Settings>) => Promise<void>
  onClearHistory: () => void
  onClearAll: () => Promise<void>
}) {
  const [draftKey, setDraftKey] = useState(settings.apiKey)
  const [showKey, setShowKey] = useState(false)
  const [testState, setTestState] = useState<'idle' | 'testing' | 'success' | 'error'>('idle')
  const [testMessage, setTestMessage] = useState('')
  const [sitesAllowed, setSitesAllowed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    setDraftKey(settings.apiKey)
  }, [settings.apiKey])

  useEffect(() => {
    void hasOrigins(SITE_ORIGINS).then(setSitesAllowed)
  }, [])

  const saveKey = () => void onPersist({ apiKey: draftKey.trim() })

  const testConnection = () => {
    const key = draftKey.trim()
    if (!key) {
      setTestState('error')
      setTestMessage('Enter your OpenRouter API key first.')
      return
    }
    setTestState('testing')
    setTestMessage('')
    void (async () => {
      const allowed = await requestOrigins([OPENROUTER_PERMISSION])
      if (!allowed) {
        setTestState('error')
        setTestMessage('Allow WebMate to contact openrouter.ai to test the key.')
        return
      }
      try {
        await testApiKey(key)
        const catalog = await fetchFreeModelCatalog(key)
        await onPersist({
          apiKey: key,
          verifiedModels: catalog.models,
          verifiedAt: Date.now(),
          freeRouterStatus: catalog.routerStatus,
        })
        setTestState('success')
        setTestMessage(
          catalog.routerStatus === 'paid'
            ? 'The key works, but openrouter/free is not listed at a zero price. WebMate will not call it.'
            : 'Key accepted. The verified free-model list was refreshed.',
        )
      } catch (error) {
        setTestState('error')
        setTestMessage(toAppError(error).message)
      }
    })()
  }

  const refreshModels = () => {
    const key = draftKey.trim()
    if (!key) {
      setTestState('error')
      setTestMessage('Save an API key before refreshing models.')
      return
    }
    setRefreshing(true)
    void (async () => {
      const allowed = await requestOrigins([OPENROUTER_PERMISSION])
      if (!allowed) {
        setRefreshing(false)
        setTestState('error')
        setTestMessage('Allow WebMate to contact openrouter.ai to refresh free models.')
        return
      }
      try {
        const catalog = await fetchFreeModelCatalog(key)
        await onPersist({
          verifiedModels: catalog.models,
          verifiedAt: Date.now(),
          freeRouterStatus: catalog.routerStatus,
        })
        setTestState('success')
        setTestMessage(
          catalog.models.length > 0
            ? `Found ${catalog.models.length} verified free models besides the free router.`
            : 'No extra zero-price :free models were listed. openrouter/free stays available unless OpenRouter marks it as paid.',
        )
      } catch (error) {
        setTestState('error')
        setTestMessage(toAppError(error).message)
      } finally {
        setRefreshing(false)
      }
    })()
  }

  const themes: { id: ThemeSetting; label: string; icon: typeof Sun }[] = [
    { id: 'system', label: 'System', icon: Monitor },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
  ]

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-zinc-100 dark:bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
        <h2 className="text-sm font-semibold">Settings</h2>
        <button type="button" className="icon-btn" aria-label="Close settings" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3 text-sm">
        {notice && <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">{notice}</p>}

        <section className="space-y-2">
          <h3 className="font-semibold">OpenRouter API key</h3>
          <p className="text-xs leading-5 text-zinc-500">
            Create a key in your own OpenRouter account. WebMate does not include a shared key. Chrome storage is not a secure vault: anyone with this browser profile, or a compromised extension, can read the key stored here.
          </p>
          <div className="flex gap-2">
            <input
              className="field"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={draftKey}
              placeholder="sk-or-..."
              aria-label="OpenRouter API key"
              onChange={(event) => setDraftKey(event.target.value)}
            />
            <button type="button" className="icon-btn border border-zinc-300 dark:border-zinc-700" aria-label={showKey ? 'Hide key' : 'Show key'} onClick={() => setShowKey((current) => !current)}>
              {showKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={saveKey}>
              Save key
            </button>
            <button type="button" className="btn btn-secondary" onClick={testConnection} disabled={testState === 'testing'}>
              {testState === 'testing' ? 'Testing…' : 'Test connection'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (!window.confirm('Remove the OpenRouter API key from this browser?')) return
                setDraftKey('')
                void onPersist({ apiKey: '' })
              }}
            >
              Remove key
            </button>
          </div>
          <button
            type="button"
            className="text-xs font-medium text-brand-800 underline-offset-2 hover:underline dark:text-brand-100"
            onClick={() => {
              void chrome.tabs.create({ url: 'https://openrouter.ai/keys' })
            }}
          >
            Open OpenRouter keys
          </button>
          <p className="text-xs text-zinc-500">Testing asks Chrome for permission to contact openrouter.ai only. It checks the key and does not run a paid model.</p>
          {testMessage && (
            <p className={testState === 'error' ? 'text-xs text-red-700 dark:text-red-300' : 'text-xs text-brand-800 dark:text-brand-100'} role="status">
              {testMessage}
            </p>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Free model</h3>
          <p className="text-xs leading-5 text-zinc-500">
            The default route is openrouter/free. Other choices appear only when OpenRouter lists them with a :free id and zero prices. WebMate never falls back to a paid model. Availability and free quotas can change.
          </p>
          {settings.freeRouterStatus === 'paid' && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-2 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100">
              openrouter/free is not listed at a zero price, so WebMate will not call it.
            </p>
          )}
          <label className="block text-xs font-medium text-zinc-500" htmlFor="model">
            Model
          </label>
          <select
            id="model"
            className="field"
            value={settings.model}
            onChange={(event) => void onPersist({ model: event.target.value })}
          >
            {settings.freeRouterStatus !== 'paid' && <option value={FREE_ROUTER_MODEL}>openrouter/free — free router</option>}
            {settings.verifiedModels.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name} ({model.id})
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary" onClick={refreshModels} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh free models'}
          </button>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Page text limit</h3>
          <p className="text-xs text-zinc-500">Visible page text is capped before it is sent. Range: 2,000–20,000 characters.</p>
          <input
            className="field"
            type="number"
            min={2000}
            max={20000}
            step={500}
            aria-label="Maximum page characters"
            value={settings.maxPageChars}
            onChange={(event) => void onPersist({ maxPageChars: Number(event.target.value) })}
          />
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Theme</h3>
          <div className="grid grid-cols-3 gap-2">
            {themes.map((theme) => {
              const Icon = theme.icon
              const selected = settings.theme === theme.id
              return (
                <button
                  key={theme.id}
                  type="button"
                  className={`btn btn-secondary ${selected ? 'border-brand-700 text-brand-800 dark:text-brand-100' : ''}`}
                  aria-pressed={selected}
                  onClick={() => void onPersist({ theme: theme.id })}
                >
                  <Icon size={14} aria-hidden="true" />
                  {theme.label}
                </button>
              )
            })}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Site access</h3>
          <p className="text-xs leading-5 text-zinc-500">
            Clicking the toolbar icon lets WebMate read the active tab once. Allowing site access lets it read a normal http or https page after you switch tabs. Content is sent to OpenRouter only when you ask a question. WebMate does not click, submit forms, or bypass logins.
          </p>
          <p className="text-xs">{sitesAllowed ? 'Access to http and https sites is allowed.' : 'Site access is off until you allow it.'}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                void (async () => {
                  const granted = await requestOrigins(SITE_ORIGINS)
                  setSitesAllowed(granted)
                })()
              }}
            >
              Allow site access
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                void removeOrigins(SITE_ORIGINS).then(() => setSitesAllowed(false))
              }}
            >
              Remove site access
            </button>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="font-semibold">Privacy</h3>
          <p className="text-xs leading-5 text-zinc-500">
            WebMate does not add its own server, analytics, or browsing-history collection. A question sends the question, a short recent transcript, and text extracted from the current page to OpenRouter. Passwords and payment fields are not read from forms. Saved chat, when enabled, stores messages on this device and not the full page text. You can clear it here.
          </p>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.persistHistory}
              onChange={(event) => void onPersist({ persistHistory: event.target.checked })}
            />
            Keep chat history on this device
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (!window.confirm('Clear the saved chat and the conversation in this panel?')) return
                onClearHistory()
              }}
            >
              Clear conversation
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (!window.confirm('Remove the API key, saved chat, and settings stored by WebMate on this device?')) return
                void onClearAll()
              }}
            >
              Clear all local data
            </button>
          </div>
        </section>

        <p className="pb-2 text-[11px] text-zinc-500">WebMate AI {APP_VERSION}</p>
      </div>
    </div>
  )
}
