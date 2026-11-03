import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  chromeStorage,
  clearAllData,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from '../services/storage.service'
import type { Settings } from '../types'

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const result = await loadSettings(chromeStorage())
      if (cancelled) return
      settingsRef.current = result.settings
      setSettings(result.settings)
      if (result.modelReset) {
        setNotice('The saved model was not a free-model id. WebMate reset it to openrouter/free.')
      }
      setLoaded(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const persist = useCallback(async (patch: Partial<Settings>) => {
    const next = sanitizeSettings({ ...settingsRef.current, ...patch })
    settingsRef.current = next
    setSettings(next)
    await saveSettings(chromeStorage(), next)
  }, [])

  const resetAll = useCallback(async () => {
    await clearAllData(chromeStorage())
    settingsRef.current = DEFAULT_SETTINGS
    setSettings(DEFAULT_SETTINGS)
    setNotice(null)
  }, [])

  return {
    settings,
    loaded,
    notice,
    clearNotice: () => setNotice(null),
    persist,
    resetAll,
  }
}
