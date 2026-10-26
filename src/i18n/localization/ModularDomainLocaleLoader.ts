import type { LocaleDomain } from '../../domain/surface/presentation/wire/CanonicalWireContracts.js';

export interface DomainSliceResult {
  readonly locale: string;
  readonly canonicalTag: string;
  readonly language: string;
  readonly region?: string;
  readonly domain: LocaleDomain;
  readonly entries: Record<string, string>;
  readonly count: number;
}

export interface ModularDomainLocaleLoaderOptions {
  readonly defaultLocale?: string;
}

export class ModularDomainLocaleLoader {
  private readonly defaultLocale: string;
  private readonly sliceCache = new Map<string, Record<string, string>>();

  private static readonly DOMAIN_SECTION_MAPPING: Record<LocaleDomain, readonly string[]> = {
    chat: ['chat', 'common', 'app'],
    workbench: ['files', 'kanban', 'terminal', 'git', 'mnemos'],
    governance: ['governance', 'approvals', 'security', 'audit'],
    sparks: ['sparks', 'bots', 'roster', 'swarm'],
    capabilities: ['capabilities', 'tools', 'plugins', 'mcp'],
    settings: ['settings', 'providers', 'channels', 'radar', 'tokenomics'],
  };

  private static readonly CURATED_DOMAIN_SLICES: Record<string, Partial<Record<LocaleDomain, Record<string, string>>>> = {
    en: {
      chat: {
        'chat.placeholder': 'Ask Zavorth anything or assign a coding mission...',
        'chat.send': 'Send',
        'chat.stop': 'Stop',
        'chat.tokens': 'tokens',
        'chat.reasoning': 'Thinking Process',
        'chat.reasoningSummary': 'Step-by-step reasoning tokens',
        'chat.empty': 'No messages yet. Send a prompt or mention @spark to begin.',
        'common.save': 'Save',
        'common.cancel': 'Cancel',
      },
      sparks: {
        'sparks.hangarTitle': 'Zavorth Sparks Hangar',
        'sparks.hangarSubtitle': 'Autonomous Specialists & Collaborative Swarm Mesh',
        'sparks.activeSparks': 'Active Sparks',
        'sparks.swarmStatus': 'Swarm Status',
        'sparks.meshHealth': 'Mesh Health',
        'sparks.createSpark': 'Create Spark',
        'sparks.roleLabel': 'Role & Specialty',
        'sparks.isolationDirect': 'Direct Execution',
        'sparks.isolationSandbox': 'Sandbox Protected',
        'sparks.swarmActive': 'Swarm Mesh Active',
        'sparks.isolatedMode': 'Isolated Mode',
      },
      governance: {
        'governance.title': 'Autonomous Governance & Trust Fabric',
        'governance.approvals': 'Pending Approvals',
        'governance.auditLedger': 'Cryptographic Audit Ledger',
        'governance.trustLoop': 'Golden Control Trust Loop',
        'governance.failClosed': 'Fail-Closed Safety Active',
      },
      capabilities: {
        'capabilities.title': 'Bento Capability Hub',
        'capabilities.tierCore': 'Core Engine',
        'capabilities.tierStandard': 'Standard Tools',
        'capabilities.tierElevated': 'Elevated Permissions',
        'capabilities.tierDangerous': 'Dangerous Action (Requires Approval)',
      },
      settings: {
        'settings.title': 'Settings & AI Gateways',
        'settings.latencyRadar': 'Provider Latency Radar',
        'settings.modelFolders': 'Declarative Model Folders',
        'settings.pingOptimal': 'Optimal Latency (<150ms)',
        'settings.pingDegraded': 'Degraded Latency (>1000ms)',
      },
      workbench: {
        'workbench.title': 'Developer Workbench',
        'workbench.files': 'Project File Explorer',
        'workbench.terminal': 'Pty Terminal Session',
        'workbench.git': 'Git Worktree & Commits',
      },
    },
    pt: {
      chat: {
        'chat.placeholder': 'Pergunte ao Zavorth ou atribua uma missão de código...',
        'chat.send': 'Enviar',
        'chat.stop': 'Parar',
        'chat.tokens': 'tokens',
        'chat.reasoning': 'Processo de Raciocínio',
        'chat.reasoningSummary': 'Tokens de raciocínio passo a passo',
        'chat.empty': 'Nenhuma mensagem ainda. Envie um prompt ou mencione @spark para começar.',
        'common.save': 'Salvar',
        'common.cancel': 'Cancelar',
      },
      sparks: {
        'sparks.hangarTitle': 'Hangar de Sparks do Zavorth',
        'sparks.hangarSubtitle': 'Especialistas Autônomos e Malha de Enxame Colaborativo',
        'sparks.activeSparks': 'Sparks Ativos',
        'sparks.swarmStatus': 'Status do Enxame',
        'sparks.meshHealth': 'Saúde da Malha',
        'sparks.createSpark': 'Criar Spark',
        'sparks.roleLabel': 'Função e Especialidade',
        'sparks.isolationDirect': 'Execução Direta',
        'sparks.isolationSandbox': 'Protegido em Sandbox',
        'sparks.swarmActive': 'Enxame Ativo',
        'sparks.isolatedMode': 'Modo Isolado',
      },
      governance: {
        'governance.title': 'Governança Autônoma e Tecido de Confiança',
        'governance.approvals': 'Aprovações Pendentes',
        'governance.auditLedger': 'Livro de Auditoria Criptográfica',
        'governance.trustLoop': 'Circuito de Confiança Golden Control',
        'governance.failClosed': 'Segurança Fail-Closed Ativa',
      },
      capabilities: {
        'capabilities.title': 'Hub Bento de Capacidades',
        'capabilities.tierCore': 'Núcleo Central',
        'capabilities.tierStandard': 'Ferramentas Padrão',
        'capabilities.tierElevated': 'Permissões Elevadas',
        'capabilities.tierDangerous': 'Ação Perigosa (Requer Aprovação)',
      },
      settings: {
        'settings.title': 'Configurações e Gateways de IA',
        'settings.latencyRadar': 'Radar de Latência de Provedores',
        'settings.modelFolders': 'Pastas Declarativas de Modelos',
        'settings.pingOptimal': 'Latência Ótima (<150ms)',
        'settings.pingDegraded': 'Latência Degradada (>1000ms)',
      },
      workbench: {
        'workbench.title': 'Bancada do Desenvolvedor',
        'workbench.files': 'Explorador de Arquivos',
        'workbench.terminal': 'Sessão de Terminal Pty',
        'workbench.git': 'Worktree e Commits Git',
      },
    },
    es: {
      chat: {
        'chat.placeholder': 'Pregunta a Zavorth cualquier cosa o asigna una misión...',
        'chat.send': 'Enviar',
        'chat.stop': 'Detener',
        'chat.tokens': 'tokens',
        'chat.reasoning': 'Proceso de Razonamiento',
      },
      sparks: {
        'sparks.hangarTitle': 'Hangar de Sparks de Zavorth',
        'sparks.activeSparks': 'Sparks Activos',
        'sparks.swarmActive': 'Enjambre Activo',
      },
    },
    de: {
      chat: {
        'chat.placeholder': 'Frage Zavorth etwas oder weise eine Mission zu...',
        'chat.send': 'Senden',
        'chat.stop': 'Stoppen',
      },
      sparks: {
        'sparks.hangarTitle': 'Zavorth Sparks Hangar',
        'sparks.swarmActive': 'Schwarm Aktiv',
      },
    },
    fr: {
      chat: {
        'chat.placeholder': 'Demandez à Zavorth ou assignez une mission de code...',
        'chat.send': 'Envoyer',
        'chat.stop': 'Arrêter',
      },
      sparks: {
        'sparks.hangarTitle': 'Hangar de Sparks Zavorth',
        'sparks.swarmActive': 'Essaim Actif',
      },
    },
    ja: {
      chat: {
        'chat.placeholder': 'Zavorthに質問するか、ミッションを割り当てます...',
        'chat.send': '送信',
        'chat.stop': '停止',
      },
      sparks: {
        'sparks.hangarTitle': 'Zavorth スパーク格納庫',
        'sparks.swarmActive': 'スワームアクティブ',
      },
    },
    zh: {
      chat: {
        'chat.placeholder': '向 Zavorth 提问或分配编程任务...',
        'chat.send': '发送',
        'chat.stop': '停止',
      },
      sparks: {
        'sparks.hangarTitle': 'Zavorth 火花机库',
        'sparks.swarmActive': '集群活跃',
      },
    },
  };

