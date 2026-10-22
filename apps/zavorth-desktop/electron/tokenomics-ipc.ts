import { ipcMain } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'

export interface ModelPricingRates {
  inputPerMillionUsd: number
  outputPerMillionUsd: number
  cacheReadPerMillionUsd: number
  contextWindowTokens: number
}

export interface TurnTokenomics {
  turnId: string
  sessionId: string
  model: string
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens?: number
    totalTokens: number
  }
  savings: {
    originalTokens?: number
    compactedTokens?: number
    savedTokens: number
    savingsPercentage: number
    compressionTechnique?: string
  }
  projections?: {
    contextLimitTokens?: number
    usedTokens?: number
    remainingTokens?: number
    usagePercentage?: number
    exhaustionRisk?: string
  }
  costUsd: number
  durationMs?: number
  timestamp: number
}

export class ModelPricingDirectory {
  private static readonly DIRECTORY: Record<string, ModelPricingRates> = {
    'claude-3-5-sonnet': { inputPerMillionUsd: 3.0, outputPerMillionUsd: 15.0, cacheReadPerMillionUsd: 0.3, contextWindowTokens: 200_000 },
    'claude-3-opus': { inputPerMillionUsd: 15.0, outputPerMillionUsd: 75.0, cacheReadPerMillionUsd: 1.5, contextWindowTokens: 200_000 },
    'claude-3-haiku': { inputPerMillionUsd: 0.25, outputPerMillionUsd: 1.25, cacheReadPerMillionUsd: 0.025, contextWindowTokens: 200_000 },
    'gpt-4o': { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10.0, cacheReadPerMillionUsd: 1.25, contextWindowTokens: 128_000 },
    'gpt-4o-mini': { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6, cacheReadPerMillionUsd: 0.075, contextWindowTokens: 128_000 },
    'gemini-1-5-pro': { inputPerMillionUsd: 1.25, outputPerMillionUsd: 5.0, cacheReadPerMillionUsd: 0.3125, contextWindowTokens: 1_000_000 },
    'gemini-1-5-flash': { inputPerMillionUsd: 0.075, outputPerMillionUsd: 0.3, cacheReadPerMillionUsd: 0.01875, contextWindowTokens: 1_000_000 },
    'deepseek-chat': { inputPerMillionUsd: 0.14, outputPerMillionUsd: 0.28, cacheReadPerMillionUsd: 0.014, contextWindowTokens: 64_000 },
    'deepseek-reasoner': { inputPerMillionUsd: 0.55, outputPerMillionUsd: 2.19, cacheReadPerMillionUsd: 0.14, contextWindowTokens: 64_000 },
    'default': { inputPerMillionUsd: 1.5, outputPerMillionUsd: 6.0, cacheReadPerMillionUsd: 0.2, contextWindowTokens: 128_000 }
  }

  public static resolveRates(model: string): ModelPricingRates {
    const key = (model || '').toLowerCase().trim()
    for (const [pattern, rates] of Object.entries(this.DIRECTORY)) {
      if (pattern !== 'default' && key.includes(pattern)) {
        return rates
      }
    }
    return this.DIRECTORY['default']!
  }
}

export interface TokenomicsIpcOptions {
  zavorthHome?: string
}

export interface SessionTokenomicsSummary {
  sessionId: string
  totalInputTokens: number
  totalOutputTokens: number
  totalCacheReadTokens: number
  totalTokens: number
  totalCostUsd: number
  totalSavedTokens: number
  turnsCount: number
}

function resolveTelemetryPath(storageDir: string): string {
  return path.join(storageDir, 'telemetry', 'tokenomics.json')
}

function isValidTurnTokenomics(item: unknown): item is TurnTokenomics {
  if (!item || typeof item !== 'object') return false
  const t = item as Record<string, unknown>
  return Boolean(
    typeof t.turnId === 'string' &&
    typeof t.sessionId === 'string' &&
    typeof t.model === 'string' &&
    t.usage && typeof t.usage === 'object' &&
    typeof (t.usage as Record<string, unknown>).totalTokens === 'number'
  )
}

function readPersistedTokenomics(storageDir: string): TurnTokenomics[] {
  const filePath = resolveTelemetryPath(storageDir)
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter(isValidTurnTokenomics)
      }
    }
  } catch {
    // Non-fatal read error
  }
  return []
}

function appendPersistedTurn(storageDir: string, turn: TurnTokenomics): void {
  const filePath = resolveTelemetryPath(storageDir)
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    const list = readPersistedTokenomics(storageDir)
    list.push(turn)
    // Keep last 1000 turns to avoid unbounded growth
    const trimmed = list.slice(-1000)
    fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), 'utf8')
  } catch {
    // Non-fatal write error
  }
}

export function registerTokenomicsIpc(options: TokenomicsIpcOptions = {}): void {
  const homeDir = options.zavorthHome ?? path.join(os.homedir(), '.zavorth')

  // 1. Record turn tokenomics
  ipcMain.handle(
    'zavorth:tokenomics:record-turn',
    async (_event, payload: { turn: TurnTokenomics }): Promise<{ ok: boolean; error?: string }> => {
      try {
        if (!payload?.turn || !isValidTurnTokenomics(payload.turn)) {
          return { ok: false, error: 'Turn payload is required and must be valid' }
        }

        appendPersistedTurn(homeDir, payload.turn)
        return { ok: true }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 2. Get session summary
  ipcMain.handle(
    'zavorth:tokenomics:get-session-summary',
    async (
      _event,
      payload: { sessionId: string }
    ): Promise<{ ok: boolean; summary?: SessionTokenomicsSummary; error?: string }> => {
      try {
        if (!payload?.sessionId) {
          return { ok: false, error: 'sessionId is required' }
        }

        const all = readPersistedTokenomics(homeDir)
        const sessionTurns = all.filter(t => t.sessionId === payload.sessionId)

        let totalInputTokens = 0
        let totalOutputTokens = 0
        let totalCacheReadTokens = 0
        let totalTokens = 0
        let totalCostUsd = 0
        let totalSavedTokens = 0

        for (const turn of sessionTurns) {
          totalInputTokens += turn.usage.inputTokens
          totalOutputTokens += turn.usage.outputTokens
          totalCacheReadTokens += turn.usage.cacheReadTokens
          totalTokens += turn.usage.totalTokens
          totalCostUsd += turn.costUsd
          totalSavedTokens += turn.savings.savedTokens
        }

        const summary: SessionTokenomicsSummary = {
          sessionId: payload.sessionId,
          totalInputTokens,
          totalOutputTokens,
          totalCacheReadTokens,
          totalTokens,
          totalCostUsd: Number(totalCostUsd.toFixed(6)),
          totalSavedTokens,
          turnsCount: sessionTurns.length
        }

        return { ok: true, summary }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 3. Get Model Pricing Rates
  ipcMain.handle(
    'zavorth:tokenomics:get-model-rates',
    async (
      _event,
      payload: { model: string }
    ): Promise<{ ok: boolean; rates?: ModelPricingRates; error?: string }> => {
      try {
        const rates = ModelPricingDirectory.resolveRates(payload?.model ?? 'default')
        return { ok: true, rates }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )
}
