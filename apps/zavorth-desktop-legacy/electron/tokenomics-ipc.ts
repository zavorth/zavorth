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

export interface ResolvedModelPricing {
  rates: ModelPricingRates
  isUnmetered: boolean
  source: 'user_override' | 'dynamic_catalog' | 'local_zero' | 'unmetered'
}

export interface ModelPricingRecord {
  providerId: string
  modelId: string
  rates: {
    inputPerMillionUsd: number
    outputPerMillionUsd: number
    cacheReadPerMillionUsd?: number
    cacheWritePerMillionUsd?: number
  }
  contextWindowTokens?: number
  notes?: string
  source: 'user_override' | 'catalog' | 'official_research'
  updatedAt: string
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

export interface TokenomicsIpcOptions {
  zavorthHome?: string
  pricingPath?: string
  catalogPath?: string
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

export function resolvePricingOverridesPath(storageDir: string, options?: TokenomicsIpcOptions): string {
  if (options?.pricingPath) {
    return options.pricingPath
  }
  const projectCandidates = [
    path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'model-pricing.json'),
    path.resolve(process.cwd(), '..', '..', 'data', 'operational-memory', 'selfconfig', 'model-pricing.json')
  ]
  for (const candidate of projectCandidates) {
    if (fs.existsSync(candidate) || fs.existsSync(path.dirname(candidate))) {
      return candidate
    }
  }
  return path.join(storageDir, 'selfconfig', 'model-pricing.json')
}

function resolveCatalogPath(options?: TokenomicsIpcOptions): string {
  if (options?.catalogPath) {
    return options.catalogPath
  }
  return path.join(os.homedir(), '.cache', 'zavorth', 'models.json')
}

function readUserOverrides(overridesPath: string): ModelPricingRecord[] {
  try {
    if (fs.existsSync(overridesPath)) {
      const raw = fs.readFileSync(overridesPath, 'utf8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.filter(item =>
          item &&
          typeof item === 'object' &&
          typeof item.modelId === 'string' &&
          item.rates &&
          typeof item.rates.inputPerMillionUsd === 'number' &&
          typeof item.rates.outputPerMillionUsd === 'number'
        )
      }
    }
  } catch {
    // Non-fatal
  }
  return []
}

function readDynamicCatalog(catalogPath: string): Record<string, { cost?: { input?: number; output?: number; cache_read?: number }; limit?: { context?: number } }> {
  const modelsMap: Record<string, { cost?: { input?: number; output?: number; cache_read?: number }; limit?: { context?: number } }> = {}
  try {
    if (fs.existsSync(catalogPath)) {
      const raw = fs.readFileSync(catalogPath, 'utf8')
      const parsed = JSON.parse(raw)
      const providers = (parsed.providers || parsed) as Record<string, { models?: Record<string, { cost?: { input?: number; output?: number; cache_read?: number }; limit?: { context?: number } }> }>
      if (providers && typeof providers === 'object') {
        for (const [providerId, providerData] of Object.entries(providers)) {
          if (!providerData?.models) continue
          for (const [modelId, modelData] of Object.entries(providerData.models)) {
            const keyLower = modelId.toLowerCase().trim()
            const qualifiedLower = `${providerId.toLowerCase().trim()}/${keyLower}`
            modelsMap[keyLower] = modelData
            modelsMap[qualifiedLower] = modelData
          }
        }
      }
    }
  } catch {
    // Non-fatal
  }
  return modelsMap
}

export class ModelPricingDirectory {
  private static cachedOverridesPath = ''
  private static cachedCatalogPath = ''
  private static overrides: ModelPricingRecord[] = []
  private static catalogModels: Record<string, { cost?: { input?: number; output?: number; cache_read?: number }; limit?: { context?: number } }> = {}
  private static initialized = false

  public static initialize(options?: TokenomicsIpcOptions, storageDir?: string): void {
    const dir = storageDir ?? path.join(os.homedir(), '.zavorth')
    this.cachedOverridesPath = resolvePricingOverridesPath(dir, options)
    this.cachedCatalogPath = resolveCatalogPath(options)
    this.reload()
    this.initialized = true
  }

  public static reload(): void {
    if (this.cachedOverridesPath) {
      this.overrides = readUserOverrides(this.cachedOverridesPath)
    }
    if (this.cachedCatalogPath) {
      this.catalogModels = readDynamicCatalog(this.cachedCatalogPath)
    }
  }

