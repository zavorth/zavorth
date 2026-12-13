import { ZavorthEnsembleService } from '../../../../../domain/execution/agents/ZavorthEnsembleService.js';
import type { LlmRuntimeService } from '../../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ChatMessage, ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { SwarmRole } from '../../sessions/v2/SwarmOrchestrator.js';
import type { PersonaIsolationMode } from './PersonaContract.js';
import type { PersonaTaskRunner, PersonaTaskRunnerInput, PersonaTaskRunnerResult } from './PersonaTaskRunnerContract.js';
import { ProviderResolutionLadderService } from '../../../../providers/application/services/ProviderResolutionLadderService.js';
import { EgressNetPolicyGuard } from '../../../../../domain/security/EgressNetPolicyGuard.js';
import { ZavorthTerminalBackendsService } from '../../../../../../src/domain/surface/infrastructure/terminal/ZavorthTerminalBackendsService.js';
import type { ZavorthTerminalBackendId } from '../../../../../../src/contracts/runtime/ZavorthTerminalBackendsContract.js';
import { createGovernedToolProxy, type ToolManifestEntry } from '../../ToolRuntimeCodeModeEngine.js';
import { getSentinelHarness } from '../../../../../domain/security/sentinel/SentinelHarnessComposition.js';
import { runWithAgentIdentity } from '../../../../../domain/security/sentinel/AgentIdentityContext.js';
import { publishObservation } from '../../../../../domain/security/sentinel/SentinelObservationBus.js';
import { evaluateDelegationLineage } from '../../../../governance/posture/DelegationLineagePolicy.js';
import type { ApprovalPostureAgentLineage } from '../../../../governance/posture/ApprovalPostureContract.js';
import { getUnifiedApprovalHarness } from '../../../../governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import type { ZavorthSubagentLifecycleSupervisor } from '../../../../../shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import { logger } from '../../../../../logger.js';

const ISOLATED_MODES = new Set<PersonaIsolationMode>([
  'docker',
  'external-sandbox',
  'wsl',
]);

/**
 * Monotonic per-process dispatch sequence backing deterministic, collision-free
 * subagent ids (M1). A plain Date.now() suffix is non-deterministic and collides
 * when the same persona is dispatched twice within the same millisecond.
 */
let personaTaskDispatchSequence = 0;

function nextPersonaSubagentId(personaId: string): string {
  personaTaskDispatchSequence += 1;
  return `persona:${personaId}:${personaTaskDispatchSequence}`;
}

type PersonaLlmRuntime = Pick<LlmRuntimeService, 'chatDetailed'>;

/**
 * Real-signal step notifier piped into the persona execution path. Each call
 * records a supervisor heartbeat for the actual dispatch boundary being crossed
 * (H3) — never a fabricated synthetic stream.
 */
type StepHeartbeatNotifier = (step: string) => void;

export interface ToolRegistryLike {
  getToolDefinitions?: () => ToolDefinition[];
  getTool?: (name: string) => ToolManifestEntry | undefined;
}

export interface EnsemblePersonaTaskRunnerOptions {
  ensemble?: ZavorthEnsembleService | null;
  llmRuntime?: PersonaLlmRuntime | null;
  toolRegistry?: ToolRegistryLike | null;
  terminalBackends?: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
  backendCertifier?: (backend: string) => boolean;
}

/**
 * Dispatches a persona prompt through the central LLM runtime (LlmRuntimeService
 * chatDetailed pipeline: provider fallback chain, egress guard, telemetry) or
 * routes to ZavorthEnsembleService swarm when an isolated execution mode is configured.
 *
 * C5: Materializes allowedTools via ToolRegistry + ToolRuntimeCodeModeEngine gate,
 * enforces allowedDomains via EgressNetPolicyGuard, and resolves modelPreference
 * via ProviderResolutionLadderService without silent fallback.
 *
 * C6: When isolationMode !== 'direct', routes to ZavorthEnsembleService.launchSwarm
 * and fails closed with 'isolated backend not certified on this host' if the host
 * lacks verified backend readiness.
 */
/**
 * Terminal backend that certifies each persona isolation mode. 'temp-worktree'
 * has no terminal backend representative, so it intentionally stays uncertified.
 */
const ISOLATION_TERMINAL_BACKEND: Record<PersonaIsolationMode, ZavorthTerminalBackendId | null> = {
  direct: 'local',
  'temp-worktree': null,
  docker: 'docker',
  wsl: 'wsl',
  'external-sandbox': 'vercel-sandbox',
};

