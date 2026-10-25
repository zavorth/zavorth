/**
 * Universal Agnostic Predictive Suggestion Engine for ZavorthControl.
 *
 * Implements:
 * 1. Agnostic Unicode script and language family detection (Cyrillic, Arabic,
 *    Hebrew, CJK, Kana, Hangul, Devanagari, Bengali, Thai, Greek, Latin diacritics).
 * 2. Semantic intent parsing supporting standard verbs, colloquialisms, and slang
 *    (e.g., Portuguese "revisa aí", "dá uma olhada", "conserta", "bora testar";
 *    German "prüf mal", "guck dir das an", "mach heil"; English "check out", "patch up").
 * 3. Dynamic adaptive debounce timing (boundary-aware, cadence-aware, slash-command aware).
 * 4. Contextual learning LRU memory for user-specific slang and custom vocabulary.
 */

export interface PredictiveCompletion {
  suggestion: string;
  intent: string;
  language: string;
  confidence: number;
}

export interface TypingMetrics {
  keystrokesPerSecond?: number;
  lastKeystrokeTimestamp?: number;
}

export type SuggestionDelayMode = 'auto' | '100' | '200' | '300' | '500' | '1000';

const SUGGESTION_LEARNING_CACHE = new Map<string, string>();
const MAX_LEARNING_ENTRIES = 200;

export function recordLearnedSuggestion(prefix: string, fullAcceptedText: string): void {
  const normKey = prefix.trim().toLowerCase();
  if (!normKey || normKey.length < 2) return;

  const continuation = fullAcceptedText.startsWith(prefix)
    ? fullAcceptedText.slice(prefix.length)
    : fullAcceptedText;

  if (continuation.trim()) {
    if (SUGGESTION_LEARNING_CACHE.size >= MAX_LEARNING_ENTRIES) {
      const oldestKey = SUGGESTION_LEARNING_CACHE.keys().next().value;
      if (oldestKey) SUGGESTION_LEARNING_CACHE.delete(oldestKey);
    }
    SUGGESTION_LEARNING_CACHE.set(normKey, continuation);
  }
}

/**
 * Universal Script and Linguistic Family Detector.
 * Identifies the natural language and script of ANY input text without rigid dictionaries.
 */
