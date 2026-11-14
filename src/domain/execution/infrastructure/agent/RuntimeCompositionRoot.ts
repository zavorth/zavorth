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
import { SessionEventLogMirror, SessionEventLogService } from '../sessions/SessionEventLogService.js';
import { SessionTokenMeter } from '../sessions/SessionTokenMeter.js';
import { ZavorthSessionEventLogStore } from '../sessions/ZavorthSessionEventLogStore.js';
import { ZavorthSessionForkEngine } from '../sessions/ZavorthSessionForkEngine.js';
import { bindPtcRuntimePorts } from '../ptc/PtcRuntimePorts.js';
import type { CanonicalModelRuntime } from '../../../../contracts/runtime/model/index.js';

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
  private readonly sessionEventLog: SessionEventLogService;
  private readonly sessionEventLogMirror: SessionEventLogMirror;
  private readonly sessionTokenMeter: SessionTokenMeter;
  private readonly sessionForkEngine: ZavorthSessionForkEngine;

  private constructor(private readonly surface: string) {
    // Bespoke transports (Claude Agent SDK) join the canonical runtime
    // through the provider plugin seam, not through core special cases.
    registerClaudeAgentSdkPlugin();
    // The append-only session event log mirrors the session lifecycle once
    // per process; the underlying persistence services stay untouched.
    this.sessionEventLog = new SessionEventLogService();
    this.sessionEventLogMirror = new SessionEventLogMirror(this.sessionEventLog);
    this.sessionEventLogMirror.attach();
    this.sessionTokenMeter = new SessionTokenMeter(this.sessionEventLog);
    this.engine = new LlmRuntimeService(undefined, { tokenMeter: this.sessionTokenMeter });
    // PTC audit flows into the same session event log.
    bindPtcRuntimePorts({ eventLog: this.sessionEventLog });
    // The facade wraps the SAME engine instance — one execution path per
    // process for every consumer shape (canonical contract or legacy facade).
    this.facade = new AgentLLMRuntime({ llmRuntimeService: this.engine });
    // The previously unwired fork engine is adopted through its own store
    // port, backed by the same event log.
    this.sessionForkEngine = new ZavorthSessionForkEngine(new ZavorthSessionEventLogStore(this.sessionEventLog));
  }

  public static getInstance(surface = 'process'): RuntimeCompositionRoot {
    if (!RuntimeCompositionRoot.instance) {
      RuntimeCompositionRoot.instance = new RuntimeCompositionRoot(surface);
    }
    return RuntimeCompositionRoot.instance;
  }

  public static resetForTests(): void {
    RuntimeCompositionRoot.instance = null;
  }

  /** The canonical engine every surface of this process must consume. */
  public getLlmRuntimeService(): LlmRuntimeService {
    return this.engine;
  }

  /** The same engine behind the narrow canonical contract. */
  public getCanonicalModelRuntime(): CanonicalModelRuntime {
    return this.engine;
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

  /** The append-only session event log (fork, replay, token events). */
  public getSessionEventLog(): SessionEventLogService {
    return this.sessionEventLog;
  }

  /** The adopted cross-surface fork engine, running over the event log. */
  public getSessionForkEngine(): ZavorthSessionForkEngine {
    return this.sessionForkEngine;
  }

  /** Per-session token meter, auditing turns into the event log. */
  public getTokenMeter(): SessionTokenMeter {
    return this.sessionTokenMeter;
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
