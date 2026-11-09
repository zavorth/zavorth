import { createRequire } from 'node:module'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const nodeRequire = createRequire(import.meta.url)

describe('Nanostores Batch Tree-Shaking Guard', () => {
  it('ensures batch() export lacks side-effect annotations that cause rollup/vite tree-shaking erasure', () => {
    const realFs = nodeRequire('node:fs') as typeof import('node:fs')
    const nanostoresEntry = nodeRequire.resolve('nanostores')
    const atomSource = realFs.readFileSync(path.join(path.dirname(nanostoresEntry), 'atom/index.js'), 'utf8')

    const batchExportMatch = atomSource.match(/(\/\*(?:[^*]|\*(?!\/))*\*\/\s*)?export const batch\b/)

    expect(batchExportMatch, 'nanostores atom/index.js must export const batch').toBeTruthy()
    const precedingCommentBlock = batchExportMatch?.[1] ?? ''

    expect(precedingCommentBlock).not.toContain('__NO_SIDE_EFFECTS')
    expect(precedingCommentBlock).not.toContain('__PURE__')
  })
})
