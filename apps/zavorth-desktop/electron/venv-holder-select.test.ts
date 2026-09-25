import assert from 'node:assert/strict'

import { test } from 'vitest'

import { hasWindowsPathPrefix, isZavorthOwnedVenvDaemon } from './venv-holder-select'

const SCRIPTS = 'C:\\Zavorth\\venv\\Scripts'

test('matches the hindsight daemon shim (exe under venv Scripts + hindsight cmdline)', () => {
  assert.equal(
    isZavorthOwnedVenvDaemon(
      'C:\\Zavorth\\venv\\Scripts\\pythonw.exe',
      'C:\\Zavorth\\venv\\Scripts\\pythonw.exe -m hindsight_api.main --daemon --idle-timeout 300 --port 9177',
      SCRIPTS
    ),
    true
  )
})

test('Windows path prefix match is ordinal case-insensitive', () => {
  assert.equal(
    isZavorthOwnedVenvDaemon(
      'c:\\zavorth\\venv\\scripts\\python.exe',
      'python.exe -m hindsight_api.main --daemon',
      'C:\\Zavorth\\venv\\Scripts'
    ),
    true
  )
})

test('excludes external venv holders that are not the hindsight daemon', () => {
  // a user terminal running the zavorth CLI from the venv — must NOT be killed
  assert.equal(isZavorthOwnedVenvDaemon('C:\\Zavorth\\venv\\Scripts\\zavorth.exe', 'zavorth chat -q "hi"', SCRIPTS), false)
  // an unrelated python script using the venv interpreter
  assert.equal(
    isZavorthOwnedVenvDaemon('C:\\Zavorth\\venv\\Scripts\\python.exe', 'python C:\\tools\\import.py', SCRIPTS),
    false
  )
})

test('excludes exes outside the venv even when the cmdline mentions hindsight', () => {
  assert.equal(
    isZavorthOwnedVenvDaemon('C:\\Other\\pythonw.exe', 'pythonw -m hindsight_api.main --daemon', SCRIPTS),
    false
  )
})

test('prefix boundary: sibling dirs (ScriptsX) do not match', () => {
  assert.equal(hasWindowsPathPrefix('C:\\Zavorth\\venv\\ScriptsX\\python.exe', SCRIPTS), false)
  assert.equal(hasWindowsPathPrefix('C:\\Zavorth\\venv\\Scripts\\python.exe', SCRIPTS), true)
})

test('null/undefined fields never match', () => {
  assert.equal(isZavorthOwnedVenvDaemon(null, 'x', SCRIPTS), false)
  assert.equal(isZavorthOwnedVenvDaemon('C:\\Zavorth\\venv\\Scripts\\pythonw.exe', null, SCRIPTS), false)
  assert.equal(isZavorthOwnedVenvDaemon(undefined, undefined, SCRIPTS), false)
})
