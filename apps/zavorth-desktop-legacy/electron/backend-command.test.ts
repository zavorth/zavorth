import assert from 'node:assert/strict'
import { test } from 'vitest'

import {
  buildZavorthBackendArgs,
  dashboardFallbackArgs,
  serveBackendArgs,
  sourceDeclaresServe
} from './backend-command'

test('serveBackendArgs builds a headless Zavorth invocation', () => {
  assert.deepEqual(serveBackendArgs(), ['--host', '127.0.0.1', '--port', '0'])
})

test('serveBackendArgs pins a profile when provided', () => {
  assert.deepEqual(serveBackendArgs('worker'), ['--profile', 'worker', '--host', '127.0.0.1', '--port', '0'])
})

test('buildZavorthBackendArgs respects custom port and host', () => {
  assert.deepEqual(
    buildZavorthBackendArgs({ profile: 'prod', host: '0.0.0.0', port: 4000 }),
    ['--profile', 'prod', '--host', '0.0.0.0', '--port', '4000']
  )
})

test('dashboardFallbackArgs returns an immutable copy of arguments', () => {
  const args = ['--host', '127.0.0.1', '--port', '0']
  const out = dashboardFallbackArgs(args)
  assert.deepEqual(out, args)
  assert.notEqual(out, args, 'should return a copy, not the same reference')
})

test('sourceDeclaresServe always confirms Zavorth runtime capability', () => {
  assert.equal(sourceDeclaresServe('any-source'), true)
  assert.equal(sourceDeclaresServe(''), true)
})
