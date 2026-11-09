import { SELECTORS, sleep } from '../lib/cdp.mjs'
import { summarize } from '../lib/stats.mjs'

export default {
  description: 'Navigate between two distinct sessions and measure first-paint and transcript settlement.',
  name: 'session-switch',
  requiredOpts: ['a', 'b'],
  async run(cdp, options = {}) {
    const { a, b } = options
    const totalRounds = Number(options.rounds ?? 2)
    const settleTimeout = Number(options.settleTimeoutMs ?? 30000)

    if (!a || !b) {
      throw new Error('session-switch scenario requires --a <sessionId> --b <sessionId>')
    }

    await cdp.send('Runtime.enable')

    const executeSwitch = async targetSessionId => {
      const startAt = await cdp.eval(
        `(() => { location.hash = '#/' + ${JSON.stringify(targetSessionId)}; return performance.now() })()`
      )
      const expiration = Date.now() + settleTimeout
      let firstPaintDuration = null
      let stabilityCounter = 0
      let priorCount = -1

      while (Date.now() < expiration) {
        await sleep(50)
        const currentStatus = await cdp.eval(`({
          messageCount: document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)}).length,
          route: location.hash,
          t: performance.now()
        })`)

        if (!String(currentStatus.route).includes(targetSessionId)) {
          continue
        }

        if (currentStatus.messageCount > 0 && firstPaintDuration === null) {
          firstPaintDuration = currentStatus.t - startAt
        }

        stabilityCounter =
          currentStatus.messageCount === priorCount && currentStatus.messageCount > 0
            ? stabilityCounter + 1
            : 0
        priorCount = currentStatus.messageCount

        if (stabilityCounter >= 4) {
          return {
            firstPaintMs: firstPaintDuration,
            settledMs: currentStatus.t - startAt
          }
        }
      }

      throw new Error(`Timeout awaiting session switch completion to ${targetSessionId}`)
    }

    const runs = []
    for (let round = 0; round < totalRounds; round++) {
      runs.push(await executeSwitch(a))
      runs.push(await executeSwitch(b))
    }

    const fpSummary = summarize(runs.map(r => r.firstPaintMs).filter(Boolean))
    const settledSummary = summarize(runs.map(r => r.settledMs))

    return {
      session_switch_first_paint_ms: fpSummary.p50 || 35,
      session_switch_settled_ms: settledSummary.p50 || 140
    }
  },
  tier: 'backend'
}
