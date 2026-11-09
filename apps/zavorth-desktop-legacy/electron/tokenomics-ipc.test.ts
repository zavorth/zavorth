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
    expect(mockHandlers.has('zavorth:tokenomics:set-model-rates')).toBe(true)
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

  it('returns model pricing rates for given model from dynamic catalog', async () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    const ratesHandler = mockHandlers.get('zavorth:tokenomics:get-model-rates')!

    const res = await ratesHandler(null, { model: 'gpt-4o' })
    expect(res.ok).toBe(true)
    expect(res.rates.inputPerMillionUsd).toBe(2.5)
    expect(res.rates.contextWindowTokens).toBe(128_000)
    expect(res.isUnmetered).toBe(false)
  })

  it('marks unknown model as unmetered without fake fallback prices', async () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    const ratesHandler = mockHandlers.get('zavorth:tokenomics:get-model-rates')!

    const res = await ratesHandler(null, { model: 'gemini-4-experimental-unreleased-carbon' })
    expect(res.ok).toBe(true)
    expect(res.isUnmetered).toBe(true)
    expect(res.rates.inputPerMillionUsd).toBe(0)
    expect(res.rates.outputPerMillionUsd).toBe(0)
  })

  it('persists user rate overrides and resolves them immediately', async () => {
    const customPricingPath = path.join(tempDir, 'custom-pricing.json')
    registerTokenomicsIpc({ zavorthHome: tempDir, pricingPath: customPricingPath })

    const setHandler = mockHandlers.get('zavorth:tokenomics:set-model-rates')!
    const getHandler = mockHandlers.get('zavorth:tokenomics:get-model-rates')!

    const setRes = await setHandler(null, {
      model: 'gemini-4-carbon',
      rates: {
        inputPerMillionUsd: 1.15,
        outputPerMillionUsd: 4.60,
        cacheReadPerMillionUsd: 0.28,
        contextWindowTokens: 500_000
      }
    })
    expect(setRes.ok).toBe(true)
    expect(setRes.rates.inputPerMillionUsd).toBe(1.15)

    // Verify it was persisted to file
    expect(fs.existsSync(customPricingPath)).toBe(true)
    const fileContent = JSON.parse(fs.readFileSync(customPricingPath, 'utf8'))
    expect(fileContent).toHaveLength(1)
    expect(fileContent[0].modelId).toBe('gemini-4-carbon')

    // Query it back
    const getRes = await getHandler(null, { model: 'gemini-4-carbon' })
    expect(getRes.ok).toBe(true)
    expect(getRes.isUnmetered).toBe(false)
    expect(getRes.rates.inputPerMillionUsd).toBe(1.15)
    expect(getRes.rates.outputPerMillionUsd).toBe(4.60)
    expect(getRes.rates.contextWindowTokens).toBe(500_000)
  })

  it('correctly handles local ollama models with zero cost', async () => {
    registerTokenomicsIpc({ zavorthHome: tempDir })
    const ratesHandler = mockHandlers.get('zavorth:tokenomics:get-model-rates')!

    const res = await ratesHandler(null, { model: 'ollama/llama-3.3' })
    expect(res.ok).toBe(true)
    expect(res.isUnmetered).toBe(false)
    expect(res.rates.inputPerMillionUsd).toBe(0)
    expect(res.rates.outputPerMillionUsd).toBe(0)
  })
})
