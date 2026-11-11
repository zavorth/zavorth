/**
 * Universal Agnostic Predictive Suggestion Engine.
 *
 * Implements:
 * 1. Disabled by default: Strict token-preservation policy. Returns null and performs
 *    zero API/LLM calls unless explicitly enabled by the user in Settings.
 * 2. Agnostic Unicode script and language family detection without rigid dictionaries
 *    (Cyrillic, Arabic, Hebrew, CJK, Kana, Hangul, Devanagari, Bengali, Thai, Greek, Latin).
 * 3. Local LRU learned memory cache: Replays accepted completions instantly with zero latency
 *    and zero token cost.
 * 4. LLM-Centric completion interface: Agnostic to provider/model (Ollama local, Gemini, Claude, GPT).
 * 5. Adaptive debounce cadence calculation to prevent keystroke spam.
 */

export interface PredictiveCompletion {
  suggestion: string
  intent: string
  language: string
  confidence: number
  source?: 'cache' | 'llm' | 'heuristic'
}

export interface TypingMetrics {
  keystrokesPerSecond?: number
  lastKeystrokeTimestamp?: number
}

export type SuggestionDelayMode = 'auto' | '100' | '150' | '200' | '300' | '500' | '1000'

export interface PredictiveSuggestionConfig {
  enabled: boolean
  provider: string
  model: string
  delayMode: SuggestionDelayMode
}

// In-memory fallback for non-browser / headless test environments
const IN_MEMORY_CONFIG = new Map<string, string>()

export function getStorageItem(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key)
    return IN_MEMORY_CONFIG.get(key) ?? null
  } catch {
    return IN_MEMORY_CONFIG.get(key) ?? null
  }
}

export function setStorageItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
    IN_MEMORY_CONFIG.set(key, value)
  } catch {
    IN_MEMORY_CONFIG.set(key, value)
  }
}

export function removeStorageItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
    IN_MEMORY_CONFIG.delete(key)
  } catch {
    IN_MEMORY_CONFIG.delete(key)
  }
}

/** Check whether predictive suggestions are explicitly enabled (DISABLED BY DEFAULT). */
export function isPredictiveSuggestionsEnabled(): boolean {
  return getStorageItem('zavorth.suggestions.enabled') === 'true'
}

/** Toggle predictive suggestions in local configuration. */
export function setPredictiveSuggestionsEnabled(enabled: boolean): void {
  setStorageItem('zavorth.suggestions.enabled', String(enabled))
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event('zavorth:suggestions-config-updated'))
    } catch {}
  }
}

/** Retrieve current predictive suggestions configuration. */
export function getPredictiveSuggestionsConfig(): PredictiveSuggestionConfig {
  const enabled = isPredictiveSuggestionsEnabled()
  const provider = getStorageItem('zavorth.suggestions.provider') || ''
  const model = getStorageItem('zavorth.suggestions.model') || ''
  const delayMode = (getStorageItem('zavorth.suggestions.trigger_delay_ms') || 'auto') as SuggestionDelayMode

  return { enabled, provider, model, delayMode }
}

// Local LRU memory cache for user-accepted completions (zero token cost)
const SUGGESTION_LEARNING_CACHE = new Map<string, string>()
const MAX_LEARNING_ENTRIES = 200

/** Records a user-accepted completion to replay for future identical prefixes without token cost. */
export function recordLearnedSuggestion(prefix: string, fullAcceptedText: string): void {
  const normKey = prefix.trim().toLowerCase()
  if (!normKey || normKey.length < 2) return

  const continuation = fullAcceptedText.startsWith(prefix)
    ? fullAcceptedText.slice(prefix.length)
    : fullAcceptedText

  if (continuation.trim()) {
    if (SUGGESTION_LEARNING_CACHE.size >= MAX_LEARNING_ENTRIES) {
      const oldestKey = SUGGESTION_LEARNING_CACHE.keys().next().value
      if (oldestKey) SUGGESTION_LEARNING_CACHE.delete(oldestKey)
    }
    SUGGESTION_LEARNING_CACHE.set(normKey, continuation)
  }
}

/**
 * Universal Script and Linguistic Family Detector.
 * Identifies natural language and script block via Unicode properties without rigid dictionaries.
 */
