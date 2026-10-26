import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import {
  COMPANION_CONVERSATION_EVENT,
  COMPANION_CONVERSATION_FAILED_EVENT,
  CONVERSATION_OBJECTIVE_SCHEMA,
  ConversationCoordinatorError,
  type CompanionConversationResult,
  type CompanionSwarmSnapshot,
  type ICompanionSwarmPlanePort,
} from '../../contracts/ConversationCoordinatorContracts.js';

export interface ConversationCoordinatorDefaults {
  readonly desiredAgents?: number;
  readonly maxAgents?: number;
  readonly maxSteps?: number;
  readonly maxConcurrency?: number;
}

export interface ConversationCoordinatorServiceOptions {
  readonly swarmPlane: ICompanionSwarmPlanePort;
  readonly eventBus?: { emit(type: string, payload?: Record<string, unknown>): void | Promise<void> } | null;
  readonly defaults?: ConversationCoordinatorDefaults;
  readonly idFactory?: () => string;
}

const DEFAULT_DESIRED_AGENTS = 3;
const DEFAULT_MAX_AGENTS = 8;
const DEFAULT_MAX_STEPS = 120;
const DEFAULT_MAX_CONCURRENCY = 3;

/**
 * Conversation coordinator (F4).
 *
 * Objective → threads with continuum scope → review → result. The coordinator
 * validates the objective, launches ONE governed run on the swarm plane,
 * reviews the reducer output and emits the outcome on the canonical event
 * bus (visible to the daily brief). Fail-closed: an infrastructure failure
 * throws a typed error; a swarm run that fails is a legitimate domain
 * outcome and comes back as ok=false with reasons — never a silent success.
 */
export class ConversationCoordinatorService {
  private readonly swarmPlane: ICompanionSwarmPlanePort;
  private readonly eventBus: { emit(type: string, payload?: Record<string, unknown>): void | Promise<void> } | null;
  private readonly defaults: Required<ConversationCoordinatorDefaults>;
  private readonly idFactory: () => string;

  private inFlight = false;
  private lastResult: CompanionConversationResult | null = null;

  public constructor(options: ConversationCoordinatorServiceOptions) {
    this.swarmPlane = options.swarmPlane;
    this.eventBus = options.eventBus ?? null;
    this.defaults = {
      desiredAgents: options.defaults?.desiredAgents ?? DEFAULT_DESIRED_AGENTS,
      maxAgents: options.defaults?.maxAgents ?? DEFAULT_MAX_AGENTS,
      maxSteps: options.defaults?.maxSteps ?? DEFAULT_MAX_STEPS,
      maxConcurrency: options.defaults?.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY,
    };
    this.idFactory = options.idFactory ?? (() => `conversation-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  }

  public async runObjective(input: {
    readonly objective: string;
    readonly desiredAgents?: number;
    readonly maxAgents?: number;
    readonly maxSteps?: number;
    readonly maxConcurrency?: number;
  }): Promise<CompanionConversationResult> {
    const conversationId = this.idFactory();

    const parsed = CONVERSATION_OBJECTIVE_SCHEMA.safeParse(input.objective);
    if (!parsed.success) {
      throw new ConversationCoordinatorError(
        'INVALID_OBJECTIVE',
        parsed.error.issues[0]?.message ?? 'objective is invalid',
      );
    }
    const objective = parsed.data;

    if (this.inFlight) {
      throw new ConversationCoordinatorError(
        'SWARM_PLANE_UNAVAILABLE',
        'A conversation is already in flight on this coordinator.',
      );
    }
    this.inFlight = true;
    try {
      logger.info('[ConversationCoordinator] Launching swarm conversation.', { conversationId, objective: objective.slice(0, 120) });

      const snapshot = await this.launchOrThrow(objective, input);
      const result = this.review(conversationId, snapshot);

      this.lastResult = result;
      await this.publish(result);
      return result;
    } finally {
      this.inFlight = false;
    }
  }

  private async launchOrThrow(
    objective: string,
    input: { desiredAgents?: number; maxAgents?: number; maxSteps?: number; maxConcurrency?: number },
  ): Promise<CompanionSwarmSnapshot> {
    try {
      return await this.swarmPlane.launch({
        objective,
        desiredAgents: input.desiredAgents ?? this.defaults.desiredAgents,
        maxAgents: input.maxAgents ?? this.defaults.maxAgents,
        maxSteps: input.maxSteps ?? this.defaults.maxSteps,
        maxConcurrency: input.maxConcurrency ?? this.defaults.maxConcurrency,
        persistState: true,
      });
    } catch (err: unknown) {
      if (err instanceof ConversationCoordinatorError) throw err;
      throw new ConversationCoordinatorError(
        'LAUNCH_FAILED',
        err instanceof Error ? err.message : String(err),
        { cause: err },
      );
    }
  }

  private review(
    conversationId: string,
    snapshot: CompanionSwarmSnapshot,
  ): CompanionConversationResult {
    const warnings: string[] = [];
    const failedAgents = snapshot.agents.filter((agent) => agent.status === 'failed').length;

    if (snapshot.reducer.failedAgents > 0 || failedAgents > 0) {
      warnings.push(`failed_agents: ${Math.max(snapshot.reducer.failedAgents, failedAgents)}`);
    }
    if (snapshot.reducer.conflictCount > 0) {
      warnings.push(`reducer_conflicts: ${snapshot.reducer.conflictCount}`);
    }
    if (snapshot.status !== 'completed') {
      warnings.push(`run_status: ${snapshot.status}`);
    }
    if (snapshot.status === 'completed' && !snapshot.reducer.synthesis.trim()) {
      warnings.push('empty_synthesis: reducer produced no synthesis');
    }

    const ok = snapshot.status === 'completed' && snapshot.reducer.synthesis.trim().length > 0;

    return {
      conversationId,
      runId: snapshot.runId,
      objective: snapshot.objective,
      ok,
      status: snapshot.status,
      synthesis: snapshot.reducer.synthesis,
      confidence: snapshot.reducer.confidence,
      agentsCount: snapshot.agents.length,
      completedAgents: snapshot.agents.filter((agent) => agent.status === 'completed').length,
      failedAgents,
      conflictCount: snapshot.reducer.conflictCount,
      warnings,
    };
  }

  private async publish(result: CompanionConversationResult): Promise<void> {
    if (!this.eventBus) return;
    const type = result.ok ? COMPANION_CONVERSATION_EVENT : COMPANION_CONVERSATION_FAILED_EVENT;
    try {
      await this.eventBus.emit(type, {
        conversationId: result.conversationId,
        runId: result.runId,
        ok: result.ok,
        status: result.status,
        agentsCount: result.agentsCount,
        completedAgents: result.completedAgents,
        failedAgents: result.failedAgents,
        conflictCount: result.conflictCount,
        synthesis: result.synthesis.slice(0, 2000),
      });
    } catch (err: unknown) {
      logger.warn('[ConversationCoordinator] Failed to publish conversation event.', {
        conversationId: result.conversationId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public getLastResult(): CompanionConversationResult | null {
    return this.lastResult;
  }

  public isInFlight(): boolean {
    return this.inFlight;
  }
}
