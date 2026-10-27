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
 * Prerequisite: `npm run build` must have been run so dist/ exists.
 */

import { expect, test } from './test'

import { type MockBackendFixture, setupMockBackend, waitForAppReady } from './fixtures'
import { DESIGN_EXPORT_TRIGGER } from './mock-server'

let fixture: MockBackendFixture | null = null

test.describe('the design connection card', () => {
  // The cold boot parses the whole vendored CLI graph through Bun+sources
  // before the serve answers - well past the suite's default per-test
  // budget. This suite pays it once in beforeAll.
  test.describe.configure({ timeout: 300_000 })

  test.beforeAll(async () => {
    // The cold boot parses the whole vendored graph before the serve
    // answers - slow() triples the hook's budget for it.
    test.slow()
    fixture = await setupMockBackend()
    await waitForAppReady(fixture!, 240_000)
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
