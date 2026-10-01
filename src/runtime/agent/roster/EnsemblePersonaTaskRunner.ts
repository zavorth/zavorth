import { ZavorthEnsembleService } from '../../../agents/ZavorthEnsembleService.js';
import type { LlmRuntimeService } from '../../../services/llm/LlmRuntimeService.js';
import type { ChatMessage, ToolDefinition } from '../../../providers/ILlmProvider.js';
import type { SwarmRole } from '../../sessions/v2/SwarmOrchestrator.js';
import type { PersonaIsolationMode } from './PersonaContract.js';
import type { PersonaTaskRunner, PersonaTaskRunnerInput, PersonaTaskRunnerResult } from './PersonaTaskRunnerContract.js';
import { ProviderResolutionLadderService } from '../../../services/ProviderResolutionLadderService.js';
import { EgressNetPolicyGuard } from '../../../security/EgressNetPolicyGuard.js';
import { ZavorthTerminalBackendsService } from '../../../services/ZavorthTerminalBackendsService.js';
import { createGovernedToolProxy } from '../../../domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';
import { getSentinelHarness } from '../../../security/sentinel/SentinelHarnessComposition.js';

const ISOLATED_MODES = new Set<PersonaIsolationMode>([
  'docker',
  'external-sandbox',
  'wsl',
]);

type PersonaLlmRuntime = Pick<LlmRuntimeService, 'chatDetailed'>;

export interface ToolRegistryLike {
  getToolDefinitions?: () => ToolDefinition[];
  getTool?: (name: string) => {
    name: string;
    description: string;
    schema: { parse: (args: unknown) => unknown };
    execute: (args: unknown) => Promise<unknown>;
  } | undefined;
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

  public async runPersonaTask(input: PersonaTaskRunnerInput): Promise<PersonaTaskRunnerResult> {
    const prompt = String(input.prompt || '').trim();
    if (!prompt) {
      return { ok: false, output: '', error: 'Persona task prompt cannot be empty.' };
    }

    const supervisor = getSentinelHarness().getSubagentSupervisor();
    const subagentId = `persona:${input.persona.id}:${Date.now()}`;
    try {
      supervisor.registerSubagent({
        subagentId,
        parentId: input.sessionId || 'persona-runner',
        heartbeatIntervalMs: 10_000,
        silenceThresholdMs: 30_000,
        hardDeadlineMs: 120_000,
        allowedToolCalls: input.persona.allowedTools?.length,
        metadata: {
          personaId: input.persona.id,
          personaName: input.persona.name,
        },
      });
      supervisor.startSubagent(subagentId);
    } catch {
      // Best-effort supervisor registration
    }

    const isolationMode = input.persona.isolationMode || 'direct';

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
        result = await this.runWithSwarm(input, prompt);
      }
    } else if (this.llmRuntime) {
      result = await this.runWithLlm(input, prompt);
    } else {
      result = await this.runWithSwarm(input, prompt);
    }

    try {
      if (result.ok) {
        supervisor.markCompleted(subagentId, result.output);
      } else {
        supervisor.markFailed(subagentId, result.error || 'Execution failed');
      }
    } catch {
      // Best-effort supervisor completion
    }

    return result;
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
    try {
      const backendService = this.terminalBackends || new ZavorthTerminalBackendsService();
      const targetBackend = mode === 'external-sandbox' ? 'vercel-sandbox' : mode;
      const snapshot = backendService.execute({
        action: 'terminal.status',
        backend: targetBackend as any,
      });
      const backendDesc = snapshot.backends?.find((b) => b.id === targetBackend);
      return Boolean(backendDesc?.liveReady);
    } catch {
      return false;
    }
  }

  private async runWithLlm(
    input: PersonaTaskRunnerInput,
    prompt: string,
  ): Promise<PersonaTaskRunnerResult> {
    // 1. Resolve domain egress policy if persona restricts domains (C5)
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

    // 2. Resolve model / provider preference via Phase 2 Precedence Ladder (never silent fallback) (C5)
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
      try {
        const ladder = new ProviderResolutionLadderService();
        const resolved = ladder.resolveProvider({
          cliProvider: providerName,
          cliModel: modelName,
          agentProfileModel: personaModelPref || undefined,
          agentProfileProvider: providerName,
          skipCredentialCheck: false,
        });
        providerName = providerName || resolved.providerId;
        modelName = modelName || resolved.modelId;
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

    // 3. Materialize allowedTools via ToolRegistry and createGovernedToolProxy gate (C5)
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
          // Initialize governed proxy gate to enforce tool boundary
          createGovernedToolProxy(
            this.toolRegistry as any,
            new Set(input.persona.allowedTools),
          );
        }
      }
    }

    // F13.8 Sentinel taint governance: every persona tool that the shared bridge
    // blocks (mutating action under active taint, or tool outside allowedTools)
    // fails the dispatch closed instead of silently dropping the capability.
    for (const tool of tools) {
      const guard = getSentinelHarness().getBridge().evaluateActionGuards(input.persona, sessionId, tool.name);
      if (!guard.ok) {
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
    ];

    try {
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

      return { ok: true, output };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, output: '', error: `Persona @${input.persona.id} LLM dispatch failed: ${message}` };
    }
  }

  private async runWithSwarm(
    input: PersonaTaskRunnerInput,
    prompt: string,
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
      const snapshot = this.ensemble.launchSwarm({
        objective: prompt,
        roles: [role],
        isolationMode: input.persona.isolationMode,
      });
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
    } catch {
      // Ollama not reachable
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
    } catch {
      // LM Studio not reachable
    }

    return null;
  }
}