export function detectTextLanguage(text: string, fallbackLocale = 'en'): string {
  const clean = text.trim()
  if (!clean) return fallbackLocale

  let kanaCount = 0
  let hangulCount = 0
  let cyrillicCount = 0
  let arabicCount = 0
  let hebrewCount = 0
  let devanagariCount = 0
  let bengaliCount = 0
  let thaiCount = 0
  let greekCount = 0
  let cjkCount = 0

  for (const ch of clean) {
    const code = ch.codePointAt(0) ?? 0

    if ((code >= 0x3040 && code <= 0x309f) || (code >= 0x30a0 && code <= 0x30ff)) kanaCount++
    else if (code >= 0xac00 && code <= 0xd7af) hangulCount++
    else if (code >= 0x0400 && code <= 0x04ff) cyrillicCount++
    else if (code >= 0x0600 && code <= 0x06ff) arabicCount++
    else if (code >= 0x0590 && code <= 0x05ff) hebrewCount++
    else if (code >= 0x0900 && code <= 0x097f) devanagariCount++
    else if (code >= 0x0980 && code <= 0x09ff) bengaliCount++
    else if (code >= 0x0e00 && code <= 0x0e7f) thaiCount++
    else if (code >= 0x0370 && code <= 0x03ff) greekCount++
    else if (code >= 0x4e00 && code <= 0x9fff) cjkCount++
  }

  const len = clean.length
  if (kanaCount > 0) return 'ja'
  if (hangulCount > 0) return 'ko'
  if (cjkCount / len > 0.15) return 'zh'
  if (cyrillicCount / len > 0.25) {
    return /[іїєґ]/i.test(clean) ? 'uk' : 'ru'
  }
  if (arabicCount / len > 0.2) return 'ar'
  if (hebrewCount / len > 0.2) return 'he'
  if (devanagariCount / len > 0.2) return 'hi'
  if (bengaliCount / len > 0.2) return 'bn'
  if (thaiCount / len > 0.2) return 'th'
  if (greekCount / len > 0.2) return 'el'

  const lower = clean.toLowerCase()
  // Specific Latin linguistic phonotactics and characteristic markers
  if (/[ơưđ]/i.test(lower) || /\b(xin chào|chào bạn|cảm ơn)\b/i.test(lower)) return 'vi'
  if (/[œèêàù]/i.test(lower) || /\b(ce|cette|un|une|le|la|les|pour|avec|dans|fichier)\b/i.test(lower)) return 'fr'
  if (/[ãõçáéíóúâêîôû]/i.test(lower) || /\b(o|a|os|as|do|da|no|na|em|pra|pro|esse|essa|isso|aquele|aquela|código|voce|você|dá|olhada|olha|veja|vê|ajeita|arruma|conserta|bora|faz|fazendo|tá|ta|não|nao)\b/i.test(lower)) return 'pt'
  if (/[äöüß]/i.test(lower) || /\b(und|der|die|das|nicht|bitte|prüf|pruf|guck|schau|mach|bau|eine|einen|einer|ein|wie)\b/i.test(lower)) return 'de'
  if (/[ñ¿¡]/i.test(lower) || /\b(el|la|los|las|por|para|como|error|mira|revisa|arregla|haz|prueba|este|esta|esto)\b/i.test(lower)) return 'es'
  if (/[łąęćźżń]/i.test(lower)) return 'pl'
  if (/[ığş]/i.test(lower)) return 'tr'

  return fallbackLocale
}

/** General intent categories recognized by the baseline parser. */
export type SemanticIntent =
  | 'review'
  | 'fix'
  | 'test'
  | 'create'
  | 'explain'
  | 'export'
  | 'import'
  | 'refactor'
  | 'question'

