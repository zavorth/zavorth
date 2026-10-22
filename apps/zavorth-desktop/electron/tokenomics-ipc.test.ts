import { describe, expect, it, vi, beforeEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { type TurnTokenomics, registerTokenomicsIpc } from './tokenomics-ipc'

const mockHandlers = new Map<string, Function>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, listener: Function) => {
      mockHandlers.set(channel, listener)
    }
  }
}))

describe('tokenomics-ipc', () => {
  let tempDir: string

  beforeEach(() => {
    mockHandlers.clear()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tokenomics-test-'))
  })

  it('registers all tokenomics IPC channels', () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    expect(mockHandlers.has('zavorth:tokenomics:record-turn')).toBe(true)
    expect(mockHandlers.has('zavorth:tokenomics:get-session-summary')).toBe(true)
    expect(mockHandlers.has('zavorth:tokenomics:get-model-rates')).toBe(true)
  })

  it('records turn and calculates session summary correctly', async () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    const recordHandler = mockHandlers.get('zavorth:tokenomics:record-turn')!
    const summaryHandler = mockHandlers.get('zavorth:tokenomics:get-session-summary')!

    const sampleTurn: TurnTokenomics = {
      turnId: 'turn-ipc-1',
      sessionId: 'session-ipc-1',
      model: 'claude-3-7-sonnet',
      usage: {
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 500,
        cacheWriteTokens: 0,
        totalTokens: 1700
      },
      savings: {
        originalTokens: 2000,
        compactedTokens: 1000,
        savedTokens: 1000,
        savingsPercentage: 50,
        compressionTechnique: 'intra_turn'
      },
      projections: {
        contextLimitTokens: 200_000,
        usedTokens: 1700,
        remainingTokens: 198_300,
        usagePercentage: 0.9,
        exhaustionRisk: 'low'
      },
      costUsd: 0.006,
      durationMs: 1500,
      timestamp: Date.now()
    }

    const recRes = await recordHandler(null, { turn: sampleTurn })
    expect(recRes.ok).toBe(true)

    const sumRes = await summaryHandler(null, { sessionId: 'session-ipc-1' })
    expect(sumRes.ok).toBe(true)
    expect(sumRes.summary.totalTokens).toBe(1700)
    expect(sumRes.summary.totalCostUsd).toBe(0.006)
    expect(sumRes.summary.totalSavedTokens).toBe(1000)
    expect(sumRes.summary.turnsCount).toBe(1)
  })

  it('returns model pricing rates for given model', async () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    const ratesHandler = mockHandlers.get('zavorth:tokenomics:get-model-rates')!

    const res = await ratesHandler(null, { model: 'gpt-4o' })
    expect(res.ok).toBe(true)
    expect(res.rates.inputPerMillionUsd).toBe(2.5)
    expect(res.rates.contextWindowTokens).toBe(128_000)
  })
})