  public constructor(options?: ModularDomainLocaleLoaderOptions) {
    this.defaultLocale = options?.defaultLocale ?? 'en';
  }

  public canonicalizeLocaleTag(rawLocale: string): {
    readonly baseName: string;
    readonly language: string;
    readonly region?: string;
  } {
    const trimmed = String(rawLocale || '').trim() || this.defaultLocale;
    try {
      const parsed = new Intl.Locale(trimmed);
      return {
        baseName: parsed.baseName,
        language: parsed.language.toLowerCase(),
        region: parsed.region ? parsed.region.toUpperCase() : undefined,
      };
    } catch {
      const sanitized = trimmed.toLowerCase().replace(/_/g, '-');
      const parts = sanitized.split('-');
      return {
        baseName: sanitized,
        language: parts[0] || 'en',
        region: parts[1] ? parts[1].toUpperCase() : undefined,
      };
    }
  }

  public loadSlice(locale: string, domain: LocaleDomain): DomainSliceResult {
    const canonical = this.canonicalizeLocaleTag(locale);
    const cacheKey = `${canonical.baseName}:${domain}`;

    if (this.sliceCache.has(cacheKey)) {
      const cached = this.sliceCache.get(cacheKey)!;
      return {
        locale,
        canonicalTag: canonical.baseName,
        language: canonical.language,
        region: canonical.region,
        domain,
        entries: cached,
        count: Object.keys(cached).length,
      };
    }

    // 1. Start with English base slice for total fallback guarantee
    const enSlice = ModularDomainLocaleLoader.CURATED_DOMAIN_SLICES.en?.[domain] ?? {};
    const merged: Record<string, string> = { ...enSlice };

    // 2. Cascade base language if available (e.g. 'pt' when requested 'pt-BR')
    const baseLangSlice = ModularDomainLocaleLoader.CURATED_DOMAIN_SLICES[canonical.language]?.[domain];
    if (baseLangSlice) {
      Object.assign(merged, baseLangSlice);
    }

    // 3. Exact locale override if registered (e.g. 'pt-BR')
    const exactSlice = ModularDomainLocaleLoader.CURATED_DOMAIN_SLICES[canonical.baseName]?.[domain];
    if (exactSlice) {
      Object.assign(merged, exactSlice);
    }

    this.sliceCache.set(cacheKey, merged);

    return {
      locale,
      canonicalTag: canonical.baseName,
      language: canonical.language,
      region: canonical.region,
      domain,
      entries: merged,
      count: Object.keys(merged).length,
    };
  }

  public getSupportedDomains(): readonly LocaleDomain[] {
    return ['chat', 'workbench', 'governance', 'sparks', 'capabilities', 'settings'] as const;
  }

  public clearCache(): void {
    this.sliceCache.clear();
  }
}
