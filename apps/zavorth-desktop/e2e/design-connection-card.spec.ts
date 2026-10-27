/**
 * E2E — the design connection card, end to end.
 *
 * The mock answers the trigger with a REAL tool_call for the runtime's
 * design export upload tool. The sandbox has no connectors file, so the
 * tool answers "not connected" carrying the connection card block — and the
 * desktop chat must render the house card: the offer with Connect, the
 * credential field, the token going straight to the runtime, and the check
 * mark row when the backend confirms. The full loop, against the full chain.
 *
 * Budgets: the cold backend boot loads the whole compiled runtime before
 * the port announcement — measured at ~550s on this class of machine, and
 * slower under a loaded CI box. The desktop's own port-announce wait is
 * raised via env so it does not kill a healthy backend at its 90s default.
 * On any boot failure the hook dumps the page state, the renderer console
 * and the sandbox's desktop.log BEFORE cleanup deletes it — a 15-minute
 * boot must never fail silently.
 *
 * Prerequisite: `npm run build` must have been run so dist/ exists.
 */

import * as fs from 'node:fs'
import * as path from 'node:path'

import { expect, test } from './test'

import { type MockBackendFixture, setupMockBackend, waitForAppReady } from './fixtures'
import { DESIGN_EXPORT_TRIGGER } from './mock-server'

// The backend's cold boot announces its port in ~550s; the desktop's
// default 90s wait would kill it mid-boot.
process.env.ZAVORTH_DESKTOP_PORT_ANNOUNCE_TIMEOUT_MS = '900000'

let fixture: MockBackendFixture | null = null

/** Everything the boot leaves behind, dumped before the sandbox dies. */
async function dumpBootState(label: string): Promise<void> {
  if (!fixture) {
    console.log(`[dump:${label}] no fixture to inspect`)
    return
  }
  const { page, sandbox } = fixture
  const home = sandbox.zavorthHome

  console.log(`[dump:${label}] sandbox: ${home}`)
  const logFile = path.join(home, 'logs', 'desktop.log')
  try {
    const tail = fs.readFileSync(logFile, 'utf8').split('\n').slice(-40).join('\n')
    console.log(`[dump:${label}] desktop.log tail:\n${tail}`)
  } catch {
    console.log(`[dump:${label}] desktop.log unreadable`)
  }

  if (consoleErrors.length > 0) {
    console.log(`[dump:${label}] renderer errors:\n${consoleErrors.join('\n')}`)
  }

  try {
    const text = await page.evaluate(() => (document.body ? document.body.innerText.slice(0, 600) : 'NO BODY'))
    console.log(`[dump:${label}] body: ${JSON.stringify(text)}`)
  } catch (error) {
    console.log(`[dump:${label}] page gone: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const consoleErrors: string[] = []

test.describe('the design connection card', () => {
  test.beforeAll(async () => {
    // Hooks ignore describe.configure's timeout - the documented way to
    // extend a beforeAll is setTimeout from inside it. The cold boot needs
    // every second of this budget.
    test.setTimeout(1_200_000)
    fixture = await setupMockBackend()
    fixture.page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text().slice(0, 300))
      }
    })
    try {
      await waitForAppReady(fixture, 1_050_000)
    } catch (error) {
      await dumpBootState('boot-failed')
      throw error
    }
  })

  test.afterAll(async () => {
    await fixture?.cleanup()
    fixture = null
  })

  test('renders from the tool answer and connects straight to the runtime', async () => {
    const page = fixture!.page
    const composer = page.locator('[contenteditable="true"]').first()
    await composer.waitFor({ state: 'visible', timeout: 30_000 })

    await composer.click()
    await composer.type(DESIGN_EXPORT_TRIGGER, { delay: 20 })
    await page.keyboard.press('Enter')

    // The card's own marker — the same one every connector offer carries.
    const offer = page.locator('[data-connector-offer]')
    await offer.first().waitFor({ state: 'visible', timeout: 120_000 })

    // The offer names the service and offers Connect.
    const card = offer.first()
    await expect(card).toContainText('Google Slides')
    const connectButton = card.getByRole('button', { name: 'Connect' })
    await expect(connectButton).toBeVisible()

    // Connect reveals the credential field; the token goes to the runtime.
    await connectButton.click()
    const tokenField = card.locator('input')
    await expect(tokenField).toBeVisible()
    await tokenField.fill('e2e-design-token')

    await card.getByRole('button', { name: 'Connect' }).click()

    // The settled row: the check mark state, the house copy.
    await expect(offer.first()).toContainText('Connected', { timeout: 60_000 })
  })
})
