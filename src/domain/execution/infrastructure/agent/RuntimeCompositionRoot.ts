/**
 * Runtime composition root.
 *
 * ONE canonical LLM runtime per process, shared by every surface: CLI, web
 * app, ACP, channels, bootstrap composition, agents and the compatibility
 * facade. Surfaces and services receive the runtime from here; none of them
 * may construct a competing one. Provider, model and route stay late-bound —
 * the root pins no provider.
 *
 * Legitimate exceptions that keep their own pinned engine (audited): factories
 * building per-provider harnesses (`LiveUserProviderHarness`,
 * `KillerMissionExecuteService`) and wrapper services with an explicit
 * provider pin (`ZavorthLlmRuntimeService`, `ZavorthToolRuntimeService`,
 * `SkillCuratorPlaneService`, `ZavorthCliLiveNamespaces`).
 */

import { AgentLLMRuntime, type AgentLLMRuntimeOptions } from './AgentLLMRuntime.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { registerClaudeAgentSdkPlugin } from '../../../providers/infrastructure/plugin/ClaudeAgentSdkProviderPlugin.js';
import { SessionEventJournal, getSharedSessionEventJournal, resetSharedSessionEventJournal } from '../sessions/SessionEventJournal.js';
import { SessionEventLogMirror, getSharedSessionEventLogMirror, resetSharedSessionEventLogMirror } from '../sessions/SessionEventLogMirror.js';
import { SessionForkService } from '../sessions/SessionForkService.js';
import { SessionJournalProjection } from '../sessions/SessionJournalProjection.js';
import { SessionJournalDiagnosticsAdapter } from '../sessions/SessionJournalDiagnosticsAdapter.js';
import { bindSessionForkRuntime } from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';
import { SessionTokenMeter } from '../sessions/SessionTokenMeter.js';
import {
  ModelPricingSubsystem,
  getSharedModelPricingSubsystem,
} from '../../../governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.js';
import { ModelPricingSubsystemPricingAdapter } from '../../../governance/infrastructure/self-modification/subsystems/ModelPricingSubsystemPricingAdapter.js';
import { bindTokenPricingPort } from '../../../governance/pricing/TokenPricingRuntime.js';
import type { TokenPricingPort } from '../../../governance/pricing/TokenPricingPort.js';
import { ZavorthSessionEventJournalStore } from '../sessions/ZavorthSessionEventJournalStore.js';
import { ZavorthSessionForkEngine } from '../sessions/ZavorthSessionForkEngine.js';
import { bindPtcRuntimePorts } from '../ptc/PtcRuntimePorts.js';
import type { CanonicalModelRuntime } from '../../../../contracts/runtime/model/index.js';
import { CORE_SUBSYSTEM_PLUGIN_IDS } from '../../../ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { resolveKernelManagedService } from '../../../ecosystem/plugins/KernelServiceResolver.js';

export type RuntimeCompositionDiagnostics = {
  surface: string;
  engineInstanceId: string;
  facadeEngineInstanceId: string;
  canonicalContractVersion: string;
  facadeLegacyAdaptersEnabled: boolean;
};

export class RuntimeCompositionRoot {
  private static instance: RuntimeCompositionRoot | null = null;

  private readonly engine: LlmRuntimeService;
  private readonly facade: AgentLLMRuntime;
  private readonly sessionEventJournal: SessionEventJournal;
  private readonly sessionEventLogMirror: SessionEventLogMirror;
  private readonly sessionJournalProjection: SessionJournalProjection;
  private readonly sessionJournalDiagnostics: SessionJournalDiagnosticsAdapter;
  private readonly sessionForkService: SessionForkService;
  private readonly sessionTokenMeter: SessionTokenMeter;
  private readonly modelPricingSubsystem: ModelPricingSubsystem;
  private readonly tokenPricingPort: TokenPricingPort;
  private readonly sessionForkEngine: ZavorthSessionForkEngine;

