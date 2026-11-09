import { describe, expect, it, vi } from 'vitest'
import {
  applyConnectionConfigAtomically,
  AtomicConfigurationCoordinator
} from './connection-config-apply'

describe('AtomicConfigurationCoordinator & Transaction Safety', () => {
  it('applies configuration and registry mutations sequentially before activation hook', async () => {
    const journal: string[] = []

    await AtomicConfigurationCoordinator.coordinate({
      previousConfig: 'cfg_initial',
      previousRegistry: 'reg_initial',
      nextConfig: 'cfg_mutated',
      nextRegistry: 'reg_mutated',
      writeConfig: val => journal.push(`write_cfg:${val}`),
      writeRegistry: val => journal.push(`write_reg:${val}`),
      apply: async () => {
        journal.push('execute_apply')
      }
    })

    expect(journal).toEqual(['write_cfg:cfg_mutated', 'write_reg:reg_mutated', 'execute_apply'])
  })

  it('restores both initial state snapshots if downstream application fails', async () => {
    const mockWriteConfig = vi.fn()
    const mockWriteRegistry = vi.fn()

    const executionPromise = applyConnectionConfigAtomically({
      previousConfig: 'cfg_snapshot',
      previousRegistry: 'reg_snapshot',
      nextConfig: 'cfg_target',
      nextRegistry: 'reg_target',
      writeConfig: mockWriteConfig,
      writeRegistry: mockWriteRegistry,
      apply: async () => {
        throw new Error('Connection refused by downstream broker')
      }
    })

    await expect(executionPromise).rejects.toThrow('Connection refused by downstream broker')

    expect(mockWriteConfig.mock.calls).toEqual([['cfg_target'], ['cfg_snapshot']])
    expect(mockWriteRegistry.mock.calls).toEqual([['reg_target'], ['reg_snapshot']])
  })

  it('safely rolls back legacy store when secondary registry writer raises an IO exception', async () => {
    const rollbackJournal: string[] = []
    let callCounter = 0

    const failingCoordination = applyConnectionConfigAtomically({
      previousConfig: 'safe_cfg',
      previousRegistry: 'safe_reg',
      nextConfig: 'risky_cfg',
      nextRegistry: 'risky_reg',
      writeConfig: val => rollbackJournal.push(`cfg:${val}`),
      writeRegistry: val => {
        callCounter += 1
        if (callCounter === 1) {
          throw new Error('Storage volume read-only')
        }
        rollbackJournal.push(`reg:${val}`)
      },
      apply: vi.fn()
    })

    await expect(failingCoordination).rejects.toThrow('Storage volume read-only')
    expect(rollbackJournal).toEqual(['cfg:risky_cfg', 'cfg:safe_cfg', 'reg:safe_reg'])
  })

  it('executes preflight validation strictly prior to initiating disk write operations', async () => {
    const auditEvents: string[] = []

    await applyConnectionConfigAtomically({
      previousConfig: 'prev_c',
      previousRegistry: 'prev_r',
      nextConfig: 'next_c',
      nextRegistry: 'next_r',
      preflight: async () => {
        auditEvents.push('preflight_verified')
      },
      writeConfig: () => auditEvents.push('write_c'),
      writeRegistry: () => auditEvents.push('write_r'),
      apply: async () => {
        auditEvents.push('apply_done')
      }
    })

    expect(auditEvents).toEqual(['preflight_verified', 'write_c', 'write_r', 'apply_done'])
  })

  it('aborts without writing any store if preflight validation check rejects', async () => {
    const mockWriteConfig = vi.fn()
    const mockWriteRegistry = vi.fn()
    const mockApply = vi.fn()

    const abortedPromise = applyConnectionConfigAtomically({
      previousConfig: 'orig_c',
      previousRegistry: 'orig_r',
      nextConfig: 'dest_c',
      nextRegistry: 'dest_r',
      preflight: async () => {
        throw new Error('Preflight health check timed out')
      },
      writeConfig: mockWriteConfig,
      writeRegistry: mockWriteRegistry,
      apply: mockApply
    })

    await expect(abortedPromise).rejects.toThrow('Preflight health check timed out')
    expect(mockWriteConfig).not.toHaveBeenCalled()
    expect(mockWriteRegistry).not.toHaveBeenCalled()
    expect(mockApply).not.toHaveBeenCalled()
  })
})