export function detectTextLanguage(text: string, fallbackLocale = 'en'): string {
  const clean = text.trim();
  if (!clean) return fallbackLocale;

  // 1. Script Block Identification via Unicode Character Ranges
  let kanaCount = 0;
  let hangulCount = 0;
  let cyrillicCount = 0;
  let arabicCount = 0;
  let hebrewCount = 0;
  let devanagariCount = 0;
  let bengaliCount = 0;
  let thaiCount = 0;
  let greekCount = 0;
  let cjkCount = 0;

  for (const char of clean) {
    const code = char.codePointAt(0) ?? 0;
    if ((code >= 0x3040 && code <= 0x30ff) || (code >= 0x31f0 && code <= 0x31ff)) {
      kanaCount++;
    } else if (code >= 0xac00 && code <= 0xd7af) {
      hangulCount++;
    } else if (code >= 0x0400 && code <= 0x04ff) {
      cyrillicCount++;
    } else if (code >= 0x0600 && code <= 0x06ff) {
      arabicCount++;
    } else if (code >= 0x0590 && code <= 0x05ff) {
      hebrewCount++;
    } else if (code >= 0x0900 && code <= 0x097f) {
      devanagariCount++;
    } else if (code >= 0x0980 && code <= 0x09ff) {
      bengaliCount++;
    } else if (code >= 0x0e00 && code <= 0x0e7f) {
      thaiCount++;
    } else if (code >= 0x0370 && code <= 0x03ff) {
      greekCount++;
    } else if (code >= 0x4e00 && code <= 0x9fff) {
      cjkCount++;
    }
  }

  const len = clean.length;
  if (kanaCount > 0) return 'ja';
  if (hangulCount > 0) return 'ko';
  if (cjkCount / len > 0.3) return 'zh';
  if (cyrillicCount / len > 0.2) {
    if (/[єіїґ]/i.test(clean)) return 'uk';
    return 'ru';
  }
  if (arabicCount / len > 0.2) {
    if (/[پچژگ]/i.test(clean)) return 'fa';
    return 'ar';
  }
  if (hebrewCount / len > 0.2) return 'he';
  if (devanagariCount / len > 0.2) return 'hi';
  if (bengaliCount / len > 0.2) return 'bn';
  if (thaiCount / len > 0.2) return 'th';
  if (greekCount / len > 0.2) return 'el';

  // 2. Latin Script Characteristic Diacritics and Phonotactics
  const lower = clean.toLowerCase();
  if (/[ơưđ]/i.test(lower) || /\b(xin|chào|cảm ơn)\b/i.test(lower)) {
    return 'vi';
  }
  if (/[ãõç]/i.test(lower) || /\b(da|olhada|nesse|c[oó]digo|voce|você|pra|pro|bora|revisa|olha|conserta|faz|aqui)\b/i.test(lower)) {
    return 'pt';
  }
  if (/[äöüß]/i.test(lower) || /\b(und|der|die|das|nicht|bitte|überprüfe|teste|mach)\b/i.test(lower)) {
    return 'de';
  }
  if (/[ñ¿¡]/i.test(lower) || /\b(por|favor|para|revisar|probar|arregla|como|hola)\b/i.test(lower)) {
    return 'es';
  }
  if (/[œéèêàùç]/i.test(lower) || /\b(pour|dans|avec|cette|vérifier|tester|réparer)\b/i.test(lower)) {
    return 'fr';
  }
  if (/\b(ciao|anche|perche|questo|revisionare|correggere)\b/i.test(lower)) {
    return 'it';
  }
  if (/[łąęćźżń]/i.test(lower)) return 'pl';
  if (/[ığş]/i.test(lower)) return 'tr';

  return fallbackLocale;
}

interface IntentPattern {
  semanticRole: 'review' | 'fix' | 'test' | 'create' | 'explain' | 'export' | 'import' | 'refactor' | 'question';
  matcher: RegExp;
}

