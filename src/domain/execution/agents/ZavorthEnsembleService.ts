import { randomUUID } from 'crypto';
import {
  SwarmOrchestrator,
  type SwarmRole,
  type SwarmSnapshot,
  type SwarmTaskResult,
} from '../../../runtime/sessions/v2/SwarmOrchestrator.js';
import type { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import {
  createSubagentApprovalBoundary,
  createSubagentBudget,
  createSubagentCapabilityScope,
  createSubagentResultReceipt,
  evaluateSubagentBudget,
  type SubagentBudgetInput,
  type SubagentResultReceipt,
  type SubagentResultStatus,
} from '../../../runtime/agent/subagents/index.js';
import { CanonicalExecutionPipelineService } from '../../../../src/domain/execution/application/services/action/CanonicalExecutionPipelineService.js';

import { logger } from '../../../logger.js';
import {
  type ManagedSwarm,
  type SwarmRoleDataEvent,
  type SwarmRoleFinishedEvent,
  type SwarmRoleStartedEvent,
  type ZavorthEnsembleBatchSnapshot,
  type ZavorthEnsembleCreateInput,
  type ZavorthEnsembleOfficialState,
  type ZavorthEnsembleOfficialSurface,
  type ZavorthEnsembleReplayEvent,
  type ZavorthEnsembleRoleLibraryEntry,
  type ZavorthEnsembleTrackedSnapshot,
} from './ZavorthEnsembleTypes.js';

export * from './ZavorthEnsembleTypes.js';
import { resolveSubagentReceipts } from './ZavorthEnsembleSubagentReceipts.js';
import {
  buildTokenBudgetSnapshot,
  clampNumber,
  chunkRoles,
  isStrongIsolationMode,
  normalizeKey,
  normalizeToolSpecs,
  resolveSyncRoleSelection,
  strongIsolationWrapper,
} from './ZavorthEnsembleHelpers.js';
import { ZavorthEnsembleRoleLibraryStore } from './ZavorthEnsembleRoleLibrary.js';
import { withOfficialSurface } from './ZavorthEnsembleOfficialSurface.js';
import {
  prepareOfficialRoles,
  rolesFromLibrary,
  selectRoleIdsForObjective,
} from './ZavorthEnsembleOfficialPlanning.js';
import { synthesizeOfficialOutput } from './ZavorthEnsembleOfficialSynthesis.js';

export class ZavorthEnsembleService {
  private readonly swarms = new Map<string, ManagedSwarm>();
  private readonly roleLibrary: ZavorthEnsembleRoleLibraryStore;

  constructor(
    private readonly options: {
      orchestratorFactory?: (objective: string, roles: SwarmRole[]) => SwarmOrchestrator;
      canonicalExecutionPipeline?: CanonicalExecutionPipelineService;
      roleLibraryPath?: string;
      llmRuntime?: Pick<LlmRuntimeService, 'chat'> | null;
    } = {},
  ) {
    this.roleLibrary = new ZavorthEnsembleRoleLibraryStore(options.roleLibraryPath);
  }

  public launchSwarm(input: ZavorthEnsembleCreateInput): SwarmSnapshot {
    if (
      input.official ||
      input.maxConcurrency ||
      input.batchSize ||
      input.autoSelectRoles ||
      input.benchmark ||
      input.requireStrongIsolation ||
      (input.toolSpecs?.length || 0) > 0 ||
      (input.roleLibraryIds?.length || 0) > 0
    ) {
      return this.launchOfficialSwarm(input);
    }

    const objective = String(input.objective || '').trim();
    if (!objective) {
      throw new Error('objective is required.');
    }
    if (!Array.isArray(input.roles) || input.roles.length === 0) {
      throw new Error('roles requireds.');
    }

    const swarmId = String(input.swarmId || '').trim() || randomUUID();
    const orchestrator =
      this.options.orchestratorFactory?.(objective, input.roles) || new SwarmOrchestrator(objective, input.roles);
    const subagentReceipts = this.resolveSubagentReceipts(input.roles, {
      objective,
      receiptSeeds: input.subagentReceipts,
      budgetInput: input.subagentBudget,
    });
    const initialSnapshot = this.withLifecycle(
      {
        ...orchestrator.getSnapshot(),
        swarmId,
        status: 'running',
      },
      {
        summary: `Swarm launched: ${objective}.`,
      },
      subagentReceipts,
    );
    const entry: ManagedSwarm = {
      swarmId,
      orchestrator,
      roles: input.roles,
      subagentReceipts,
      subagentBudget: input.subagentBudget || null,
      lastSnapshot: initialSnapshot,
      createdAt: new Date().toISOString(),
      execution: Promise.resolve(initialSnapshot),
    };

    orchestrator.on('role:data', () => {
      const snapshot = orchestrator.getSnapshot();
      entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
        objective,
        snapshot,
        receiptSeeds: entry.subagentReceipts,
        budgetInput: entry.subagentBudget,
      });
      entry.lastSnapshot = this.withLifecycle(
        {
          ...snapshot,
          swarmId,
        },
        {
          summary: `Swarm ${swarmId} emitted role output.`,
        },
        entry.subagentReceipts,
      );
    });
    orchestrator.on('role:finished', () => {
      const snapshot = orchestrator.getSnapshot();
      entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
        objective,
        snapshot,
        receiptSeeds: entry.subagentReceipts,
        budgetInput: entry.subagentBudget,
      });
      entry.lastSnapshot = this.withLifecycle(
        {
          ...snapshot,
          swarmId,
        },
        {
          summary: `Swarm ${swarmId} role finished.`,
        },
        entry.subagentReceipts,
      );
    });
    orchestrator.on('swarm:finished', (snapshot: SwarmSnapshot) => {
      entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
        objective,
        snapshot,
        receiptSeeds: entry.subagentReceipts,
        budgetInput: entry.subagentBudget,
      });
      entry.lastSnapshot = this.withLifecycle(
        {
          ...snapshot,
          swarmId,
        },
        {
          summary: `Swarm ${swarmId} finished with status ${snapshot.status}.`,
        },
        entry.subagentReceipts,
      );
    });

    entry.execution = orchestrator
      .execute()
      .then((snapshot) => {
        entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
          objective,
          snapshot,
          receiptSeeds: entry.subagentReceipts,
          budgetInput: entry.subagentBudget,
        });
        entry.lastSnapshot = this.withLifecycle(
          {
            ...snapshot,
            swarmId,
          },
          {
            summary: `Swarm ${swarmId} completed with status ${snapshot.status}.`,
          },
          entry.subagentReceipts,
        );
        return entry.lastSnapshot;
      })
      .catch((error: unknown) => {
        const message = this.getErrorMessage(error);
        const snapshot = orchestrator.getSnapshot();
        entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
          objective,
          snapshot,
          receiptSeeds: entry.subagentReceipts,
          budgetInput: entry.subagentBudget,
        });
        entry.lastSnapshot = this.withLifecycle(
          {
            ...snapshot,
            swarmId,
            status: 'failed',
            finishedAt: new Date().toISOString(),
            synthesizedOutput: message || snapshot.synthesizedOutput,
          },
          {
            summary: message || `Swarm ${swarmId} failed.`,
          },
          entry.subagentReceipts,
        );
        return entry.lastSnapshot;
      });

    this.swarms.set(swarmId, entry);
    return initialSnapshot;
  }

  public listSwarms(): ZavorthEnsembleTrackedSnapshot[] {
    return Array.from(this.swarms.values())
      .map((entry) => ({
        ...entry.lastSnapshot,
        swarmId: entry.swarmId,
        createdAt: entry.createdAt,
      }))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  public getSwarm(swarmId: string): ZavorthEnsembleTrackedSnapshot | null {
    const entry = this.swarms.get(String(swarmId || '').trim());
    if (!entry) {
      return null;
    }
    return {
      ...entry.lastSnapshot,
      swarmId: entry.swarmId,
      createdAt: entry.createdAt,
    };
  }

  public async waitForSwarm(swarmId: string): Promise<ZavorthEnsembleTrackedSnapshot> {
    const entry = this.swarms.get(String(swarmId || '').trim());
    if (!entry) {
      throw new Error('Zavorth Ensemble not found.');
    }
    const snapshot = await entry.execution;
    entry.lastSnapshot = snapshot;
    return {
      ...entry.lastSnapshot,
      swarmId: entry.swarmId,
      createdAt: entry.createdAt,
    };
  }

  public listRoleLibrary(): ZavorthEnsembleRoleLibraryEntry[] {
    return this.roleLibrary.list();
  }

  public upsertRoleLibraryEntry(
    entry: Partial<ZavorthEnsembleRoleLibraryEntry> & { id: string; label: string; systemPrompt: string },
  ): ZavorthEnsembleRoleLibraryEntry {
    return this.roleLibrary.upsert(entry);
  }

  public getSwarmReplay(swarmId: string): { ok: true; events: ZavorthEnsembleReplayEvent[] } | null {
    const entry = this.swarms.get(String(swarmId || '').trim());
    if (!entry?.officialState) {
      return null;
    }
    return { ok: true, events: entry.officialState.replay.slice() };
  }

  public async launchOfficialSwarmAsync(input: ZavorthEnsembleCreateInput): Promise<ZavorthEnsembleTrackedSnapshot> {
    if (!input.autoSelectRoles || (input.roles?.length || 0) > 0 || (input.roleLibraryIds?.length || 0) > 0) {
      return this.launchOfficialSwarm(input);
    }
    const library = this.roleLibrary.list();
    const desiredRoleCount = clampNumber(input.desiredRoleCount, 1, 300, 6);
    const selection = await selectRoleIdsForObjective({
      objective: input.objective,
      desiredRoleCount,
      library,
      llmRuntime: this.options.llmRuntime ?? null,
    });
    return this.launchOfficialSwarm({
      ...input,
      roleLibraryIds: selection.selectedRoleIds,
      maxRoles: input.maxRoles || desiredRoleCount,
      roleSelectionOverride: selection,
    });
  }

  public launchOfficialSwarm(input: ZavorthEnsembleCreateInput): ZavorthEnsembleTrackedSnapshot {
    const objective = String(input.objective || '').trim();
    if (!objective) {
      throw new Error('objective is required.');
    }

    const swarmId = String(input.swarmId || '').trim() || randomUUID();
    const createdAt = new Date().toISOString();
    const roleLibrary = this.roleLibrary.list();
    const autoSelection =
      input.roleSelectionOverride ||
      resolveSyncRoleSelection({
        objective,
        library: roleLibrary,
        selectedRoleIds: Array.isArray(input.roleLibraryIds)
          ? input.roleLibraryIds.map((entry) => normalizeKey(entry, '')).filter(Boolean)
          : [],
        requestedRoles: Array.isArray(input.roles) ? input.roles : [],
        autoSelectRoles: input.autoSelectRoles === true,
        desiredRoleCount: clampNumber(input.desiredRoleCount, 1, 300, 6),
      });
    const selectedRoleIds = autoSelection.selectedRoleIds;
    const requestedRoles = Array.isArray(input.roles) ? input.roles : [];
    const libraryRoles = rolesFromLibrary(
      roleLibrary,
      selectedRoleIds.length > 0
        ? selectedRoleIds
        : requestedRoles.length === 0
          ? ['planner', 'researcher', 'implementer', 'verifier', 'synthesizer']
          : [],
    );
    const roles = prepareOfficialRoles([...requestedRoles, ...libraryRoles], {
      objective,
      maxRoles: clampNumber(input.maxRoles, 1, 300, 300),
      isolationMode: input.isolationMode || 'temp-worktree',
      swarmId,
      toolSpecs: normalizeToolSpecs(input.toolSpecs),
      isolationImage: input.isolationImage,
      wslDistro: input.wslDistro,
    });
    if (roles.length === 0) {
      throw new Error('roles requireds.');
    }
    const tokenBudget = buildTokenBudgetSnapshot({
      objective,
      roles,
      roleSelection: autoSelection,
      input: input.tokenBudget,
      benchmark: input.benchmark === true,
      hasLlmRuntime: Boolean(this.options.llmRuntime),
    });
    if (tokenBudget.status !== 'passed') {
      throw new Error(`Swarm Token Budget Guard: ${tokenBudget.status}. ${tokenBudget.rationale}`);
    }

    const maxConcurrency = clampNumber(input.maxConcurrency, 1, 30, Math.min(6, roles.length));
    const batchSize = clampNumber(input.batchSize, 1, maxConcurrency, maxConcurrency);
    const batches = chunkRoles(roles, batchSize).map(
      (batch, index): ZavorthEnsembleBatchSnapshot => ({
        batchId: `${swarmId}:batch-${index + 1}`,
        index,
        status: 'queued',
        roleIds: batch.map((role) => role.id),
        maxConcurrency,
        startedAt: null,
        finishedAt: null,
      }),
    );
    const state: ZavorthEnsembleOfficialState = {
      swarmId,
      objective,
      createdAt,
      roles,
      selectedRoleIds,
      queueStatus: 'queued',
      maxRoles: 300,
      maxConcurrency,
      batches,
      replay: [],
      isolationMode: input.isolationMode || 'temp-worktree',
      workerRoots: roles.map((role) => ({
        roleId: role.id,
        cwd: role.cwd || process.cwd(),
        mode: role.isolation?.mode || 'direct',
      })),
      synthesisStatus: 'pending',
      synthesisMode: this.options.llmRuntime ? 'llm' : 'deterministic',
      synthesisSummary: 'Synthesis is waiting for batches to complete.',
      startedAt: createdAt,
      roleSelection: {
        ...autoSelection,
        selectedRoleIds: selectedRoleIds.length > 0 ? selectedRoleIds.slice() : roles.map((role) => role.id),
        requestedRoleCount: roles.length,
        availableRoleCount: roleLibrary.length,
      },
      toolSpecs: normalizeToolSpecs(input.toolSpecs),
      benchmarkEnabled: input.benchmark === true,
      tokenBudget,
      strongIsolationRequired: input.requireStrongIsolation === true,
      strongIsolationSatisfied: isStrongIsolationMode(input.isolationMode || 'temp-worktree'),
      strongIsolationWrapper: strongIsolationWrapper(input.isolationMode || 'temp-worktree'),
    };
    if (state.strongIsolationRequired && !state.strongIsolationSatisfied) {
      throw new Error('Zavorth Ensemble requires strong isolation: use isolationMode docker, wsl, or external-sandbox.');
    }
    this.pushReplay(state, 'swarm.queued', 'Official swarm queued.', {
      roleCount: roles.length,
      maxConcurrency,
      batchSize,
      autoSelectRoles: input.autoSelectRoles === true,
      benchmark: input.benchmark === true,
      strongIsolation: state.strongIsolationSatisfied,
    });
    this.pushReplay(state, 'role.selection', 'Roles selected for the official swarm.', {
      mode: state.roleSelection.mode,
      selectedRoleIds: state.roleSelection.selectedRoleIds,
      rationale: state.roleSelection.rationale,
    });
    for (const role of roles) {
      if (!role.toolSpecId) continue;
      this.pushReplay(state, 'role.tool.bound', `Tool spec ${role.toolSpecId} bound to role ${role.id}.`, {
        roleId: role.id,
        toolSpecId: role.toolSpecId,
      });
    }
    for (const batch of batches) {
      this.pushReplay(state, 'batch.queued', `Batch ${batch.index + 1} is waiting for execution.`, {
        batchId: batch.batchId,
        roleIds: batch.roleIds,
      });
    }

    const initialSnapshot = withOfficialSurface(
      this.withLifecycle(
        {
          swarmId,
          status: 'running',
          objective,
          roles: [],
          startedAt: createdAt,
          finishedAt: null,
          synthesizedOutput: null,
        },
        {
          summary: `Official Zavorth Ensemble queued: ${objective}.`,
        },
        [],
      ),
      state,
      { availableRoleCount: this.roleLibrary.list().length },
    );

    const entry: ManagedSwarm = {
      swarmId,
      orchestrator: null,
      roles,
      subagentReceipts: [],
      subagentBudget: input.subagentBudget || null,
      lastSnapshot: initialSnapshot,
      createdAt,
      execution: Promise.resolve(initialSnapshot),
      officialState: state,
    };

    entry.execution = this.executeOfficialBatches(entry, input);
    this.swarms.set(swarmId, entry);
    return { ...initialSnapshot, createdAt };
  }

  public cancelSwarm(swarmId: string): ZavorthEnsembleTrackedSnapshot {
    const entry = this.swarms.get(String(swarmId || '').trim());
    if (!entry) {
      throw new Error('Zavorth Ensemble not found.');
    }
    if (entry.officialState?.queueStatus === 'cancelled') {
      return {
        ...entry.lastSnapshot,
        swarmId: entry.swarmId,
        createdAt: entry.createdAt,
      };
    }
    if (entry.officialState) {
      entry.orchestrator?.killAll();
      entry.officialState.queueStatus = 'cancelled';
      entry.officialState.synthesisStatus = 'failed';
      entry.officialState.synthesisSummary = 'Swarm cancelled by the operator.';
      for (const batch of entry.officialState.batches) {
        if (batch.status === 'queued' || batch.status === 'running') {
          batch.status = 'cancelled';
          batch.finishedAt = new Date().toISOString();
        }
      }
      this.pushReplay(entry.officialState, 'swarm.cancelled', `Swarm ${entry.swarmId} cancelled by the operator.`);
      entry.lastSnapshot = withOfficialSurface(
        {
          ...entry.lastSnapshot,
          status: 'cancelled',
          finishedAt: new Date().toISOString(),
          synthesizedOutput: entry.officialState.synthesisSummary,
        },
        entry.officialState,
        { availableRoleCount: this.roleLibrary.list().length },
      );
      return {
        ...entry.lastSnapshot,
        swarmId: entry.swarmId,
        createdAt: entry.createdAt,
      };
    }
    if (!entry.orchestrator) {
      throw new Error('Zavorth Ensemble has no active orchestrator.');
    }
    entry.orchestrator.killAll();
    const snapshot = entry.orchestrator.getSnapshot();
    entry.subagentReceipts = this.resolveSubagentReceipts(entry.roles, {
      objective: snapshot.objective,
      snapshot,
      receiptSeeds: entry.subagentReceipts,
      budgetInput: entry.subagentBudget,
    });
    entry.lastSnapshot = this.withLifecycle(
      {
        ...snapshot,
        swarmId: entry.swarmId,
        status: 'failed',
      },
      {
        summary: `Swarm ${entry.swarmId} cancelled by operator.`,
      },
      entry.subagentReceipts,
    );
    return {
      ...entry.lastSnapshot,
      swarmId: entry.swarmId,
      createdAt: entry.createdAt,
    };
  }

  public shutdown(): void {
    for (const entry of this.swarms.values()) {
      entry.orchestrator?.killAll();
    }
    this.swarms.clear();
  }

  private async executeOfficialBatches(entry: ManagedSwarm, input: ZavorthEnsembleCreateInput): Promise<SwarmSnapshot> {
    const state = entry.officialState;
    if (!state) {
      return entry.lastSnapshot;
    }
    if (state.queueStatus === 'cancelled') {
      return entry.lastSnapshot;
    }
    state.queueStatus = 'running';
    const allResults: SwarmTaskResult[] = [];
    let finalStatus: SwarmSnapshot['status'] = 'completed';

    for (const batch of state.batches) {
      const queueStatus: ZavorthEnsembleOfficialSurface['queue']['status'] =
        entry.officialState?.queueStatus || state.queueStatus;
      if (queueStatus === 'cancelled') {
        finalStatus = 'cancelled';
        break;
      }
      batch.status = 'running';
      batch.startedAt = new Date().toISOString();
      this.pushReplay(state, 'batch.started', `Batch ${batch.index + 1} started.`, {
        batchId: batch.batchId,
        roleIds: batch.roleIds,
      });
      const batchRoles = state.roles.filter((role) => batch.roleIds.includes(role.id));
      const orchestrator =
        this.options.orchestratorFactory?.(state.objective, batchRoles) ||
        new SwarmOrchestrator(entry.lastSnapshot.objective, batchRoles, {
          roleTimeoutMs: input.subagentBudget?.maxWallClockMs || 120000,
          traceId: entry.lastSnapshot.traceId || entry.swarmId,
          runId: entry.lastSnapshot.runId || entry.swarmId,
          sessionId: entry.lastSnapshot.sessionId || null,
          surface: 'zavorth-ensemble-official',
        });
      entry.orchestrator = orchestrator;
      orchestrator.on('role:started', (event: SwarmRoleStartedEvent) => {
        this.pushReplay(state, 'role.started', `Role ${String(event?.label || event?.roleId || 'unknown')} started.`, {
          batchId: batch.batchId,
          roleId: event?.roleId,
        });
      });
      orchestrator.on('role:data', (event: SwarmRoleDataEvent) => {
        this.pushReplay(state, 'role.output', `Role ${String(event?.roleId || 'unknown')} emitted output.`, {
          batchId: batch.batchId,
          roleId: event?.roleId,
          bytes: Buffer.byteLength(String(event?.data || ''), 'utf8'),
        });
      });
      orchestrator.on('role:finished', (event: SwarmRoleFinishedEvent) => {
        this.pushReplay(state, 'role.finished', `Role ${String(event?.roleId || 'unknown')} finished.`, {
          batchId: batch.batchId,
          roleId: event?.roleId,
          status: event?.status,
          exitCode: event?.exitCode,
        });
      });

      const batchSnapshot = await orchestrator.execute();
      allResults.push(...batchSnapshot.roles);
      batch.finishedAt = new Date().toISOString();
      batch.status =
        batchSnapshot.status === 'completed'
          ? 'completed'
          : batchSnapshot.status === 'cancelled'
            ? 'cancelled'
            : 'failed';
      this.pushReplay(state, 'batch.finished', `Batch ${batch.index + 1} finished as ${batch.status}.`, {
        batchId: batch.batchId,
        status: batchSnapshot.status,
      });
      if (batchSnapshot.status === 'timed_out') {
        finalStatus = 'timed_out';
      } else if (batchSnapshot.status === 'cancelled') {
        finalStatus = 'cancelled';
      } else if (batchSnapshot.status !== 'completed' && finalStatus === 'completed') {
        finalStatus = 'failed';
      }

      const intermediate = this.buildOfficialSnapshot(entry, state, allResults, finalStatus, null);
      entry.lastSnapshot = intermediate;
      if (
        (entry.officialState?.queueStatus as ZavorthEnsembleOfficialSurface['queue']['status'] | undefined) ===
        'cancelled'
      ) {
        finalStatus = 'cancelled';
        break;
      }
    }

    state.queueStatus =
      finalStatus === 'completed' ? 'completed' : finalStatus === 'cancelled' ? 'cancelled' : 'failed';
    state.synthesisStatus = finalStatus === 'cancelled' ? 'failed' : 'completed';
    state.synthesisMode = this.options.llmRuntime && finalStatus !== 'cancelled' ? 'llm' : 'deterministic';
    const synthesizedOutput =
      finalStatus === 'cancelled'
        ? state.synthesisSummary
        : await synthesizeOfficialOutput({
            state,
            results: allResults,
            status: finalStatus,
            llmRuntime: this.options.llmRuntime ?? null,
            pushReplay: (type, summary, payload) => this.pushReplay(state, type, summary, payload),
          });
    state.synthesisSummary =
      finalStatus === 'cancelled'
        ? 'Swarm cancelled by the operator.'
        : `Official synthesis generated with ${allResults.length}/${state.roles.length} role(s).`;
    this.pushReplay(state, 'swarm.synthesized', state.synthesisSummary, {
      outputChars: synthesizedOutput.length,
      finalStatus,
    });
    entry.subagentReceipts = this.resolveSubagentReceipts(state.roles, {
      objective: state.objective,
      snapshot: {
        ...entry.lastSnapshot,
        roles: allResults,
        status: finalStatus,
        synthesizedOutput,
      },
      receiptSeeds: entry.subagentReceipts,
      budgetInput: entry.subagentBudget,
    });
    entry.lastSnapshot = this.buildOfficialSnapshot(entry, state, allResults, finalStatus, synthesizedOutput);
    return entry.lastSnapshot;
  }

  private buildOfficialSnapshot(
    entry: ManagedSwarm,
    state: ZavorthEnsembleOfficialState,
    roles: SwarmTaskResult[],
    status: SwarmSnapshot['status'],
    synthesizedOutput: string | null,
  ): SwarmSnapshot {
    return withOfficialSurface(
      this.withLifecycle(
        {
          ...entry.lastSnapshot,
          swarmId: entry.swarmId,
          status,
          objective: state.objective,
          roles,
          startedAt: state.startedAt,
          finishedAt: status === 'running' ? null : new Date().toISOString(),
          synthesizedOutput,
        },
        {
          summary: `Official Zavorth Ensemble ${status} with ${roles.length} role result(s).`,
        },
        entry.subagentReceipts,
      ),
      state,
      { availableRoleCount: this.roleLibrary.list().length },
    );
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    return String(error || 'unknown');
  }

  private pushReplay(
    state: ZavorthEnsembleOfficialState,
    type: ZavorthEnsembleReplayEvent['type'],
    summary: string,
    payload: Record<string, unknown> = {},
  ): void {
    state.replay.push({
      id: `swarm-replay-${state.replay.length + 1}`,
      at: new Date().toISOString(),
      type,
      swarmId: state.swarmId,
      batchId: typeof payload.batchId === 'string' ? payload.batchId : null,
      roleId: typeof payload.roleId === 'string' ? payload.roleId : null,
      summary,
      payload,
    });
  }

  private withLifecycle(
    snapshot: SwarmSnapshot,
    input: { summary: string },
    subagentReceipts: SubagentResultReceipt[] = snapshot.subagentReceipts || [],
  ): SwarmSnapshot {
    const canonicalExecution = this.options.canonicalExecutionPipeline || new CanonicalExecutionPipelineService();
    const link = canonicalExecution.buildLink({
      engine: 'swarm',
      kind: 'run',
      id: snapshot.swarmId,
      status: canonicalExecution.mapSwarmStatus(snapshot.status),
      summary: input.summary,
      objective: snapshot.objective,
      requestedBy: 'operator',
      surface: 'zavorth-ensemble',
      traceId: snapshot.traceId || snapshot.swarmId,
      runId: snapshot.runId || snapshot.swarmId,
      at: snapshot.finishedAt || snapshot.startedAt,
      metadata: {
        roleCount: snapshot.roles.length,
        roleStatuses: snapshot.roles.map((role) => ({
          roleId: role.roleId,
          status: role.status,
        })),
        subagentReceiptCount: subagentReceipts.length,
        subagentReceiptStatuses: subagentReceipts.map((receipt) => ({
          roleId: receipt.roleId,
          status: receipt.status,
          budgetExceeded: receipt.budgetDecision.exceeded,
          approvalRequired: receipt.approvalBoundary.requiresApproval,
        })),
      },
    });
    return {
      ...snapshot,
      subagentReceipts,
      traceId: link.traceId,
      runId: link.runId,
      sessionId: link.sessionId,
      execution_lifecycle: canonicalExecution.mergeLifecycle(snapshot.execution_lifecycle, link.lifecycle),
    };
  }

  private resolveSubagentReceipts(
    roles: SwarmRole[],
    input: {
      objective: string;
      snapshot?: SwarmSnapshot | null;
      receiptSeeds?: SubagentResultReceipt[] | null;
      budgetInput?: SubagentBudgetInput | null;
    },
  ): SubagentResultReceipt[] {
    return resolveSubagentReceipts(roles, input);
  }
}

export { ZavorthEnsembleService as ExperimentalZavorthEnsembleService };

export type ExperimentalZavorthEnsembleCreateInput = ZavorthEnsembleCreateInput;
