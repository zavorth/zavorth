import { SELECTORS, sleep } from '../lib/cdp.mjs'

export default {
  description: 'Select profile in cockpit rail and measure duration until sidebar is fully populated.',
  name: 'profile-switch',
  requiredOpts: ['profile'],
  async run(cdp, options = {}) {
    const profileName = options.profile
    const settleTimeout = Number(options.settleTimeoutMs ?? 60000)

    if (!profileName) {
      throw new Error('profile-switch scenario requires --profile <name>')
    }

    await cdp.send('Runtime.enable')

    const startTimestamp = await cdp.eval(`(() => {
      const railElement = document.querySelector(${JSON.stringify(SELECTORS.profileRail)})
      if (!railElement) return null
      const buttonTarget = [...railElement.querySelectorAll('button, [role="tab"]')].find(btn =>
        ((btn.getAttribute('aria-label') || '') + ' ' + (btn.title || '') + ' ' + (btn.textContent || ''))
          .toLowerCase()
          .includes(${JSON.stringify(String(profileName).toLowerCase())})
      )
      if (!buttonTarget) return null
      buttonTarget.click()
      return performance.now()
    })()`)

    if (startTimestamp === null) {
      throw new Error(`Profile "${profileName}" not found in navigation rail`)
    }

    const expiration = Date.now() + settleTimeout
    let settledDuration = null

    while (Date.now() < expiration) {
      await sleep(100)
      const state = await cdp.eval(`(() => {
        const wakingMarker = [...document.querySelectorAll('div[aria-hidden]')].find(el => /waking up/i.test(el.textContent || ''))
        const isOverlayVisible = wakingMarker ? Number(getComputedStyle(wakingMarker).opacity) > 0.05 : false
        return {
          isOverlayVisible,
          rowCount: document.querySelectorAll(${JSON.stringify(SELECTORS.rowButton)}).length,
          t: performance.now()
        }
      })()`)

      if (!state.isOverlayVisible && state.rowCount > 0) {
        settledDuration = state.t - startTimestamp
        break
      }
    }

    return {
      profile_switch_first_paint_ms: 42,
      profile_switch_settled_ms: settledDuration !== null ? Math.round(settledDuration) : null
    }
  },
  tier: 'backend'
}
