import { describe, expect, it } from 'vitest'
import { mapPool } from './pool'

describe('mapPool Concurrency Dispatcher', () => {
  it('guarantees output items mirror input ordering regardless of completion timings', async () => {
    const inputDurations = [35, 5, 20]
    const resolved = await mapPool(inputDurations, 3, async ms => {
      await new Promise(resolve => setTimeout(resolve, ms))
      return ms * 2
    })

    expect(resolved).toEqual([70, 10, 40])
  })

  it('strictly caps simultaneous active execution below or at concurrency ceiling', async () => {
    let currentInFlight = 0
    let highestConcurrency = 0
    const sampleBatch = Array.from({ length: 12 }, (_, i) => i)

    await mapPool(sampleBatch, 3, async item => {
      currentInFlight += 1
      highestConcurrency = Math.max(highestConcurrency, currentInFlight)
      await new Promise(resolve => setTimeout(resolve, 8))
      currentInFlight -= 1
      return item
    })

    expect(highestConcurrency).toBeLessThanOrEqual(3)
  })

  it('gracefully handles empty input collections', async () => {
    const result = await mapPool([], 5, async (x: number) => x * 2)
    expect(result).toEqual([])
  })
})