const SEMANTIC_PATTERNS: IntentPattern[] = [
  {
    semanticRole: 'review',
    matcher: /(?:(?<!\p{L})(?:review|audit|inspect|check|revis(?:ar|a|e)?|analis(?:ar|a|e)?|audit(?:ar|a)?|verific(?:ar|a|e)?|d[aá] uma olhad(?:a|inha)?|olh(?:a|e)|v[eê] a[ií]|guck|schau|pr[uü]fe?n?|überprüf(?:e|en)?|inspektier(?:en)?|vérifi(?:er|e)?|examin(?:er|e)?|revisiona(?:re)?|исследуй|провер(?:ь|ить)?|ревью)(?!\p{L}))|レビュー|確認|审查|检查/iu,
  },
  {
    semanticRole: 'fix',
    matcher: /(?:(?<!\p{L})(?:fix|repair|patch|solve|debug|consert(?:ar|a|e)?|corrig(?:ir|e|a)?|arrum(?:ar|a|e)?|ajeit(?:a|e)?|resolv(?:er|a|e)?|arregl(?:ar|a|e)?|repar(?:ar|a|e)?|r[eé]par(?:er|e)?|beheb(?:en|e)?|reparier(?:en|e)?|mach heil|corregg(?:ere|i)?|почини|исправ(?:ь|ить)?)(?!\p{L}))|修复|解决|修正|直す/iu,
  },
  {
    semanticRole: 'test',
    matcher: /(?:(?<!\p{L})(?:test|verify|run tests?|test(?:ar|a|e)?|rod(?:ar|a) os testes|bora testar|prob(?:ar|a)?|testea(?:r)?|ejecut(?:ar)? pruebas|lanc(?:er)? les tests|test(?:en|e)?|verifiziere?n?|provare?|esegui(?:re)? test|протестируй|запусти тесты|тест)(?!\p{L}))|测试|运行测试|テスト|試験/iu,
  },
  {
    semanticRole: 'create',
    matcher: /(?:(?<!\p{L})(?:create|forge|build|generate|make|cri(?:ar|a|e)?|constru(?:ir|a)?|forj(?:ar|a)?|ger(?:ar|a|e)?|faz (?:um|uma)?|mont(?:ar|a)?|construy(?:e)?|cr[eé](?:er|e)?|erstell(?:en|e)?|bau(?:en|e)?|mach ein(?:en)?|costru(?:ire|isci)?|создай|построй)(?!\p{L}))|创建|构建|作成|構築/iu,
  },
  {
    semanticRole: 'explain',
    matcher: /(?:(?<!\p{L})(?:explain|clarify|understand|break down|explic(?:ar|a|e)?|esclarec(?:er|a)?|me (?:fala|explica|diz)|o que [eé]|expliqu(?:er|e)?|erkl[aä]r(?:en|e)?|spieg(?:are|a)?|объясни|разъясни)(?!\p{L}))|解释|说明|説明|解説/iu,
  },
  {
    semanticRole: 'export',
    matcher: /(?:(?<!\p{L})(?:export|backup|dump|save|export(?:ar|a|e)?|salv(?:ar|a|e)?|guard(?:ar|a)?|fazer backup|exporter?|sauvegarder?|exportier(?:en|e)?|sichere?n?|esport(?:are|a)?|экспорт(?:ировать)?)(?!\p{L}))|导出|备份|エクスポート/iu,
  },
  {
    semanticRole: 'import',
    matcher: /(?:(?<!\p{L})(?:import|restore|load|import(?:ar|a|e)?|carreg(?:ar|a)?|restaur(?:ar|a)?|pux(?:ar|a)?|importer?|charger?|importier(?:en|e)?|lade?n?|import(?:are|a)?|импорт(?:ировать)?)(?!\p{L}))|导入|恢复|インポート/iu,
  },
  {
    semanticRole: 'refactor',
    matcher: /(?:(?<!\p{L})(?:refactor|clean up|restructure|refator(?:ar|a|e)?|limp(?:ar|a) c[oó]digo|reestrutur(?:ar|a)?|refactoriz(?:ar|a)?|nettoy(?:er|e)?|refaktorisier(?:en|e)?|aufr[aä]umen?|rifattorizz(?:are|a)?|рефактор(?:ить)?|наведи порядок)(?!\p{L}))|重构|リファクタリング/iu,
  },
  {
    semanticRole: 'question',
    matcher: /(?:(?<!\p{L})(?:how|what|why|when|where|who|como|o que|qual|por que|quando|onde|quem|wie|warum|wann|wo|comment|pourquoi|come|perch[eé]|как|почему|что)(?!\p{L}))|如何|怎么|なぜ|どうやって/iu,
  },
];

