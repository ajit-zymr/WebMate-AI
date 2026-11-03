import { describe, expect, it } from 'vitest'
import { FREE_ROUTER_MODEL } from '../types'
import { AppRequestError } from '../utils/errors'
import { assertCanUseModel, evaluateCatalog, isVerifiedFreeCatalogModel } from './free-models'

const absent = { verifiedIds: [] as string[], routerStatus: 'absent' as const }

describe('free-model validation', () => {
  it('accepts the free router and zero-price :free models only', () => {
    const catalog = evaluateCatalog([
      { id: 'openrouter/free', name: 'Free Models Router', pricing: { prompt: '0', completion: '0', request: '0' } },
      {
        id: 'meta/llama-test:free',
        name: 'Llama Test',
        pricing: { prompt: '0', completion: '0', request: '0', image: '0' },
      },
      { id: 'openai/gpt-4o', name: 'GPT-4o', pricing: { prompt: '0.0000025', completion: '0.00001' } },
      { id: 'evil/model:free', name: 'Not actually free', pricing: { prompt: '0.0001', completion: '0' } },
      { id: 'openrouter/auto', name: 'Auto', pricing: { prompt: '0', completion: '0' } },
      { id: 'vendor/search:online', name: 'Online', pricing: { prompt: '0', completion: '0' } },
    ])
    expect(catalog.routerStatus).toBe('free')
    expect(catalog.models.map((model) => model.id)).toEqual(['meta/llama-test:free'])
    expect(isVerifiedFreeCatalogModel({ id: 'openai/gpt-4o', pricing: { prompt: '0', completion: '0' } })).toBe(false)
  })

  it('marks the free router paid when its listed price is not zero', () => {
    const catalog = evaluateCatalog([
      { id: FREE_ROUTER_MODEL, pricing: { prompt: '0.0001', completion: '0' } },
    ])
    expect(catalog.routerStatus).toBe('paid')
    expect(() => assertCanUseModel(FREE_ROUTER_MODEL, { verifiedIds: [], routerStatus: 'paid' })).toThrow(AppRequestError)
  })

  it('refuses paid ids, auto routing, and unverified :free ids', () => {
    expect(() => assertCanUseModel('openai/gpt-4o', absent)).toThrow(/not a verified free model/)
    expect(() => assertCanUseModel('openrouter/auto', absent)).toThrow(AppRequestError)
    expect(() =>
      assertCanUseModel('meta/llama-test:free', { verifiedIds: [], routerStatus: 'absent' }),
    ).toThrow(/verified free list/)
    expect(() =>
      assertCanUseModel('meta/llama-test:free', { verifiedIds: ['meta/llama-test:free'], routerStatus: 'absent' }),
    ).not.toThrow()
    expect(() => assertCanUseModel(FREE_ROUTER_MODEL, absent)).not.toThrow()
  })
})