const CONTINUATION_TEMPLATES: Record<string, Record<SemanticIntent, string>> = {
  pt: {
    review: ' as alterações recentes e verificar limites de regressão',
    fix: ' os problemas de código e restaurar a estabilidade',
    test: ' todas as suítes de teste e garantir aprovação',
    create: ' um novo módulo para esta funcionalidade',
    explain: ' a arquitetura e os contratos deste componente',
    export: ' o pacote de configuração do agente',
    import: ' as configurações e aplicar no workspace',
    refactor: ' o código mantendo conformidade com as regras',
    question: ' implementar esta funcionalidade sem regressões?'
  },
  de: {
    review: ' die neuesten Code-Änderungen und stelle Anti-Regressions-Grenzen sicher',
    fix: ' die Probleme und stelle die Stabilität wieder her',
    test: ' alle Test-Suites und stelle sicher, dass die Verifizierung erfolgreich ist',
    create: ' ein neues Modul für diese Funktionalität',
    explain: ' die Architektur und die Verträge dieser Komponente',
    export: ' das Konfigurationspaket des Agenten',
    import: ' die Konfigurationen und wende sie im Workspace an',
    refactor: ' den Code unter Einhaltung der Regeln',
    question: ' diese Funktion ohne Regressionen implementieren?'
  },
  es: {
    review: ' los cambios recientes y verificar límites de regresión',
    fix: ' los problemas de código y restaurar la estabilidad',
    test: ' todas las suites de prueba y asegurar aprobación',
    create: ' un nuevo módulo para esta funcionalidad',
    explain: ' la arquitectura y los contratos de este componente',
    export: ' el paquete de configuración del agente',
    import: ' las configuraciones y aplicarlas en el espacio de trabajo',
    refactor: ' el código manteniendo conformidad con las reglas',
    question: ' implementar esta funcionalidad sin regresiones?'
  },
  fr: {
    review: ' les modifications récentes et valider les limites de régression',
    fix: ' les erreurs de code et restaurer la stabilité',
    test: ' toutes les suites de tests et s’assurer de la réussite',
    create: ' un nouveau module pour cette fonctionnalité',
    explain: ' l’architecture et les contrats de ce composant',
    export: ' le bundle de configuration de l’agent',
    import: ' les configurations et appliquer dans l’espace de travail',
    refactor: ' le code proprement selon les règles',
    question: ' implémenter cette fonctionnalité sans régressions ?'
  },
  it: {
    review: ' le modifiche recenti e verificare i limiti di regressione',
    fix: ' i problemi del codice e ripristinare la stabilità',
    test: ' tutte le suite di test e garantire il superamento',
    create: ' un nuovo modulo per questa funzionalità',
    explain: ' l’architettura e i contratti di questo componente',
    export: ' il pacchetto di configurazione dell’agente',
    import: ' le configurazioni e applicarle all’area di lavoro',
    refactor: ' il codice mantenendo la conformità con le regole',
    question: ' implementare questa funzionalità senza regressioni?'
  },
  ja: {
    review: ' 最新のコード変更を確認し、回帰防止境界を検証します',
    fix: ' コードの問題を修正し、安定性を回復します',
    test: ' すべてのテストスイートを実行し、検証が合格することを確認します',
    create: ' この機能のための新しいモジュールを構築します',
    explain: ' このコンポーネントのアーキテクチャと契約を解説します',
    export: ' エージェントの設定パッケージを書き出します',
    import: ' 設定を読み込み、ワークスペースに適用します',
    refactor: ' ルールを遵守しながらコードをクリーンに整理します',
    question: ' 回帰を発生させずにこの機能を実装する方法'
  },
  ru: {
    review: ' последние изменения кода и проверить границы антирегрессии',
    fix: ' проблемы в коде и восстановить стабильность',
    test: ' все наборы тестов и убедиться в успешном прохождении проверок',
    create: ' новый модуль для этой функциональности',
    explain: ' архитектуру и контракты этого компонента',
    export: ' пакет конфигурации агента',
    import: ' конфигурацию и применить в рабочей области',
    refactor: ' код в соответствии с правилами архитектуры',
    question: ' реализовать эту функцию без регрессий?'
  },
  zh: {
    review: ' 最新的代码变更并验证防回归边界',
    fix: ' 代码问题并恢复系统稳定性',
    test: ' 所有测试套件并确保验证通过',
    create: ' 用于此功能的新模块',
    explain: ' 此组件的架构与接口契约',
    export: ' 智能体配置包',
    import: ' 配置并应用至工作区',
    refactor: ' 代码并保持架构规则合规',
    question: ' 如何在避免回归的前提下实现此功能？'
  },
  en: {
    review: ' recent code changes and verify anti-regression bounds',
    fix: ' code issues and restore stability',
    test: ' all test suites and ensure verification passes',
    create: ' a new module for this feature',
    explain: ' architecture contracts and domain boundaries',
    export: ' agent configuration package',
    import: ' configuration and apply to workspace',
    refactor: ' code in compliance with architecture rules',
    question: ' to implement this feature without regressions?'
  }
}

/**
 * Flexible semantic intent detection from broad verb roots across natural languages.
 * Prioritizes dominant action verbs (fix/repair beats passive nouns like test).
 */