const CONTINUATIONS: Record<string, Record<string, string>> = {
  pt: {
    review: ' as alterações recentes de código e verificar limites de regressão',
    fix: ' problemas de layout de UI e desalinhamento de tokens de design',
    test: ' todas as suítes de teste e garantir aprovação nas verificações',
    create: ' um novo especialista de bot soberano para este repositório',
    explain: ' os contratos de arquitetura e limites de domínio do projeto',
    export: ' o pacote de persona do bot para .zavorth-bot.json',
    import: ' a persona do bot e configurar isolamento de execução',
    refactor: ' o código de forma limpa preservando todas as funcionalidades existentes',
    question: ' implementar esta funcionalidade mantendo as regras de arquitetura?',
  },
  de: {
    review: ' die neuesten Code-Änderungen und stelle Anti-Regressions-Grenzen sicher',
    fix: ' UI-Layoutprobleme und Token-Fehlausrichtungen',
    test: ' alle Test-Suites und stelle sicher, dass die Verifizierung erfolgreich ist',
    create: ' einen neuen souveränen Bot-Spezialisten für dieses Repository',
    explain: ' Architekturverträge und Domänengrenzen des Projekts',
    export: ' das Bot-Persona-Bundle nach .zavorth-bot.json',
    import: ' eine Bot-Persona und konfiguriere die Ausführungsisolation',
    refactor: ' den Code sauber unter Beibehaltung aller vorhandenen Funktionen',
    question: ' diese Funktion unter Beibehaltung der Architekturregeln implementieren?',
  },
  es: {
    review: ' los cambios recientes de código y verificar límites de regresión',
    fix: ' problemas de diseño de UI y desalineación de tokens de diseño',
    test: ' todas las suites de prueba y asegurar que la verificación pase',
    create: ' un nuevo especialista de bot soberano para este repositorio',
    explain: ' los contratos de arquitectura y límites de dominio del proyecto',
    export: ' el paquete de persona del bot a .zavorth-bot.json',
    import: ' la persona del bot y configurar aislamiento de ejecución',
    refactor: ' el código limpiamente preservando toda la funcionalidad existente',
    question: ' implementar esta característica respetando las reglas de arquitectura?',
  },
  fr: {
    review: ' les modifications récentes du code et valider les limites de régression',
    fix: ' les problèmes de mise en page UI et d’alignement des jetons',
    test: ' toutes les suites de tests et s’assurer que la vérification réussit',
    create: ' un nouveau spécialiste de bot souverain pour ce dépôt',
    explain: ' les contrats d’architecture et les frontières du domaine',
    export: ' le bundle de persona du bot vers .zavorth-bot.json',
    import: ' la persona du bot et configurer l’isolation d’exécution',
    refactor: ' le code proprement en préservant toutes les fonctionnalités existantes',
    question: ' implémenter cette fonctionnalité en respectant les règles architecturales ?',
  },
  it: {
    review: ' le modifiche recenti al codice e verificare i limiti di regressione',
    fix: ' i problemi di layout UI e il disallineamento dei token di stile',
    test: ' tutte le suite di test e garantire il superamento della verifica',
    create: ' un nuovo specialista di bot sovrano per questo repository',
    explain: ' i contratti di architettura e i confini di dominio',
    export: ' il bundle della persona del bot in .zavorth-bot.json',
    import: ' la persona del bot e configurare l’isolamento di esecuzione',
    refactor: ' il codice in modo pulito preservando tutte le funzionalità esistenti',
    question: ' implementare questa funzionalità rispettando le regole architetturali?',
  },
  ja: {
    review: ' 最新のコード変更を確認し、回帰防止境界を検証します',
    fix: ' UIレイアウトの問題とトークンの不整合を修正します',
    test: ' すべてのテストスイートを実行し、検証が合格することを確認します',
    create: ' このリポジトリ用の新しい主権ボットスペシャリストを構築します',
    explain: ' アーキテクチャ契約とドメイン境界を解説します',
    export: ' ボットペルソナバンドルを.zavorth-bot.jsonに書き出します',
    import: ' ボットペルソナを読み込み、実行分離を構成します',
    refactor: ' 既存の機能を完全に維持しながらコードをクリーンに整理します',
    question: ' アーキテクチャルールを維持しながらこの機能を実装する方法',
  },
  ru: {
    review: ' последние изменения кода и проверить границы антирегрессии',
    fix: ' проблемы разметки UI и несоответствие дизайн-токенов',
    test: ' все наборы тестов и убедиться в успешном прохождении проверок',
    create: ' нового суверенного бота-специалиста для этого репозитория',
    explain: ' архитектурные contracts и границы предметной области',
    export: ' бандл персоны бота в .zavorth-bot.json',
    import: ' персону бота и настроить изоляцию выполнения',
    refactor: ' код начисто с сохранением всей существующей функциональности',
    question: ' реализовать эту функцию с соблюдением архитектурных правил?',
  },
  zh: {
    review: ' 最新的代码变更并验证防回归边界',
    fix: ' UI布局问题及设计令牌对齐',
    test: ' 所有测试套件并确保验证通过',
    create: ' 为此代码库构建新的主权专有机器人',
    explain: ' 架构契约与领域边界',
    export: ' 机器人角色包至 .zavorth-bot.json',
    import: ' 机器人角色并配置运行隔离',
    refactor: ' 干净地重构代码并完全保留现有功能',
    question: ' 如何在遵守架构规则的前提下实现此功能？',
  },
  en: {
    review: ' latest code changes and verify anti-regression bounds',
    fix: ' UI layout issues and token misalignment',
    test: ' all test suites and ensure verification passes',
    create: ' a new sovereign bot specialist for this repository',
    explain: ' architecture contracts and domain boundaries',
    export: ' bot persona bundle to .zavorth-bot.json',
    import: ' bot persona and configure execution isolation',
    refactor: ' code cleanly preserving all existing functionality',
    question: ' to implement this feature while preserving architecture rules?',
  },
};