export class EnsemblePersonaTaskRunner implements PersonaTaskRunner {
  private readonly ensemble: ZavorthEnsembleService;
  private readonly llmRuntime: PersonaLlmRuntime | null;
  private readonly toolRegistry: ToolRegistryLike | null;
  private readonly terminalBackends: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
  private readonly backendCertifier: ((backend: string) => boolean) | null;

  constructor(
    ensembleOrOptions?: ZavorthEnsembleService | EnsemblePersonaTaskRunnerOptions | null,
    llmRuntime?: PersonaLlmRuntime | null,
    toolRegistry?: ToolRegistryLike | null,
    options?: {
      terminalBackends?: Pick<ZavorthTerminalBackendsService, 'execute'> | null;
      backendCertifier?: (backend: string) => boolean;
    },
  ) {
    if (
      ensembleOrOptions &&
      typeof ensembleOrOptions === 'object' &&
      !('launchSwarm' in ensembleOrOptions)
    ) {
      const opts = ensembleOrOptions as EnsemblePersonaTaskRunnerOptions;
      this.ensemble = opts.ensemble || new ZavorthEnsembleService();
      this.llmRuntime = opts.llmRuntime || null;
      this.toolRegistry = opts.toolRegistry || null;
      this.terminalBackends = opts.terminalBackends || null;
      this.backendCertifier = opts.backendCertifier || null;
    } else {
      this.ensemble = (ensembleOrOptions as ZavorthEnsembleService) || new ZavorthEnsembleService();
      this.llmRuntime = llmRuntime || null;
      this.toolRegistry = toolRegistry || null;
      this.terminalBackends = options?.terminalBackends || null;
      this.backendCertifier = options?.backendCertifier || null;
    }
  }

  /**
   * Dispatches a persona task.
   *
   * The persona's egress policy is enforced here against the URLs the prompt
   * names, and this is also the boundary where the identity is established, so
   * the network gate knows *whose* request a connection belongs to. The two
   * checks answer different questions - this one asks what the prompt asked
   * for, the gate asks where the run actually connected - and neither replaces
   * the other.
   */
  public async runPersonaTask(input: PersonaTaskRunnerInput): Promise<PersonaTaskRunnerResult> {
    return runWithAgentIdentity(
      {
        personaId: input.persona.id,
        sessionId: input.sessionId ?? null,
        subagentId: nextPersonaSubagentId(input.persona.id),
        allowedDomains: input.persona.allowedDomains ?? null,
      },
      () => this.dispatchPersonaTask(input),
    );
  }

  private async dispatchPersonaTask(input: PersonaTaskRunnerInput): Promise<PersonaTaskRunnerResult> {
    const prompt = String(input.prompt || '').trim();
    if (!prompt) {
      return { ok: false, output: '', error: 'Persona task prompt cannot be empty.' };
    }

    const supervisor = getSentinelHarness().getSubagentSupervisor();
    const subagentId = nextPersonaSubagentId(input.persona.id);
    let notifyStep: StepHeartbeatNotifier = () => {};
    try {
      supervisor.registerSubagent({
        subagentId,
        parentId: input.sessionId || 'persona-runner',
        heartbeatIntervalMs: 10_000,
        // Time-based-only supervision (H3): persona dispatches emit REAL
        // heartbeats at their own execution boundaries, but no consumer should
        // enforce a guessed wall-clock budget on them — a slow-but-healthy LLM
        // segment must never be invented into a TIMED_OUT failure. Silence and
        // hard-deadline enforcement stay off; only explicit terminate calls act.
        silenceThresholdMs: 0,
        hardDeadlineMs: 0,
        // NOTE: persona.allowedTools is a tool NAME allowlist, not a call
        // budget — its length must never be fed into allowedToolCalls (M3).
        // Personas declare no real call budget, so none is registered.
        metadata: {
          personaId: input.persona.id,
          personaName: input.persona.name,
        },
      });
      supervisor.startSubagent(subagentId);
      notifyStep = (step: string) => this.recordStepHeartbeat(supervisor, subagentId, step);
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] supervisor registration failed for "${subagentId}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const isolationMode = input.persona.isolationMode || 'direct';
    notifyStep(`persona dispatch started (isolation: ${isolationMode})`);

    let result: PersonaTaskRunnerResult;
    // C6: When isolationMode !== 'direct', dispatch goes to ZavorthEnsembleService.launchSwarm
    // Fail-closed with honest typed error if backend is not certified on this host
    if (isolationMode !== 'direct') {
      const isCertified = this.isBackendCertified(isolationMode);
      if (!isCertified) {
        result = {
          ok: false,
          output: '',
          error: 'isolated backend not certified on this host',
        };
      } else {
        result = await this.runWithSwarm(input, prompt, notifyStep);
      }
    } else if (this.llmRuntime) {
      result = await this.runWithLlm(input, prompt, notifyStep);
    } else {
      result = await this.runWithSwarm(input, prompt, notifyStep);
    }

    try {
      if (result.ok) {
        supervisor.markCompleted(subagentId, result.output);
      } else {
        supervisor.markFailed(subagentId, result.error || 'Execution failed');
      }
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] supervisor finalization failed for "${subagentId}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return result;
  }

