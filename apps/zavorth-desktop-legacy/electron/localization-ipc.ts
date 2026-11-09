import { ipcMain } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { pathToFileURL } from 'node:url'

export interface LocalizationIpcOptions {
  storageDir?: string
}

export interface TranslateIpcRequest {
  locale: string
  entries: Record<string, string>
}

export interface TranslateIpcResponse {
  ok: boolean
  data?: {
    locale: string
    translations: Record<string, string>
  }
  error?: string
}

function resolveDiskTranslationPath(storageDir: string, locale: string): string {
  return path.join(storageDir, 'locales', `${locale}.json`)
}

function readPersistedTranslations(storageDir: string, locale: string): Record<string, string> {
  const filePath = resolveDiskTranslationPath(storageDir, locale)
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(content)
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Record<string, string>
      }
    }
  } catch {
    // Non-fatal: missing or corrupt file resolves empty
  }
  return {}
}

function writePersistedTranslations(storageDir: string, locale: string, translations: Record<string, string>): void {
  const filePath = resolveDiskTranslationPath(storageDir, locale)
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    const existing = readPersistedTranslations(storageDir, locale)
    const merged = { ...existing, ...translations }
    fs.writeFileSync(filePath, JSON.stringify(merged, null, 2), 'utf8')
  } catch {
    // Non-fatal write failure
  }
}

async function loadBuiltinCatalog(locale: string): Promise<Record<string, unknown> | null> {
  const norm = String(locale || '').trim().toLowerCase()
  if (!norm) return null

  const candidates = [
    path.resolve(__dirname, `../../../src/services/localization/catalogs/${norm}.ts`),
    path.resolve(__dirname, `../../../src/services/localization/catalogs/${norm}.js`),
    path.resolve(__dirname, `../src/i18n/${norm}.ts`),
    path.resolve(__dirname, `../src/i18n/${norm}.js`)
  ]

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const mod = (await import(pathToFileURL(candidate).href)) as Record<string, unknown>
        const catalog = mod[norm] ?? mod.default ?? mod
        if (catalog && typeof catalog === 'object') {
          return catalog as Record<string, unknown>
        }
      }
    } catch {
      // Continue to next candidate
    }
  }

  return null
}

/** Flatten a nested catalog into dot-notation string leaves */
function flattenLeaves(node: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof node === 'string') {
    out[prefix] = node
    return out
  }
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return out
  }
  for (const [key, value] of Object.entries(node)) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key
    Object.assign(out, flattenLeaves(value, nextPrefix))
  }
  return out
}

export function registerLocalizationIpc(options: LocalizationIpcOptions = {}): void {
  const baseDir = options.storageDir ?? path.join(os.homedir(), '.zavorth')

  ipcMain.handle('zavorth:localization:translate', async (_event, request: TranslateIpcRequest): Promise<TranslateIpcResponse> => {
    try {
      const locale = String(request?.locale ?? '').trim().toLowerCase()
      const entries = request?.entries ?? {}

      if (!locale || typeof entries !== 'object') {
        return { ok: false, error: 'Invalid locale or entries payload' }
      }

      const persisted = readPersistedTranslations(baseDir, locale)
      const result: Record<string, string> = {}
      const missingKeys: string[] = []

      // 1. Check disk persisted translation memory
      for (const [key, fallbackValue] of Object.entries(entries)) {
        if (persisted[key]) {
          result[key] = persisted[key]
        } else {
          missingKeys.push(key)
        }
      }

      // 2. Check BUILTIN_CATALOGS from core Zavorth if locale is supported
      if (missingKeys.length > 0) {
        const builtinCatalog = await loadBuiltinCatalog(locale)
        if (builtinCatalog) {
          const flattened = flattenLeaves(builtinCatalog)
          for (const key of [...missingKeys]) {
            if (flattened[key]) {
              result[key] = flattened[key]
              const index = missingKeys.indexOf(key)
              if (index >= 0) {
                missingKeys.splice(index, 1)
              }
            }
          }
        }
      }

      // 3. For any remaining missing keys, attempt On-Demand LLM translation
      if (missingKeys.length > 0) {
        try {
          const svcFile = path.resolve(__dirname, '../../../src/services/localization/ZavorthOnDemandTranslationService.js')
          const bridgeFile = path.resolve(__dirname, '../../../src/services/localization/ZavorthLlmTranslationBridge.js')
          const tmFile = path.resolve(__dirname, '../../../src/services/localization/translation-memory.js')
          const covFile = path.resolve(__dirname, '../../../src/services/localization/coverage-metrics.js')

          if (fs.existsSync(svcFile) && fs.existsSync(bridgeFile)) {
            const { ZavorthOnDemandTranslationService } = (await import(pathToFileURL(svcFile).href)) as any
            const { ZavorthLlmTranslationBridge } = (await import(pathToFileURL(bridgeFile).href)) as any
            const { TranslationMemory } = (await import(pathToFileURL(tmFile).href)) as any
            const { TranslationCoverageCollector } = (await import(pathToFileURL(covFile).href)) as any

            const onDemand = new ZavorthOnDemandTranslationService({
              providerBridge: new ZavorthLlmTranslationBridge(),
              translationMemory: new TranslationMemory(),
              coverageCollector: new TranslationCoverageCollector(),
              storageDir: baseDir
            })

            const batchToTranslate: Record<string, string> = {}
            for (const key of missingKeys) {
              batchToTranslate[key] = entries[key]
            }

            const synthesized = await onDemand.getOrTranslateStrings(locale, batchToTranslate)
            if (synthesized && typeof synthesized === 'object') {
              for (const [key, value] of Object.entries(synthesized)) {
                if (typeof value === 'string' && value.trim()) {
                  result[key] = value
                }
              }
            }
          }
        } catch {
          // If LLM translation fails (e.g. offline or no provider configured),
          // fall back gracefully to the provided fallback strings
          for (const key of missingKeys) {
            if (!result[key] && entries[key]) {
              result[key] = entries[key]
            }
          }
        }
      }

      // Persist newly resolved keys
      writePersistedTranslations(baseDir, locale, result)

      return {
        ok: true,
        data: {
          locale,
          translations: result
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: message }
    }
  })
}
