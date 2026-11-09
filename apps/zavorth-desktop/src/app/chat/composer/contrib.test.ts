import { afterEach, describe, expect, it } from 'vitest'

import { registry } from '@/contrib/registry'

import { COMPOSER_AREAS, type ComposerMiddleware, runComposerMiddleware } from './contrib'

const activeDisposers: Array<() => void> = []

function registerMiddlewareHelper(id: string, handler: ComposerMiddleware['handler'], order?: number) {
  activeDisposers.push(
    registry.register({ id, area: COMPOSER_AREAS.middleware, order, data: { handler } satisfies ComposerMiddleware })
  )
}

afterEach(() => {
  activeDisposers.splice(0).forEach(dispose => dispose())
})

describe('Composer Middleware Pipeline Execution', () => {
  it('passes the draft through untouched when nothing is registered', async () => {
    const rawDraft = { text: 'hello' }
    expect(await runComposerMiddleware(rawDraft)).toBe(rawDraft)
  })

  it('chains rewrites in registry order', async () => {
    registerMiddlewareHelper('b', d => ({ ...d, text: `${d.text}b` }), 20)
    registerMiddlewareHelper('a', d => ({ ...d, text: `${d.text}a` }), 10)

    expect(await runComposerMiddleware({ text: 'x' })).toEqual({ text: 'xab' })
  })

  it('cancels the send when a handler returns null', async () => {
    registerMiddlewareHelper('gate', () => null)
    registerMiddlewareHelper('later', d => ({ ...d, text: 'never' }), 99)

    expect(await runComposerMiddleware({ text: 'x' })).toBeNull()
  })

  it('treats a throwing handler as pass-through', async () => {
    registerMiddlewareHelper('boom', () => {
      throw new Error('broken plugin')
    })
    registerMiddlewareHelper('after', d => ({ ...d, text: `${d.text}!` }), 99)

    expect(await runComposerMiddleware({ text: 'x' })).toEqual({ text: 'x!' })
  })

  it('supports async handlers', async () => {
    registerMiddlewareHelper('async', async d => ({ ...d, text: d.text.toUpperCase() }))

    expect(await runComposerMiddleware({ text: 'quiet' })).toEqual({ text: 'QUIET' })
  })
})
