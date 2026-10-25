/**
 * Adaptive Multilingual Predictive Suggestion Engine for ZavorthControl.
 *
 * Provides real-time, context-aware intent completion (ghost text / Tab-to-complete)
 * supporting 10+ core languages (German, Portuguese, Spanish, French, Italian,
 * Japanese, Russian, Chinese, English) with automatic language detection and
 * dynamic, adaptive trigger latency based on user typing cadence and input boundaries.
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

interface IntentTemplate {
  completion: string;
  keywords: string[];
}

type LanguageIntentDictionary = Record<string, Record<string, IntentTemplate>>;

export const INTENT_DICTIONARIES: LanguageIntentDictionary = {
  de: {
    review: {
      keywords: ['überprüfe', 'pruefe', 'überprüfen', 'prüfen', 'review', 'inspektiere', 'auditiere'],
      completion: ' die neuesten Code-Änderungen und stelle Anti-Regressions-Grenzen sicher',
    },
    test: {
      keywords: ['teste', 'testen', 'test', 'verifiziere'],
      completion: ' alle Test-Suites und stelle sicher, dass die Verifizierung erfolgreich ist',
    },
    export: {
      keywords: ['exportiere', 'exportieren', 'export', 'sichere'],
      completion: ' das Bot-Persona-Bundle nach .zavorth-bot.json',
    },
    import: {
      keywords: ['importiere', 'importieren', 'import', 'lade'],
      completion: ' eine Bot-Persona und konfiguriere die Ausführungsisolation',
    },
    fix: {
      keywords: ['repariere', 'behebe', 'reparieren', 'beheben', 'korrigiere', 'fix'],
      completion: ' UI-Layoutprobleme und Token-Fehlausrichtungen',
    },
    explain: {
      keywords: ['erkläre', 'erklaere', 'erklären', 'erläutere', 'beschreibe'],
      completion: ' Architekturverträge und Domänengrenzen',
    },
    refactor: {
      keywords: ['refaktoriere', 'refaktorieren', 'überarbeite', 'aufräumen'],
      completion: ' den Code sauber unter Beibehaltung aller vorhandenen Funktionen',
    },
    create: {
      keywords: ['erstelle', 'erstellen', 'baue', 'bauen', 'forgiere'],
      completion: ' einen neuen souveränen Bot-Spezialisten für dieses Repository',
    },
    optimize: {
      keywords: ['optimiere', 'optimieren', 'beschleunige'],
      completion: ' die Leistung und Reaktionszeit der Anwendung',
    },
    document: {
      keywords: ['dokumentiere', 'dokumentieren'],
      completion: ' die öffentlichen Schnittstellen und Architektur-ADRs',
    },
  },
  pt: {
    review: {
      keywords: ['revisar', 'revise', 'analisar', 'analise', 'verificar', 'verifique', 'auditar'],
      completion: ' as alterações recentes de código e verificar limites de regressão',
    },
    test: {
      keywords: ['testar', 'teste', 'executar testes', 'verificar testes'],
      completion: ' todas as suítes de teste e garantir aprovação nas verificações',
    },
    export: {
      keywords: ['exportar', 'exporte', 'salvar persona', 'backup'],
      completion: ' o pacote de persona do bot para .zavorth-bot.json',
    },
    import: {
      keywords: ['importar', 'importe', 'carregar persona', 'restaurar'],
      completion: ' a persona do bot e configurar isolamento de execução',
    },
    fix: {
      keywords: ['corrigir', 'corrija', 'consertar', 'conserte', 'reparar'],
      completion: ' problemas de layout de UI e desalinhamento de tokens de design',
    },
    explain: {
      keywords: ['explicar', 'explique', 'esclarecer', 'detalhar'],
      completion: ' os contratos de arquitetura e limites de domínio',
    },
    refactor: {
      keywords: ['refatorar', 'refatore', 'limpar código', 'reestruturar'],
      completion: ' o código de forma limpa preservando todas as funcionalidades existentes',
    },
    create: {
      keywords: ['criar', 'crie', 'construir', 'construa', 'forjar'],
      completion: ' um novo especialista de bot soberano para este repositório',
    },
    optimize: {
      keywords: ['otimizar', 'otimize', 'acelerar'],
      completion: ' o desempenho e a latência de execução',
    },
    document: {
      keywords: ['documentar', 'documente'],
      completion: ' as APIs públicas e contratos de interface',
    },
  },
  es: {
    review: {
      keywords: ['revisar', 'revisa', 'analizar', 'analiza', 'auditar', 'verificar'],
      completion: ' los cambios recientes de código y verificar límites de regresión',
    },
    test: {
      keywords: ['probar', 'prueba', 'testear', 'ejecutar pruebas'],
      completion: ' todas las suites de prueba y asegurar que la verificación pase',
    },
    export: {
      keywords: ['exportar', 'exporta', 'respaldar'],
      completion: ' el paquete de persona del bot a .zavorth-bot.json',
    },
    import: {
      keywords: ['importar', 'importa', 'cargar persona'],
      completion: ' la persona del bot y configurar aislamiento de ejecución',
    },
    fix: {
      keywords: ['arreglar', 'arregla', 'corregir', 'corrige', 'reparar'],
      completion: ' problemas de diseño de UI y desalineación de tokens de diseño',
    },
    explain: {
      keywords: ['explicar', 'explica', 'aclarar'],
      completion: ' los contratos de arquitectura y límites de dominio',
    },
    refactor: {
      keywords: ['refactorizar', 'refactoriza', 'limpiar código'],
      completion: ' el código limpiamente preservando toda la funcionalidad existente',
    },
    create: {
      keywords: ['crear', 'crea', 'construir', 'construye', 'forjar'],
      completion: ' un nuevo especialista de bot soberano para este repositorio',
    },
    optimize: {
      keywords: ['optimizar', 'optimiza', 'acelerar'],
      completion: ' el rendimiento y la latência de ejecución',
    },
    document: {
      keywords: ['documentar', 'documenta'],
      completion: ' las interfaces públicas y contratos de arquitectura',
    },
  },
  fr: {
    review: {
      keywords: ['vérifier', 'verifie', 'analyser', 'analyse', 'inspecter', 'auditer'],
      completion: ' les modifications récentes du code et valider les limites de régression',
    },
    test: {
      keywords: ['tester', 'teste', 'lancer les tests'],
      completion: ' toutes les suites de tests et s’assurer que la vérification réussit',
    },
    export: {
      keywords: ['exporter', 'exporte', 'sauvegarder'],
      completion: ' le bundle de persona du bot vers .zavorth-bot.json',
    },
    import: {
      keywords: ['importer', 'importe', 'charger persona'],
      completion: ' la persona du bot et configurer l’isolation d’exécution',
    },
    fix: {
      keywords: ['corriger', 'corrige', 'réparer', 'repare'],
      completion: ' les problèmes de mise en page UI et d’alignement des jetons',
    },
    explain: {
      keywords: ['expliquer', 'explique', 'clarifier'],
      completion: ' les contrats d’architecture et les frontières du domaine',
    },
    refactor: {
      keywords: ['refactoriser', 'refactorise', 'nettoyer'],
      completion: ' le code proprement en préservant toutes les fonctionnalités existantes',
    },
    create: {
      keywords: ['créer', 'cree', 'construire', 'construis'],
      completion: ' un nouveau spécialiste de bot souverain pour ce dépôt',
    },
    optimize: {
      keywords: ['optimiser', 'optimise', 'accélérer'],
      completion: ' les performances et la latence d’exécution',
    },
    document: {
      keywords: ['documenter', 'documente'],
      completion: ' les interfaces publiques et les contrats d’architecture',
    },
  },
  it: {
    review: {
      keywords: ['revisionare', 'revisiona', 'analizzare', 'analizza', 'ispezionare'],
      completion: ' le modifiche recenti al codice e verificare i limiti di regressione',
    },
    test: {
      keywords: ['testare', 'testa', 'provare', 'eseguire test'],
      completion: ' tutte le suite di test e garantire il superamento della verifica',
    },
    export: {
      keywords: ['esportare', 'esporta', 'salvare persona'],
      completion: ' il bundle della persona del bot in .zavorth-bot.json',
    },
    import: {
      keywords: ['importare', 'importa', 'caricare persona'],
      completion: ' la persona del bot e configurare l’isolamento di esecuzione',
    },
    fix: {
      keywords: ['correggere', 'correggi', 'riparare', 'ripara'],
      completion: ' i problemi di layout UI e il disallineamento dei token di stile',
    },
    explain: {
      keywords: ['spiegare', 'spiega', 'chiarire'],
      completion: ' i contratti di architettura e i confini di dominio',
    },
    refactor: {
      keywords: ['rifattorizzare', 'rifattorizza', 'pulire codice'],
      completion: ' il codice in modo pulito preservando tutte le funzionalità esistenti',
    },
    create: {
      keywords: ['creare', 'crea', 'costruire', 'costruisci'],
      completion: ' un nuovo specialista di bot sovrano per questo repository',
    },
    optimize: {
      keywords: ['ottimizzare', 'ottimizza', 'velocizzare'],
      completion: ' le prestazioni e la latenza di esecuzione',
    },
    document: {
      keywords: ['documentare', 'documenta'],
      completion: ' le interfacce pubbliche e i contratti architetturali',
    },
  },
  ja: {
    review: {
      keywords: ['レビュー', '確認', '検査', '検証'],
      completion: ' 最新のコード変更を確認し、回帰防止境界を検証します',
    },
    test: {
      keywords: ['テスト', '試験'],
      completion: ' すべてのテストスイートを実行し、検証が合格することを確認します',
    },
    export: {
      keywords: ['エクスポート', '出力'],
      completion: ' ボットペルソナバンドルを.zavorth-bot.jsonに書き出します',
    },
    import: {
      keywords: ['インポート', '読み込み'],
      completion: ' ボットペルソナを読み込み、実行分離を構成します',
    },
    fix: {
      keywords: ['修正', '直す', '修復'],
      completion: ' UIレイアウトの問題とトークンの不整合を修正します',
    },
    explain: {
      keywords: ['説明', '解説'],
      completion: ' アーキテクチャ契約とドメイン境界を解説します',
    },
    refactor: {
      keywords: ['リファクタリング', '整理'],
      completion: ' 既存の機能を完全に維持しながらコードをクリーンに整理します',
    },
    create: {
      keywords: ['作成', '構築', '生成'],
      completion: ' このリポジトリ用の新しい主権ボットスペシャリストを構築します',
    },
    optimize: {
      keywords: ['最適化', '高速化'],
      completion: ' アプリケーションの実行パフォーマンスを最適化します',
    },
    document: {
      keywords: ['ドキュメント', '文書化'],
      completion: ' パブリックAPIとアーキテクチャADRを文書化します',
    },
  },
  ru: {
    review: {
      keywords: ['проверить', 'проверь', 'ревью', 'проанализировать'],
      completion: ' последние изменения кода и проверить границы антирегрессии',
    },
    test: {
      keywords: ['протестировать', 'тест', 'протестируй', 'запустить тесты'],
      completion: ' все наборы тестов и убедиться в успешном прохождении проверок',
    },
    export: {
      keywords: ['экспорт', 'экспортировать', 'сохранить персону'],
      completion: ' бандл персоны бота в .zavorth-bot.json',
    },
    import: {
      keywords: ['импорт', 'импортировать', 'загрузить персону'],
      completion: ' персону бота и настроить изоляцию выполнения',
    },
    fix: {
      keywords: ['исправить', 'исправь', 'починить', 'почини'],
      completion: ' проблемы разметки UI и несоответствие дизайн-токенов',
    },
    explain: {
      keywords: ['объяснить', 'объясни', 'разъяснить'],
      completion: ' архитектурные контракты и границы предметной области',
    },
    refactor: {
      keywords: ['рефакторить', 'отрефакторить', 'навести порядок'],
      completion: ' код начисто с сохранением всей существующей функциональности',
    },
    create: {
      keywords: ['создать', 'создай', 'построить'],
      completion: ' нового суверенного бота-специалиста для этого репозитория',
    },
    optimize: {
      keywords: ['оптимизировать', 'оптимизируй', 'ускорить'],
      completion: ' производительность и время отклика выполнения',
    },
    document: {
      keywords: ['документировать', 'описать'],
      completion: ' публичные API и архитектурные контракты',
    },
  },
  zh: {
    review: {
      keywords: ['审查', '检查', '分析', '审阅'],
      completion: ' 最新的代码变更并验证防回归边界',
    },
    test: {
      keywords: ['测试', '运行测试'],
      completion: ' 所有测试套件并确保验证通过',
    },
    export: {
      keywords: ['导出', '备份'],
      completion: ' 机器人角色包至 .zavorth-bot.json',
    },
    import: {
      keywords: ['导入', '加载角色'],
      completion: ' 机器人角色并配置运行隔离',
    },
    fix: {
      keywords: ['修复', '解决', '修补'],
      completion: ' UI布局问题及设计令牌对齐',
    },
    explain: {
      keywords: ['解释', '说明', '阐述'],
      completion: ' 架构契约与领域边界',
    },
    refactor: {
      keywords: ['重构', '整理代码'],
      completion: ' 干净地重构代码并完全保留现有功能',
    },
    create: {
      keywords: ['创建', '构建', '生成'],
      completion: ' 为此代码库构建新的主权专有机器人',
    },
    optimize: {
      keywords: ['优化', '加速'],
      completion: ' 系统的运行性能与交互延迟',
    },
    document: {
      keywords: ['文档', '生成文档'],
      completion: ' 公共接口与架构设计决策记录',
    },
  },
  en: {
    review: {
      keywords: ['review', 'audit', 'inspect', 'check'],
      completion: ' latest code changes and verify anti-regression bounds',
    },
    test: {
      keywords: ['test', 'verify', 'run tests'],
      completion: ' all test suites and ensure verification passes',
    },
    export: {
      keywords: ['export', 'backup', 'dump'],
      completion: ' bot persona bundle to .zavorth-bot.json',
    },
    import: {
      keywords: ['import', 'load persona', 'restore'],
      completion: ' bot persona and configure execution isolation',
    },
    fix: {
      keywords: ['fix', 'repair', 'solve', 'patch'],
      completion: ' UI layout issues and token misalignment',
    },
    explain: {
      keywords: ['explain', 'clarify', 'understand'],
      completion: ' architecture contracts and domain boundaries',
    },
    refactor: {
      keywords: ['refactor', 'clean up', 'restructure'],
      completion: ' code cleanly preserving all existing functionality',
    },
    create: {
      keywords: ['create', 'forge', 'generate', 'build'],
      completion: ' a new sovereign bot specialist for this repository',
    },
    optimize: {
      keywords: ['optimize', 'speed up'],
      completion: ' performance and runtime execution latency',
    },
    document: {
      keywords: ['document', 'doc'],
      completion: ' public API surface and architecture contracts',
    },
  },
};

/**
 * Predicts the most relevant completion based on user prompt and active locale.
 * Checks the user's preferred locale first; then checks distinct keywords across
 * all supported languages (German, Portuguese, Spanish, French, Italian, Japanese,
 * Russian, Chinese, English).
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

  // 1. Check preferred locale first
  const preferredMap = INTENT_DICTIONARIES[preferredLocale];
  if (preferredMap) {
    for (const [intentKey, template] of Object.entries(preferredMap)) {
      for (const keyword of template.keywords) {
        if (lower === keyword || lower === `${keyword} `) {
          return {
            suggestion: template.completion,
            intent: intentKey,
            language: preferredLocale,
            confidence: 0.95,
          };
        }
      }
    }
  }

  // 2. Cross-language intent detection for unique foreign keywords
  for (const [lang, intentMap] of Object.entries(INTENT_DICTIONARIES)) {
    if (lang === preferredLocale) {
      continue;
    }

    for (const [intentKey, template] of Object.entries(intentMap)) {
      for (const keyword of template.keywords) {
        if (lower === keyword || lower === `${keyword} `) {
          return {
            suggestion: template.completion,
            intent: intentKey,
            language: lang,
            confidence: 0.95,
          };
        }
      }
    }
  }

  // 3. Fall back to prefix matching under preferred locale
  if (preferredMap) {
    for (const [intentKey, template] of Object.entries(preferredMap)) {
      for (const keyword of template.keywords) {
        if (lower.startsWith(keyword)) {
          return {
            suggestion: template.completion,
            intent: intentKey,
            language: preferredLocale,
            confidence: 0.85,
          };
        }
      }
    }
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