  public static resolvePricing(model: string): ResolvedModelPricing {
    if (!this.initialized) {
      this.initialize()
    }

    const key = (model || '').toLowerCase().trim()

    // 1. Local/free providers are 0 cost and metered
    if (
      !key ||
      key.includes('ollama') ||
      key.includes('lmstudio') ||
      key.startsWith('local/') ||
      key.includes('/local')
    ) {
      return {
        rates: {
          inputPerMillionUsd: 0,
          outputPerMillionUsd: 0,
          cacheReadPerMillionUsd: 0,
          contextWindowTokens: 32_000
        },
        isUnmetered: false,
        source: 'local_zero'
      }
    }

    // 2. User overrides (highest precedence)
    for (const rec of this.overrides) {
      const recId = rec.modelId.toLowerCase().trim()
      if (recId === key || key.endsWith('/' + recId) || recId.endsWith('/' + key)) {
        return {
          rates: {
            inputPerMillionUsd: rec.rates.inputPerMillionUsd,
            outputPerMillionUsd: rec.rates.outputPerMillionUsd,
            cacheReadPerMillionUsd: rec.rates.cacheReadPerMillionUsd ?? 0,
            contextWindowTokens: rec.contextWindowTokens ?? 128_000
          },
          isUnmetered: false,
          source: 'user_override'
        }
      }
    }

    // 3. Dynamic Catalog (232+ providers)
    if (this.catalogModels[key]) {
      const match = this.catalogModels[key]
      if (match.cost) {
        return {
          rates: {
            inputPerMillionUsd: match.cost.input ?? 0,
            outputPerMillionUsd: match.cost.output ?? 0,
            cacheReadPerMillionUsd: match.cost.cache_read ?? 0,
            contextWindowTokens: match.limit?.context ?? 128_000
          },
          isUnmetered: false,
          source: 'dynamic_catalog'
        }
      }
    }

    // Dynamic catalog suffix/prefix check
    for (const [catKey, match] of Object.entries(this.catalogModels)) {
      if (catKey === key || key.endsWith('/' + catKey) || catKey.endsWith('/' + key)) {
        if (match.cost) {
          return {
            rates: {
              inputPerMillionUsd: match.cost.input ?? 0,
              outputPerMillionUsd: match.cost.output ?? 0,
              cacheReadPerMillionUsd: match.cost.cache_read ?? 0,
              contextWindowTokens: match.limit?.context ?? 128_000
            },
            isUnmetered: false,
            source: 'dynamic_catalog'
          }
        }
      }
    }

    // 4. Unknown model: Honest Unmetered state without hallucinated pricing fallbacks
    return {
      rates: {
        inputPerMillionUsd: 0,
        outputPerMillionUsd: 0,
        cacheReadPerMillionUsd: 0,
        contextWindowTokens: 128_000
      },
      isUnmetered: true,
      source: 'unmetered'
    }
  }

  public static resolveRates(model: string): ModelPricingRates {
    return this.resolvePricing(model).rates
  }

  public static setOverride(record: ModelPricingRecord): void {
    const key = record.modelId.toLowerCase().trim()
    this.overrides = this.overrides.filter(r => r.modelId.toLowerCase().trim() !== key)
    this.overrides.push(record)

    if (this.cachedOverridesPath) {
      try {
        fs.mkdirSync(path.dirname(this.cachedOverridesPath), { recursive: true })
        fs.writeFileSync(this.cachedOverridesPath, JSON.stringify(this.overrides, null, 2), 'utf8')
      } catch {
        // Non-fatal write error
      }
    }
  }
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
    const trimmed = list.slice(-1000)
    fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), 'utf8')
  } catch {
    // Non-fatal write error
  }
}

export function registerTokenomicsIpc(options: TokenomicsIpcOptions = {}): void {
  const homeDir = options.zavorthHome ?? path.join(os.homedir(), '.zavorth')

  ModelPricingDirectory.initialize(options, homeDir)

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

  // 3. Get Model Pricing Rates (Dynamic & Non-hallucinated)
  ipcMain.handle(
    'zavorth:tokenomics:get-model-rates',
    async (
      _event,
      payload: { model: string }
    ): Promise<{ ok: boolean; rates?: ModelPricingRates; isUnmetered?: boolean; error?: string }> => {
      try {
        const resolved = ModelPricingDirectory.resolvePricing(payload?.model ?? '')
        return {
          ok: true,
          rates: resolved.rates,
          isUnmetered: resolved.isUnmetered
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 4. Set Model Pricing Rates (Persisted to operational-memory selfconfig)
  ipcMain.handle(
    'zavorth:tokenomics:set-model-rates',
    async (
      _event,
      payload: {
        model: string
        rates: {
          inputPerMillionUsd: number
          outputPerMillionUsd: number
          cacheReadPerMillionUsd?: number
          contextWindowTokens?: number
        }
      }
    ): Promise<{ ok: boolean; rates?: ModelPricingRates; error?: string }> => {
      try {
        const model = payload?.model?.trim()
        if (!model) {
          return { ok: false, error: 'model identifier is required' }
        }
        if (
          typeof payload?.rates?.inputPerMillionUsd !== 'number' ||
          typeof payload?.rates?.outputPerMillionUsd !== 'number' ||
          payload.rates.inputPerMillionUsd < 0 ||
          payload.rates.outputPerMillionUsd < 0
        ) {
          return { ok: false, error: 'Valid non-negative input and output rates are required' }
        }

        const rates: ModelPricingRates = {
          inputPerMillionUsd: payload.rates.inputPerMillionUsd,
          outputPerMillionUsd: payload.rates.outputPerMillionUsd,
          cacheReadPerMillionUsd: payload.rates.cacheReadPerMillionUsd ?? 0,
          contextWindowTokens: payload.rates.contextWindowTokens ?? 128_000
        }

        const record: ModelPricingRecord = {
          providerId: 'user',
          modelId: model,
          rates: {
            inputPerMillionUsd: rates.inputPerMillionUsd,
            outputPerMillionUsd: rates.outputPerMillionUsd,
            cacheReadPerMillionUsd: rates.cacheReadPerMillionUsd
          },
          contextWindowTokens: rates.contextWindowTokens,
          source: 'user_override',
          updatedAt: new Date().toISOString()
        }

        ModelPricingDirectory.setOverride(record)

        return { ok: true, rates }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )
}
