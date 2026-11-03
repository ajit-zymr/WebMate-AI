import { OPENROUTER_ORIGIN } from './openrouter.service'

export const OPENROUTER_PERMISSION = `${OPENROUTER_ORIGIN}/*`
export const SITE_ORIGINS = ['http://*/*', 'https://*/*'] as const

export function requestOrigins(origins: readonly string[]): Promise<boolean> {
  try {
    return chrome.permissions.request({ origins: [...origins] })
  } catch {
    return Promise.resolve(false)
  }
}

export async function hasOrigins(origins: readonly string[]): Promise<boolean> {
  try {
    return await chrome.permissions.contains({ origins: [...origins] })
  } catch {
    return false
  }
}

export async function removeOrigins(origins: readonly string[]): Promise<void> {
  await chrome.permissions.remove({ origins: [...origins] })
}
