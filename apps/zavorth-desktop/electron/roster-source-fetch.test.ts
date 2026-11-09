import { describe, it, expect } from 'vitest'
import {
  fetchRosterSourceData,
  RosterSourceDataAggregator
} from './roster-source-fetch'

describe('Roster Source Data Concurrency & Aggregation', () => {
  it('dispatches profiles and install-id queries in parallel preserving unified outcome', async () => {
    let completeProfiles!: (val: { items: string[] }) => void
    let completeInstall!: (val: string | undefined) => void

    const profilePromise = new Promise<{ items: string[] }>(resolve => {
      completeProfiles = resolve
    })
    const installPromise = new Promise<string | undefined>(resolve => {
      completeInstall = resolve
    })

    const sequenceTracker: string[] = []

    const operation = fetchRosterSourceData(
      () => {
        sequenceTracker.push('query_profiles')
        return profilePromise
      },
      () => {
        sequenceTracker.push('query_install_id')
        return installPromise
      }
    )

    expect(sequenceTracker).toEqual(['query_profiles', 'query_install_id'])

    completeInstall('inst_uuid_42')
    completeProfiles({ items: ['bot_alpha', 'bot_beta'] })

    const outcome = await operation
    expect(outcome).toEqual({
      body: { items: ['bot_alpha', 'bot_beta'] },
      installId: 'inst_uuid_42'
    })
  })

  it('reliably propagates upstream fetch failures while maintaining execution starts', async () => {
    const errorInstance = new Error('Remote directory unreachable')
    let installQueryInitiated = false

    const failedOperation = RosterSourceDataAggregator.aggregate(
      async () => {
        throw errorInstance
      },
      async () => {
        installQueryInitiated = true
        return undefined
      }
    )

    await expect(failedOperation).rejects.toThrow('Remote directory unreachable')
    expect(installQueryInitiated).toBe(true)
  })
})
