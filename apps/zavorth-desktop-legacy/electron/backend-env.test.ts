import assert from 'node:assert/strict'
import path from 'node:path'

import { test } from 'vitest'

import {
  appendUniquePathEntries,
  buildDesktopBackendPath,
  zavorthManagedNodePathEntries,
  normalizeZavorthHomeRoot,
  pathEnvKey,
  POSIX_SANE_PATH_ENTRIES
} from './backend-env'

test('desktop backend PATH adds Zavorth-managed bins and missing POSIX sane entries', () => {
  const result = buildDesktopBackendPath({
    zavorthHome: '/Users/test/.zavorth',
    venvRoot: '/Users/test/.zavorth/backend/venv',
    currentPath: '/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin',
    platform: 'darwin',
    pathModule: path.posix
  })

  const entries = result.split(':')
  // Both managed-Node layouts lead, POSIX-native shape first, then the venv.
  assert.deepEqual(entries.slice(0, 3), [
    '/Users/test/.zavorth/node/bin',
    '/Users/test/.zavorth/node',
    '/Users/test/.zavorth/backend/venv/bin'
  ])
  assert.ok(entries.includes('/opt/homebrew/bin'), 'Apple Silicon Homebrew bin is added')
  assert.ok(entries.includes('/opt/homebrew/sbin'), 'Apple Silicon Homebrew sbin is added')
  assert.ok(entries.includes('/usr/local/sbin'), 'missing standard sbin is added')

  for (const expected of POSIX_SANE_PATH_ENTRIES) {
    assert.ok(entries.includes(expected), `${expected} should be present`)
  }
})

test('managed Node dirs lead with the platform-native layout but always offer both', () => {
  const posix = zavorthManagedNodePathEntries('/Users/test/.zavorth', {
    platform: 'darwin',
    pathModule: path.posix
  })

  const windows = zavorthManagedNodePathEntries('C:\\Users\\test\\AppData\\Local\\zavorth', {
    platform: 'win32',
    pathModule: path.win32
  })

  // install.sh uses node/bin; install.ps1 unpacks node.exe into node\ itself.
  // Both shapes are always emitted so migrated installs keep resolving.
  assert.deepEqual(posix, ['/Users/test/.zavorth/node/bin', '/Users/test/.zavorth/node'])
  assert.deepEqual(windows, [
    'C:\\Users\\test\\AppData\\Local\\zavorth\\node',
    'C:\\Users\\test\\AppData\\Local\\zavorth\\node\\bin'
  ])
})

test('managed Node dirs are empty without a Zavorth home', () => {
  assert.deepEqual(zavorthManagedNodePathEntries(undefined, { platform: 'darwin', pathModule: path.posix }), [])
  assert.deepEqual(zavorthManagedNodePathEntries('', { platform: 'win32', pathModule: path.win32 }), [])
})

test('every managed Node dir outranks the inherited PATH on both platforms', () => {
  for (const [platform, pathModule, home, inherited, delimiter] of [
    ['darwin', path.posix, '/Users/test/.zavorth', '/usr/local/bin:/usr/bin', ':'],
    ['win32', path.win32, 'C:\\zavorth', 'C:\\Program Files\\nodejs;C:\\Windows\\System32', ';']
  ] as const) {
    const entries = buildDesktopBackendPath({
      zavorthHome: home,
      venvRoot: null,
      currentPath: inherited,
      platform,
      pathModule
    }).split(delimiter)

    const managed = zavorthManagedNodePathEntries(home, { platform, pathModule })
    const firstInherited = Math.min(...inherited.split(delimiter).map(entry => entries.indexOf(entry)))

    for (const dir of managed) {
      assert.ok(
        entries.indexOf(dir) >= 0 && entries.indexOf(dir) < firstInherited,
        `${dir} must precede the inherited PATH on ${platform}`
      )
    }
  }
})

test('desktop backend PATH preserves first occurrence and avoids duplicates', () => {
  const result = buildDesktopBackendPath({
    zavorthHome: '/Users/test/.zavorth',
    venvRoot: '/Users/test/.zavorth/backend/venv',
    currentPath: '/opt/homebrew/bin:/usr/bin:/opt/homebrew/bin:/bin',
    platform: 'darwin',
    pathModule: path.posix
  })

  const entries = result.split(':')
  assert.equal(entries.filter(entry => entry === '/opt/homebrew/bin').length, 1)
  assert.ok(
    entries.indexOf('/opt/homebrew/bin') < entries.indexOf('/opt/homebrew/sbin'),
    'existing Homebrew bin keeps its precedence over appended missing sane entries'
  )
})

test('normalizeZavorthHomeRoot maps profile homes back to the global Zavorth root', () => {
  assert.equal(
    normalizeZavorthHomeRoot('/Users/test/.zavorth/profiles/oracle', { pathModule: path.posix }),
    '/Users/test/.zavorth'
  )
  assert.equal(
    normalizeZavorthHomeRoot('C:\\Users\\test\\AppData\\Local\\zavorth\\profiles\\oracle', { pathModule: path.win32 }),
    'C:\\Users\\test\\AppData\\Local\\zavorth'
  )
  assert.equal(normalizeZavorthHomeRoot('/Users/test/.zavorth', { pathModule: path.posix }), '/Users/test/.zavorth')
})

test('appendUniquePathEntries drops empty entries and keeps first occurrence', () => {
  assert.equal(appendUniquePathEntries([':/a::/b', ['/a', '/c']], { delimiter: ':' }), '/a:/b:/c')
})
