/**
 * Test suite: NanostoresBatchGuard
 * Sovereign Zavorth Desktop Verification Contract
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

describe('nanostores batch()', () => {
  it('is not annotated @__NO_SIDE_EFFECTS__ — bundlers would erase its calls', () => {
    const nanostoresEntry = require.resolve('nanostores')
    const atomSource = readFileSync(path.join(path.dirname(nanostoresEntry), 'atom/index.js'), 'utf8')

    const match = atomSource.match(/(\/\*(?:[^*]|\*(?!\/))*\*\/\s*)?export const batch\b/)

    expect(match, 'nanostores atom/index.js should export const batch').toBeTruthy()
    expect(match![1] ?? '').not.toContain('__NO_SIDE_EFFECTS')
    expect(match![1] ?? '').not.toContain('__PURE__')
  })
})
