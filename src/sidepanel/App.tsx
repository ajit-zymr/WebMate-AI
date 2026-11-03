import { useEffect, useState } from 'react'
import { useChat } from '../hooks/useChat'
import { useSettings } from '../hooks/useSettings'
import { requestOrigins, SITE_ORIGINS } from '../services/permissions'
import { resolveVerifiedUrl } from '../utils/sources'
import { ChatHeader } from './components/ChatHeader'
import { ChatInput } from './components/ChatInput'
import { ChatMessages } from './components/ChatMessages'
import { PageBanner } from './components/PageBanner'
import { SettingsPanel } from './components/SettingsPanel'

export function App() {
  const settingsApi = useSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const chat = useChat({
    settings: settingsApi.settings,
    loaded: settingsApi.loaded,
    persistSettings: settingsApi.persist,
    openSettings: () => setSettingsOpen(true),
  })

  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark =
        settingsApi.settings.theme === 'dark' || (settingsApi.settings.theme === 'system' && media.matches)
      root.classList.toggle('dark', dark)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settingsApi.settings.theme])

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-zinc-100 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="h-1 shrink-0 bg-brand-800" />
      <ChatHeader page={chat.page} onNewChat={() => chat.clearConversation(false)} onOpenSettings={() => setSettingsOpen(true)} />
      <PageBanner
        page={chat.page}
        onAllow={() => {
          void (async () => {
            const granted = await requestOrigins(SITE_ORIGINS)
            if (granted) await chat.refreshPage()
          })()
        }}
      />
      <ChatMessages
        messages={chat.messages}
        phase={chat.phase}
        page={chat.page}
        onAsk={chat.ask}
        onRetry={chat.retry}
        onAllowAndRetry={chat.allowAndRetry}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenUrl={(url, allowed) => {
          const resolved = resolveVerifiedUrl(url, allowed)
          if (!resolved) return
          void chrome.tabs.create({ url: resolved })
        }}
      />
      <ChatInput
        value={chat.draft}
        busy={chat.phase === 'loading'}
        error={chat.composerError}
        onChange={chat.updateDraft}
        onSend={chat.sendDraft}
        onStop={chat.stop}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {settingsOpen && (
        <SettingsPanel
          settings={settingsApi.settings}
          notice={settingsApi.notice}
          onClose={() => {
            settingsApi.clearNotice()
            setSettingsOpen(false)
          }}
          onPersist={settingsApi.persist}
          onClearHistory={() => chat.clearConversation(true)}
          onClearAll={async () => {
            chat.clearConversation(true)
            await settingsApi.resetAll()
            setSettingsOpen(false)
          }}
        />
      )}
    </div>
  )
}