/**
 * Truly Agnostic Completion Engine.
 * Takes ANY prompt in ANY language, dialect, or slang:
 * 1. Checks learned memory cache for exact prefix matches.
 * 2. Agnostically classifies natural language and Unicode script family.
 * 3. Identifies semantic role (review, fix, test, build, ask, etc.) from broad semantic intent patterns.
 * 4. Yields idiomatic, fluid continuation matching the exact detected tongue and intent.
 */
export function predictCompletion(
  prompt: string,
  preferredLocale = 'en'
): PredictiveCompletion | null {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();

  // 1. Learned suggestion memory (learned slang / user habits)
  const learned = SUGGESTION_LEARNING_CACHE.get(lower);
  if (learned) {
    return {
      suggestion: learned,
      intent: 'learned',
      language: preferredLocale,
      confidence: 0.99,
    };
  }

  // 2. Agnostically detect language from script & text
  const detectedLang = detectTextLanguage(trimmed, preferredLocale);

  // 3. Match semantic role regardless of rigid wording or slang
  for (const pattern of SEMANTIC_PATTERNS) {
    if (pattern.matcher.test(lower)) {
      const langContinuations = CONTINUATIONS[detectedLang] ?? CONTINUATIONS[preferredLocale] ?? CONTINUATIONS.en;
      const completionText = langContinuations[pattern.semanticRole] ?? CONTINUATIONS.en[pattern.semanticRole];

      if (completionText) {
        return {
          suggestion: completionText,
          intent: pattern.semanticRole,
          language: detectedLang,
          confidence: 0.92,
        };
      }
    }
  }

  // 4. Default question fallback if sentence ends in question mark or starts interrogatively
  if (trimmed.endsWith('?')) {
    return null;
  }

  return null;
}

/**
 * Computes dynamic, adaptive debounce latency based on:
 * - Special control prefixes (/ = 0ms immediate)
 * - Word/punctuation boundary completion (120ms)
 * - User typing cadence (rapid typing = 400ms to avoid distraction; steady typing = 200ms)
 * - Explicit user setting override
 */
export function calculateAdaptiveDelay(
  text: string,
  metrics?: TypingMetrics,
  preferenceSetting?: string
): number {
  if (preferenceSetting && preferenceSetting !== 'auto') {
    const parsed = Number.parseInt(preferenceSetting, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }

  // 1. Slash commands: instant reaction
  if (trimmed.startsWith('/')) {
    return 0;
  }

  // 2. User just completed a word boundary or punctuation mark
  if (text.endsWith(' ') || /[.,!?;:]$/.test(text)) {
    return 120;
  }

  // 3. User is typing at a rapid burst: back off slightly to avoid flickering
  if (metrics?.keystrokesPerSecond && metrics.keystrokesPerSecond > 3.5) {
    return 400;
  }

  // 4. Default agile latency
  return 200;
}
