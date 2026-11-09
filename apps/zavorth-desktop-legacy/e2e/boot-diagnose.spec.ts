/**
 * TEMPORARY boot diagnostics spec - dumps everything the boot leaves behind
 * when readiness never comes: the page state, console errors, and the
 * sandbox's own log files. Deleted after the boot error is fixed.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'

import { expect, test } from './test'

import { setupMockBackend, waitForAppReady } from './fixtures'

let fixture: Awaited<ReturnType<typeof setupMockBackend>> | null = null

test('boot diagnostics', async () => {
  fixture = await setupMockBackend()
  let bootError: unknown = null
  try {
    await waitForAppReady(fixture, 180_000)
    console.log('=== BOOT REACHED READY ===')
  } catch (error) {
    bootError = error
    console.log('=== BOOT FAILED ===')
  }

  const { sandbox } = fixture
  const home = sandbox.zavorthHome

  console.log('=== SANDBOX TREE (top 3 levels) ===')
  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      console.log(`${'  '.repeat(depth)}${entry.isDirectory() ? '[d] ' : ''}${entry.name}`)
      if (entry.isDirectory()) walk(path.join(dir, entry.name), depth + 1)
    }
  }
  walk(home, 0)

  console.log('=== LOG FILES (tails) ===')
  const dump = (file: string): void => {
    try {
      const content = fs.readFileSync(file, 'utf8')
      console.log(`--- ${file.replace(home, '<home>')} (last 60 lines) ---`)
      console.log(content.split('\n').slice(-60).join('\n'))
    } catch {
      // not readable - skip
    }
  }
  const logsDir = path.join(home, 'logs')
  if (fs.existsSync(logsDir)) {
    for (const entry of fs.readdirSync(logsDir)) {
      dump(path.join(logsDir, entry))
    }
  }

  console.log('=== PAGE STATE ===')
  const page = fixture.page
  try {
    console.log('url:', page.url())
    console.log('title:', await page.title())
    const bodyText = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 400) : 'NO BODY'))
    console.log('body text:', bodyText)
  } catch (error) {
    console.log('page gone:', error instanceof Error ? error.message : String(error).slice(0, 120))
  }

  console.log('=== ORIGINAL BOOT ERROR ===')
  if (bootError instanceof Error) {
    console.log(bootError.message.slice(0, 400))
  }

  expect(bootError, 'boot reached readiness').toBe(null)
})