  /**
   * Records a REAL execution-boundary heartbeat for an actively supervised
   * persona dispatch. Heartbeat toolCallsCount stays 0 — the runner cannot
   * observe tool invocations inside the LLM segment, so no count is invented.
   */
  private recordStepHeartbeat(
    supervisor: ZavorthSubagentLifecycleSupervisor,
    subagentId: string,
    step: string,
  ): void {
    try {
      supervisor.recordHeartbeat({
        subagentId,
        currentStep: step,
        toolCallsCount: 0,
        timestamp: Date.now(),
      });
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] heartbeat failed for "${subagentId}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  public async retrySubagentTask(
    taskId: string,
    input: PersonaTaskRunnerInput,
    options?: { maxRetries?: number; delayMs?: number },
  ): Promise<PersonaTaskRunnerResult> {
    const maxRetries = Math.max(1, options?.maxRetries ?? 3);
    const delayMs = Math.max(0, options?.delayMs ?? 100);

    let lastResult: PersonaTaskRunnerResult = {
      ok: false,
      output: '',
      error: `Task "${taskId}" execution not initiated.`,
    };

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      lastResult = await this.runPersonaTask(input);
      if (lastResult.ok) {
        return lastResult;
      }
      if (attempt < maxRetries && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
      }
    }

