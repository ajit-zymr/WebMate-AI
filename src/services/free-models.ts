import type { CatalogCheck, FreeModelOption, FreeRouterStatus } from '../types'
import { FREE_ROUTER_MODEL } from '../types'
import { AppRequestError, createAppError } from '../utils/errors'

export interface CatalogModel {
  id?: unknown
  name?: unknown
  pricing?: Record<string, unknown> | null
}

export interface FreeModelCatalog {
  models: FreeModelOption[]
  routerStatus: FreeRouterStatus
}

const KNOWN_PRICE_KEYS = new Set([
  'prompt',
  'completion',
  'request',
  'image',
  'web_search',
  'internal_reasoning',
  'input_cache_read',
  'input_cache_write',
])

export function isSelectableFreeId(id: string): boolean {
  const normalized = id.trim()
  if (!normalized || /\s/.test(normalized)) return false
  if (normalized === 'openrouter/auto') return false
  if (/:online\b|\/online\b|web[_-]search/i.test(normalized)) return false
  if (normalized === FREE_ROUTER_MODEL) return true
  return normalized.endsWith(':free')
}

function numericPrice(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function pricesAreFree(pricing: Record<string, unknown>): boolean {
  if (pricing.prompt == null || pricing.completion == null) return false
  for (const [key, value] of Object.entries(pricing)) {
    if (value == null || value === '') continue
    const numeric = numericPrice(value)
    if (numeric == null) {
      if (KNOWN_PRICE_KEYS.has(key)) return false
      continue
    }
    if (numeric !== 0) return false
  }
  return true
}

export function isVerifiedFreeCatalogModel(model: CatalogModel): boolean {
  if (typeof model.id !== 'string') return false
  const id = model.id.trim()
  if (!isSelectableFreeId(id) || id === FREE_ROUTER_MODEL) return false
  if (!model.pricing || typeof model.pricing !== 'object') return false
  return pricesAreFree(model.pricing)
}

function routerPriceStatus(pricing: CatalogModel['pricing']): FreeRouterStatus {
  if (!pricing || typeof pricing !== 'object') return 'absent'
  if (pricing.prompt == null && pricing.completion == null) return 'absent'
  return pricesAreFree(pricing) ? 'free' : 'paid'
}

function modelName(model: CatalogModel, fallback: string): string {
  return typeof model.name === 'string' && model.name.trim() ? model.name.trim() : fallback
}

export function evaluateCatalog(models: readonly CatalogModel[]): FreeModelCatalog {
  let routerStatus: FreeRouterStatus = 'absent'
  const verified: FreeModelOption[] = []
  for (const model of models) {
    if (typeof model.id !== 'string') continue
    const id = model.id.trim()
    if (id === FREE_ROUTER_MODEL) {
      routerStatus = routerPriceStatus(model.pricing)
      continue
    }
    if (!isVerifiedFreeCatalogModel(model)) continue
    verified.push({ id, name: modelName(model, id) })
  }
  verified.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
  return { models: verified.slice(0, 40), routerStatus }
}

export function getModelUseError(modelId: string, catalog: CatalogCheck): ReturnType<typeof createAppError> | null {
  const id = modelId.trim()
  if (!isSelectableFreeId(id)) {
    return createAppError('NO_FREE_MODEL', 'That model is not a verified free model. WebMate did not send the request.')
  }
  if (id === FREE_ROUTER_MODEL) {
    if (catalog.routerStatus === 'paid') {
      return createAppError(
        'NO_FREE_MODEL',
        'OpenRouter no longer lists openrouter/free at a zero price. WebMate did not call it.',
      )
    }
    return null
  }
  if (!catalog.verifiedIds.includes(id)) {
    return createAppError(
      'NO_FREE_MODEL',
      'That model is not in the verified free list. Refresh free models in Settings, or use openrouter/free. WebMate did not switch to a paid model.',
    )
  }
  return null
}

export function assertCanUseModel(modelId: string, catalog: CatalogCheck): void {
  const error = getModelUseError(modelId, catalog)
  if (error) throw new AppRequestError(error)
}