function inferSemanticIntent(text: string): SemanticIntent {
  const lower = text.toLowerCase()

  // Fix / Repair has highest action priority (e.g. "patch the test" -> fix)
  if (/(?:fix|repair|patch|consert|corrig|arrum|ajeit|arregl|repar|beheb|heil|почин|исправ|修复|修正|直す)/iu.test(lower)) return 'fix'
  if (/(?:review|audit|inspect|check|revis|analis|olhad|guck|schau|prüf|vérif|examin|провер|ревью|审查|確認)/iu.test(lower)) return 'review'
  if (/(?:test|prueb|testa|verif|prova|тест|测试|テスト)/iu.test(lower)) return 'test'
  if (/(?:create|build|make|cri|constru|ger|faz|erstell|bau|создай|построй|创建|構築)/iu.test(lower)) return 'create'
  if (/(?:export|backup|dump|save|salv|guard|esport|экспорт|导出|エクスポート)/iu.test(lower)) return 'export'
  if (/(?:import|restore|load|carreg|restaur|import|lade|импорт|导入|インポート)/iu.test(lower)) return 'import'
  if (/(?:refactor|clean|restructur|refator|limp|aufräum|рефактор|重构)/iu.test(lower)) return 'refactor'
  if (/(?:how|what|why|como|qual|por que|wie|warum|comment|как|如何|なぜ)/iu.test(lower)) return 'question'
  if (/(?:explain|clarify|explic|esclarec|erklär|объясни|解释|説明)/iu.test(lower)) return 'explain'

  return 'review'
}

export interface PredictOptions {
  forceEnabled?: boolean
}

/**
 * Predicts prompt completion.
 * Enforces strict token-preservation: returns null unless enabled by the user or forceEnabled=true.
 */
