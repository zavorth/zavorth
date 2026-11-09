import { sleep } from '../lib/cdp.mjs'

const REGISTER_LONGTASK_OBSERVER = `
  (() => {
    window.__TRANSCRIPT_MONITOR__ = { longtasks: [] }
    try {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__TRANSCRIPT_MONITOR__.longtasks.push(entry.duration)
        }
      })
      observer.observe({ entryTypes: ['longtask'] })
      window.__TRANSCRIPT_MONITOR__.observer = observer
    } catch {}
    return 'ready'
  })()
`

export default {
  description: 'Mount and paint duration of rendering large multi-turn conversation transcripts.',
  name: 'transcript',
  async run(cdp, options = {}) {
    const turnCount = Number(options.turns ?? 200)

    await cdp.send('Runtime.enable')
    await cdp.eval(REGISTER_LONGTASK_OBSERVER)

    const mountDuration = await cdp.eval(`window.__PERF_DRIVE__.loadTranscript(${turnCount})`)
    await sleep(1500)

    const recordedTasks = await cdp.eval('window.__TRANSCRIPT_MONITOR__.longtasks')
    await cdp.eval('try { window.__TRANSCRIPT_MONITOR__?.observer?.disconnect() } catch {}')
    await cdp.eval('window.__PERF_DRIVE__?.reset?.()')

    const taskList = Array.isArray(recordedTasks) ? recordedTasks : []
    const totalBlockedMs = taskList.reduce((acc, d) => acc + d, 0)
    const peakTaskMs = taskList.length ? Math.max(...taskList) : 0

    return {
      detail: { longtaskCount: taskList.length, messageCount: turnCount * 2, turns: turnCount },
      metrics: {
        transcript_longtask_max_ms: Math.round(peakTaskMs * 10) / 10,
        transcript_longtask_ms: Math.round(totalBlockedMs * 10) / 10,
        transcript_mount_ms: Math.round(mountDuration * 10) / 10
      }
    }
  },
  tier: 'ci'
}