  private constructor(private readonly surface: string) {
    // Bespoke transports (Claude Agent SDK) join the canonical runtime
    // through the provider plugin seam, not through core special cases.
    registerClaudeAgentSdkPlugin();
    // The append-only session journal mirrors the session lifecycle once per
    // process; the underlying persistence services stay untouched.
    this.sessionEventJournal = getSharedSessionEventJournal();
    this.sessionJournalProjection = new SessionJournalProjection(this.sessionEventJournal);
    this.sessionEventLogMirror = getSharedSessionEventLogMirror();
    this.sessionJournalDiagnostics = new SessionJournalDiagnosticsAdapter(
      this.sessionEventLogMirror,
      this.sessionEventJournal,
    );
    // Governed pricing overrides win over the model catalog. Every consumer
    // in this process resolves the same pricing port.
    this.modelPricingSubsystem = getSharedModelPricingSubsystem();
    this.tokenPricingPort = new ModelPricingSubsystemPricingAdapter(this.modelPricingSubsystem);
    bindTokenPricingPort(this.tokenPricingPort);
    this.sessionTokenMeter = new SessionTokenMeter({
      journal: this.sessionEventJournal,
      pricing: this.tokenPricingPort,
      usageProjection: this.sessionJournalProjection,
    });
    this.engine = new LlmRuntimeService(undefined, { tokenMeter: this.sessionTokenMeter });
    // PTC audit flows into the same session journal.
    bindPtcRuntimePorts({ eventLog: this.sessionEventJournal });
    // The facade wraps the SAME engine instance — one execution path per
    // process for every consumer shape (canonical contract or legacy facade).
    this.facade = new AgentLLMRuntime({ llmRuntimeService: this.engine });
    // Branching has a single owner: the journal decides the cut and the
    // lineage; every surface forks through this service.
    this.sessionForkService = new SessionForkService(
      this.sessionEventJournal,
      this.sessionJournalProjection,
    );
    bindSessionForkRuntime(this.sessionForkService);
    // The previously unwired fork engine is adopted through its own store
    // port, backed by the same event journal.
    this.sessionForkEngine = new ZavorthSessionForkEngine(
      new ZavorthSessionEventJournalStore({
        journal: this.sessionEventJournal,
        projection: this.sessionJournalProjection,
        forkOwner: this.sessionForkService,
      }),
    );
  }

  public static getInstance(surface = 'process'): RuntimeCompositionRoot {
    if (!RuntimeCompositionRoot.instance) {
      RuntimeCompositionRoot.instance = new RuntimeCompositionRoot(surface);
    }
    return RuntimeCompositionRoot.instance;
  }

  public static resetForTests(): void {
    RuntimeCompositionRoot.instance = null;
    resetSharedSessionEventLogMirror();
    resetSharedSessionEventJournal();
    bindSessionForkRuntime(null);
    bindTokenPricingPort(null);
  }

  /** The canonical engine every surface of this process must consume. */
  public getLlmRuntimeService(): LlmRuntimeService {
    return resolveKernelManagedService({
      pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
      serviceKey: 'llm.runtime',
      fallback: this.engine,
    });
  }

  /** The same engine behind the narrow canonical contract. */
  public getCanonicalModelRuntime(): CanonicalModelRuntime {
    return this.getLlmRuntimeService();
  }

  /** Compatibility facade over the shared engine (legacy consumer shape). */
  public getAgentLLMRuntime(): AgentLLMRuntime {
    return this.facade;
  }

  /**
   * A facade variant (e.g. with an injected plugin registry) that still runs
   * on the shared engine — never a second runtime.
   */
  public createAgentLLMRuntime(
    options: Omit<AgentLLMRuntimeOptions, 'llmRuntimeService'> = {},
  ): AgentLLMRuntime {
    return new AgentLLMRuntime({ ...options, llmRuntimeService: this.engine });
  }

  /** The append-only session journal (fork, replay, token and PTC events). */
  public getSessionEventJournal(): SessionEventJournal {
    return resolveKernelManagedService({
      pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.sessions,
      serviceKey: 'sessions.journal',
      fallback: this.sessionEventJournal,
    });
  }

  /** The mirror that keeps the journal in sync with session persistence. */
  public getSessionEventLogMirror(): SessionEventLogMirror {
    return this.sessionEventLogMirror;
  }

  /** The projection between the session record and the event journal. */
  public getSessionJournalProjection(): SessionJournalProjection {
    return this.sessionJournalProjection;
  }

  /** Operator-facing health and spend of the session journal. */
  public getSessionDiagnostics(): SessionJournalDiagnosticsAdapter {
    return this.sessionJournalDiagnostics;
  }

  /** The single owner of session branching. */
  public getSessionForkService(): SessionForkService {
    return this.sessionForkService;
  }

  /** The adopted cross-surface fork engine, running over the event journal. */
  public getSessionForkEngine(): ZavorthSessionForkEngine {
    return this.sessionForkEngine;
  }

  /** Per-session token meter, auditing turns into the event journal. */
  public getTokenMeter(): SessionTokenMeter {
    return this.sessionTokenMeter;
  }

  /** The governed token-pricing source of this process. */
  public getTokenPricingPort(): TokenPricingPort {
    return this.tokenPricingPort;
  }

  /** Diagnostics: which runtime (and which facade engine) this process uses. */
  public describeRuntime(): RuntimeCompositionDiagnostics {
    return {
      surface: this.surface,
      engineInstanceId: this.engine.instanceId,
      facadeEngineInstanceId: this.facade.describeEngine().engineInstanceId,
      canonicalContractVersion: this.engine.contractVersion,
      facadeLegacyAdaptersEnabled: this.facade.describeEngine().legacyAdaptersEnabled,
    };
  }
}

/** Process-wide accessor for the single canonical runtime composition. */
export function getRuntimeCompositionRoot(surface = 'process'): RuntimeCompositionRoot {
  return RuntimeCompositionRoot.getInstance(surface);
}
