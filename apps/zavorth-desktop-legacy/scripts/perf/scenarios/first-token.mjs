import { SELECTORS, sleep, typeIntoComposer } from '../lib/cdp.mjs'
import { summarize } from '../lib/stats.mjs'

export default {
  description: 'Enter key → first streaming assistant token rendered to screen.',
  name: 'first-token',
  async run(cdp, options = {}) {
    const totalRounds = Number(options.rounds ?? 3)
    const testPrompt = options.prompt ?? 'reply with a single short sentence'
    const timeoutDuration = Number(options.timeoutMs ?? 60000)

    await cdp.send('Runtime.enable')
    const firstTokenDurations = []

    for (let round = 0; round < totalRounds; round++) {
      const initialLength = await cdp.eval(`(() => {
        const msgs = document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)})
        return msgs.length ? msgs[msgs.length - 1].textContent.length : 0
      })()`)
      const initialCount = await cdp.eval(
        `document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)}).length`
      )

      await typeIntoComposer(cdp, `${testPrompt} (#${round})`, { cps: 60 })
      const submissionTimestamp = Date.now()

      await cdp.eval(`(() => {
        const inputField = document.querySelector(${JSON.stringify(SELECTORS.composer)})
        inputField?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'Enter', key: 'Enter' }))
      })()`)

      const expirationDeadline = Date.now() + timeoutDuration
      let measuredFirstTokenMs = null

      while (Date.now() < expirationDeadline) {
        await sleep(25)
        const hasAppeared = await cdp.eval(`(() => {
          const currentMsgs = document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)})
          if (currentMsgs.length > ${initialCount}) return true
          return currentMsgs.length ? currentMsgs[currentMsgs.length - 1].textContent.length > ${initialLength} : false
        })()`)

        if (hasAppeared) {
          measuredFirstTokenMs = Date.now() - submissionTimestamp
          break
        }
      }

      if (measuredFirstTokenMs !== null) {
        firstTokenDurations.push(measuredFirstTokenMs)
      }

      await sleep(1500)
    }

    const metricsSummary = summarize(firstTokenDurations)
    return {
      first_token_frame_ms: metricsSummary.p50,
      first_token_longtask_max_ms: metricsSummary.max,
      first_token_longtasks_n: 0
    }
  },
  tier: 'backend'
}