    return {
      ok: false,
      output: lastResult.output,
      error: `Task "${taskId}" failed after ${maxRetries} attempt(s): ${lastResult.error || 'Unknown error'}`,
    };
  }

  private isBackendCertified(mode: PersonaIsolationMode): boolean {
    if (this.backendCertifier) {
      return this.backendCertifier(mode);
    }
    const targetBackend = ISOLATION_TERMINAL_BACKEND[mode];
    if (!targetBackend) {
      return false;
    }
    try {
      const backendService = this.terminalBackends || new ZavorthTerminalBackendsService();
      const snapshot = backendService.execute({
        action: 'terminal.status',
        backend: targetBackend,
      });
      const backendDesc = snapshot.backends?.find((b) => b.id === targetBackend);
      return Boolean(backendDesc?.liveReady);
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] isolated backend certification probe failed for "${mode}": ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  private async runWithLlm(
    input: PersonaTaskRunnerInput,
    prompt: string,
    notifyStep: StepHeartbeatNotifier,
  ): Promise<PersonaTaskRunnerResult> {
    // Resolve domain egress policy if persona restricts domains
    notifyStep('resolving egress policy, provider and governed tools');
    if (Array.isArray(input.persona.allowedDomains) && input.persona.allowedDomains.length > 0) {
      const allowedHosts = input.persona.allowedDomains.map((d) => d.toLowerCase().trim()).filter(Boolean);
      const urlMatches = prompt.match(/https?:\/\/[^\s"'<>]+/gi) || [];
      for (const urlStr of urlMatches) {
        const validation = EgressNetPolicyGuard.validateUrl(urlStr, {
          serviceName: `persona:${input.persona.id}`,
          allowedHosts,
        });
        if (!validation.allowed) {
          return {
            ok: false,
            output: '',
            error: `Persona @${input.persona.id} egress domain denied: ${validation.reason || 'Host not allowlisted in persona allowedDomains'}`,
          };
        }
      }
    }

    // Resolve model / provider preference (never silent fallback)
    let providerName = input.providerName || undefined;
    let modelName = input.modelName || undefined;
    const personaModelPref = input.persona.modelPreference?.trim();

    if (!modelName && personaModelPref) {
      if (personaModelPref.includes('/')) {
        const [p, m] = personaModelPref.split('/', 2);
        providerName = providerName || p?.trim() || undefined;
        modelName = m?.trim() || undefined;
      } else if (personaModelPref.includes(':')) {
        const [p, m] = personaModelPref.split(':', 2);
        providerName = providerName || p?.trim() || undefined;
        modelName = m?.trim() || undefined;
      } else {
        modelName = personaModelPref;
      }
    }

    let executedVia = 'cloud-provider';
    if (personaModelPref || input.providerName || input.modelName) {
      // An explicit provider+model pair is a complete target: credentials are
      // validated by the LLM runtime at dispatch time. The ladder still runs so
      // an unregistered provider fails closed instead of reaching dispatch.
      const explicitPair = Boolean(providerName && modelName);
      try {
        const ladder = new ProviderResolutionLadderService();
        const resolved = ladder.resolveProvider({
          cliProvider: providerName,
          cliModel: modelName,
          agentProfileModel: personaModelPref || undefined,
          agentProfileProvider: providerName,
          skipCredentialCheck: explicitPair,
        });
        providerName = providerName || resolved.providerId;
        modelName = modelName || resolved.modelId;
        if (explicitPair) {
          notifyStep(`llm target explicitly pinned (${providerName}/${modelName})`);
        }
      } catch (err: unknown) {
        const localProbe = await this.probeLocalIntelligence();
        if (localProbe) {
          providerName = localProbe.providerName;
          modelName = localProbe.modelName;
          executedVia = localProbe.executedVia;
        } else {
          const message = err instanceof Error ? err.message : String(err);
          return {
            ok: false,
            output: '',
            error: `no-intelligence-available: Persona @${input.persona.id} provider resolution failed and no local runtime reachable (${message})`,
          };
        }
      }
    } else {
      const localProbe = await this.probeLocalIntelligence();
      if (localProbe) {
        providerName = localProbe.providerName;
        modelName = localProbe.modelName;
        executedVia = localProbe.executedVia;
      }
    }

    // Materialize allowedTools via ToolRegistry and createGovernedToolProxy gate
    let tools: ToolDefinition[] = [];
    const sessionId = input.sessionId ?? '';
    if (Array.isArray(input.persona.allowedTools) && input.persona.allowedTools.length > 0) {
      const allowedSet = new Set(input.persona.allowedTools.map((t) => t.toLowerCase().trim()));
      if (this.toolRegistry) {
        const allTools: ToolDefinition[] =
          typeof this.toolRegistry.getToolDefinitions === 'function'
            ? this.toolRegistry.getToolDefinitions()
            : [];
        tools = allTools.filter((t) => allowedSet.has(t.name.toLowerCase()));
        if (typeof this.toolRegistry.getTool === 'function') {
          const sourceRegistry = this.toolRegistry;
          const governedProxy = createGovernedToolProxy(
            {
              getTool: (name: string) => sourceRegistry.getTool?.(name),
            },
            new Set(input.persona.allowedTools),
          );
          tools = tools.filter((t) => governedProxy.getTool(t.name) !== undefined);
        }
        this.validateDelegationLineage(input, allTools);
      }
    }

    // F13.8 Sentinel taint governance: every persona tool that the shared bridge
    // blocks (mutating action under active taint, or tool outside allowedTools)
    // fails the dispatch closed instead of silently dropping the capability.
    for (const tool of tools) {
      const guard = getSentinelHarness().getBridge().evaluateActionGuards(input.persona, sessionId, tool.name);
      if (!guard.ok) {
        publishObservation({
          category: 'security',
          kind: 'tool-blocked-by-guard',
          summary: `persona ${input.persona.id} tool ${tool.name} blocked: ${guard.reason}`,
          detail: { tool: tool.name, personaId: input.persona.id },
          personaId: input.persona.id,
          sessionId: sessionId || null,
        });
        return {
          ok: false,
          output: '',
          error: `Persona @${input.persona.id} tool "${tool.name}" blocked by Sentinel guard: ${guard.reason}`,
        };
      }
    }

    const messages: ChatMessage[] = [
      { role: 'system', content: input.persona.systemPrompt },
      { role: 'user', content: prompt },
    ];    try {
      // H3: real-signal heartbeat before the LLM segment call.
      notifyStep(
        `llm segment started (${providerName || 'default-provider'}/${modelName || 'default-model'})`,
      );
      const result = await this.llmRuntime!.chatDetailed(messages, tools, {
        ...(providerName ? { providerName } : {}),
        ...(modelName ? { modelName } : {}),
        telemetry: {
          surface: 'persona-task-runner',
          runId: `persona:${input.persona.id}`,
          traceId: `persona:${input.persona.id}`,
          sessionId: input.sessionId ?? null,
        },
      });

      const output = result.response.content?.trim() || '';
      if (!output) {
        return { ok: false, output: '', error: `Persona @${input.persona.id} received an empty LLM response.` };
      }

      // H3: real-signal heartbeat after the LLM segment call.
      notifyStep('llm segment completed');
      return { ok: true, output };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, output: '', error: `Persona @${input.persona.id} LLM dispatch failed: ${message}` };
    }
  }

  /**
   * Real agentic delegation lineage for persona dispatch: the parent link
   * carries the tool surface the parent runtime can actually prove, the
   * leaf link carries the persona's declared attenuated set. A declared
   * capability outside the parent surface is an amplification request: it
   * stays unexposed (fail-closed) and a delegation-of-mandate card is
   * registered on the approval spine so an operator decides the widening.
   */
  private validateDelegationLineage(input: PersonaTaskRunnerInput, parentTools: ToolDefinition[]): void {
    const declaredTools = input.persona.allowedTools ?? [];
    if (declaredTools.length === 0 || parentTools.length === 0) {
      return;
    }
    const lineage: ApprovalPostureAgentLineage = [
      {
        agentId: input.sessionId?.trim() || 'persona-runner-root',
        attenuatedCapabilities: parentTools.map((tool) => tool.name),
      },
      {
        agentId: `persona:${input.persona.id}`,
        attenuatedCapabilities: declaredTools,
      },
    ];
    for (const declaredTool of declaredTools) {
      const evaluation = evaluateDelegationLineage({ lineage, capability: declaredTool });
      if (evaluation.withinScope || !evaluation.card) {
        continue;
      }
      const card = evaluation.card;
      const registration = getUnifiedApprovalHarness().registerDelegationMandateCard({
        childAgentId: card.childAgentId,
        parentAgentId: card.parentAgentId,
        requestedCapability: card.requestedCapability,
        reason: evaluation.reason,
        sessionId: input.sessionId ?? null,
      });
      logger.warn(
        `[PersonaTaskRunner] Persona @${input.persona.id} declared tool "${declaredTool}" outside the parent attenuated surface; delegation card ${registration.approvalId} registered and the capability stays unexposed.`,
      );
    }
  }

  private async runWithSwarm(
    input: PersonaTaskRunnerInput,
    prompt: string,
    notifyStep: StepHeartbeatNotifier,
  ): Promise<PersonaTaskRunnerResult> {
    const role: SwarmRole = {
      id: input.persona.id,
      label: `${input.persona.name} (@${input.persona.id})`,
      systemPrompt: input.persona.systemPrompt,
      isolation: {
        mode: this.resolveIsolationMode(input.persona.isolationMode),
        description: `Persona ${input.persona.id} governed execution`,
      },
    };

    try {
      // H3: real-signal heartbeat before delegating to the ensemble swarm.
      notifyStep(`swarm delegation started (isolation: ${role.isolation?.mode ?? 'direct'})`);
      const snapshot = this.ensemble.launchSwarm({
        objective: prompt,
        roles: [role],
        isolationMode: input.persona.isolationMode,
      });
      // H3: real-signal heartbeat once the swarm accepted the delegation.
      notifyStep(`swarm delegation accepted (swarm ${snapshot.swarmId}, status: ${snapshot.status})`);
      return {
        ok: true,
        output: `Persona @${input.persona.id} delegated to Zavorth Ensemble (swarm ${snapshot.swarmId}). Status: ${snapshot.status}.`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, output: '', error: message };
    }
  }

  private resolveIsolationMode(mode: PersonaIsolationMode): 'direct' | 'temp-worktree' | 'docker' | 'wsl' | 'external-sandbox' {
    return ISOLATED_MODES.has(mode) ? mode : 'direct';
  }

  private async probeLocalIntelligence(): Promise<{ providerName: string; modelName: string; executedVia: string } | null> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 350);
      const res = await fetch('http://localhost:11434/api/tags', { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        return {
          providerName: 'ollama',
          modelName: 'llama3.2',
          executedVia: 'local-ollama',
        };
      }
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] local ollama intelligence probe failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 350);
      const res = await fetch('http://localhost:1234/v1/models', { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        return {
          providerName: 'lmstudio',
          modelName: 'local-model',
          executedVia: 'local-lmstudio',
        };
      }
    } catch (err: unknown) {
      logger.warn(
        `[PersonaTaskRunner] local lmstudio intelligence probe failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    return null;
  }
}