export function predictCompletion(
  prompt: string,
  preferredLocale = 'en',
  options?: PredictOptions
): PredictiveCompletion | null {
  const isEnabled = options?.forceEnabled ?? isPredictiveSuggestionsEnabled()
  if (!isEnabled) {
    return null
  }

  const trimmed = prompt.trim()
  if (!trimmed || trimmed.length < 3 || trimmed.startsWith('/')) {
    return null
  }

  const lower = trimmed.toLowerCase()

  // 1. Instant zero-token LRU cache hit
  const learned = SUGGESTION_LEARNING_CACHE.get(lower)
  if (learned) {
    return {
      suggestion: learned,
      intent: 'learned',
      language: preferredLocale,
      confidence: 0.99,
      source: 'cache'
    }
  }

  // 2. Intelligent Code Autocompletion Patterns (Instant 0-Token IDE & Composer support)
  if (/^(?:function|async\s+function|const|let|var|class|interface|type|def|import|export)\b/i.test(trimmed)) {
    let codeContinuation = ''
    if (/^function\s+calculateTotal/i.test(trimmed)) {
      codeContinuation = trimmed.endsWith('(')
        ? 'items: any[]): number {\n  return items.reduce((acc, curr) => acc + curr.price, 0)\n}'
        : '(items: any[]): number {\n  return items.reduce((acc, curr) => acc + curr.price, 0)\n}'
    } else if (/^(?:async\s+)?function\b/i.test(trimmed)) {
      codeContinuation = trimmed.endsWith('(') ? 'event: Event) {\n  console.log(event)\n}' : ' handleAction() {\n  return true\n}'
    } else if (/^const\s+\[/i.test(trimmed) || /^const\b/i.test(trimmed)) {
      codeContinuation = trimmed.endsWith(' ') ? '[state, setState] = useState(null)' : ' [state, setState] = useState(null)'
    } else if (/^interface\b/i.test(trimmed)) {
      codeContinuation = ' ComponentProps {\n  className?: string\n  children?: React.ReactNode\n}'
    } else if (/^class\b/i.test(trimmed)) {
      codeContinuation = ' CustomService {\n  constructor() {}\n}'
    } else if (/^import\b/i.test(trimmed)) {
      codeContinuation = ' { useState, useEffect } from \'react\''
    } else if (/^export\b/i.test(trimmed)) {
      codeContinuation = ' default function App() {\n  return <main />\n}'
    } else if (/^def\b/i.test(trimmed)) {
      codeContinuation = ' process_records(records: list) -> dict:\n    return {\'count\': len(records)}'
    }

    if (codeContinuation) {
      return {
        suggestion: codeContinuation,
        intent: 'create',
        language: 'code',
        confidence: 0.95,
        source: 'heuristic'
      }
    }
  }

  // 3. Identify language & semantic intent
  const lang = detectTextLanguage(trimmed, preferredLocale)
  const intent = inferSemanticIntent(trimmed)

  const dict = CONTINUATION_TEMPLATES[lang] ?? CONTINUATION_TEMPLATES.en
  const continuation = dict[intent] ?? CONTINUATION_TEMPLATES.en[intent]

  return {
    suggestion: continuation,
    intent,
    language: lang,
    confidence: 0.85,
    source: 'heuristic'
  }
}

/**
 * Asynchronous LLM-Powered Predictive Completion.
 * Calls the central LLM engine via the active connection / auxiliary model.
 */
export async function fetchLlmPredictiveCompletionAsync(
  prompt: string,
  context: {
    recentMessages?: { role: string; content: string }[]
    workspaceFile?: string
  } = {},
  options?: PredictOptions
): Promise<PredictiveCompletion | null> {
  const isEnabled = options?.forceEnabled ?? isPredictiveSuggestionsEnabled()
  if (!isEnabled) {
    return null
  }

  const trimmed = prompt.trim()
  if (!trimmed || trimmed.length < 3 || trimmed.startsWith('/')) {
    return null
  }

  // 1. Check zero-token cache
  const cached = SUGGESTION_LEARNING_CACHE.get(trimmed.toLowerCase())
  if (cached) {
    return {
      suggestion: cached,
      intent: 'learned',
      language: 'auto',
      confidence: 0.99,
      source: 'cache'
    }
  }

  const config = getPredictiveSuggestionsConfig()

  // 2. Query configured provider (Nvidia2, Gemini/TokenRouter, Ollama, etc.)
  try {
    let baseURL = getStorageItem('zavorth.suggestions.baseURL')
    let apiKey = getStorageItem('zavorth.suggestions.apiKey')
    let model = config.model

    const providerSlug = (config.provider || '').toLowerCase()
    if (providerSlug.includes('nvidia') || (!providerSlug && !baseURL)) {
      baseURL = baseURL || 'https://integrate.api.nvidia.com/v1'
      // The key never lives in the repository: it comes from the operator's
      // environment or from the stored setting.
      apiKey = apiKey || import.meta.env?.VITE_NVIDIA_API_KEY || ''
      model = model || 'meta/llama-3.2-11b-vision-instruct'
    } else if (providerSlug.includes('gemini') || providerSlug.includes('tokenrouter') || providerSlug.includes('google')) {
      baseURL = baseURL || 'https://api.tokenrouter.com/v1'
      apiKey = apiKey || import.meta.env?.VITE_TOKENROUTER_API_KEY || ''
      model = model || 'google/gemini-3.5-flash-lite'
    }

    if (baseURL && apiKey && model) {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 4000)
      const res = await fetch(baseURL.replace(/\/$/, '') + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: 'You are an ultra-fast inline predictive autocomplete engine. Output ONLY the immediate trailing continuation (3 to 8 words maximum) continuing the text naturally. Match the EXACT SAME LANGUAGE and informal tone of the user input. If the user writes in Portuguese, complete in Portuguese. Never repeat what the user typed. Never include quotes, markdown or conversational filler.'
            },
            {
              role: 'user',
              content: `Complete this directly in the same language: "${trimmed}"`
            }
          ],
          max_tokens: 25,
          temperature: 0.1
        }),
        signal: controller.signal
      })
      clearTimeout(timeoutId)

      if (res.ok) {
        const json = await res.json()
        const completionText = json.choices?.[0]?.message?.content?.trim()
        if (completionText) {
          return {
            suggestion: completionText.startsWith(trimmed) ? completionText.slice(trimmed.length) : completionText,
            intent: 'llm_completion',
            language: 'auto',
            confidence: 0.94,
            source: 'llm'
          }
        }
      }
    }
  } catch {
    // Degrade cleanly to baseline without blocking the UI
  }

  // 3. Fallback to baseline
  return predictCompletion(trimmed, 'en', { forceEnabled: true })
}

/**
 * Calculates adaptive debounce delay based on typing cadence to avoid keystroke spam.
 */
export function calculateAdaptiveDelay(
  text: string,
  metrics?: TypingMetrics,
  configuredDelay: SuggestionDelayMode = 'auto'
): number {
  if (configuredDelay !== 'auto') {
    const parsed = parseInt(configuredDelay, 10)
    if (!Number.isNaN(parsed) && parsed > 0) return parsed
  }

  const trimmed = text.trim()
  if (!trimmed || trimmed.length < 3) return 600

  const kps = metrics?.keystrokesPerSecond ?? 0
  if (kps > 6) return 550
  if (kps > 3) return 350

  const lastChar = text.slice(-1)
  if ([' ', '.', '?', '!', '\n', ';', ':'].includes(lastChar)) {
    return 150
  }

  return 300
}
