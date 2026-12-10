import path from 'node:path';
import fs from 'node:fs';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { resolveLearningRuntimePolicy } from '../../governance/application/ZavorthLearningRuntimePolicy.js';
import { ZavorthLearningRuntimeHubService } from '../../infrastructure/application/ZavorthLearningRuntimeHubService.js';
import { ZavorthNativeAutonomySpineService } from '../../platform-ecosystem/application/ZavorthNativeAutonomySpineService.js';
import { ZavorthHumanSuperpowersService } from '../../../application/services/ZavorthHumanSuperpowersService.js';
import { ZavorthHumanReachService } from '../../../application/services/ZavorthHumanReachService.js';
import { canActorWriteLearning } from '../../security/application/ZavorthLearningWriteAuth.js';
import { migrateLegacyLearningPreferencesToKnownUsers } from '../../workspace/application/ZavorthLearningLegacyMigration.js';
import { UserModelFactStore, FactStoreLockContentionError } from '../../memory/user-model/UserModelFactStore.js';
import { UserModelTrajectoryReflectionService } from '../../memory/user-model/UserModelTrajectoryReflectionService.js';
import { UserModelMnemosProceduralBridgeService } from '../../memory/user-model/UserModelMnemosProceduralBridgeService.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export type ProductSurfaceId =
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'web'
  | 'desktop'
  | 'cli'
  | 'experience'
  | 'agent-run'
  | 'conversational'
  | string;

export type ProductSurfaceToolExecution = {
  toolName: string;
  status: 'success' | 'error';
  errorSnippet?: string;
  paramsSummary?: string;
};

export type ProductSurfaceTurnInput = {
  userId?: string | null;
  surface?: ProductSurfaceId | null;
  userMessage: string;
  assistantText: string;
  toolCallCount?: number;
  toolExecutions?: ProductSurfaceToolExecution[];
  projectRoot?: string | null;
  turnId?: string | null;
  sessionId?: string | null;
  chatId?: string | null;
  /** When false, inject path is unchanged but post-turn durable write is skipped. */
  allowLearningWrite?: boolean | null;
  /** Role proven by the surface that owns the actor; absent denies durable learning write. */
  actorRole?: string | null;
};

export type ProductSurfaceContextInput = {
  userId?: string | null;
  projectRoot?: string | null;
  includeLearning?: boolean;
  includeSuperpowers?: boolean;
  includeReach?: boolean;
  /** Superpowers prompt omits raw learned items when learning block is already injected. */
  includeLearnedInSuperpowers?: boolean;
};

/**
 * Single product-surface adapter for learning/context inject + post-turn write.
 * All chat surfaces should call this so inject and learn behave the same.
 */
export class ZavorthProductSurfaceRuntimeService {
  private readonly projectRoot: string;
  private static legacyMigrationAttempted = new Set<string>();
  /**
   * In-flight background reflection tasks. The service owns them so teardown can
   * await instead of racing, and so a removed workspace directory is recognized
   * as a legitimate end-of-lifecycle instead of an unexpected failure.
   */
  private readonly pendingReflections = new Set<Promise<unknown>>();
  private readonly userModelDataDir: string;

  public constructor(deps: { projectRoot?: string | null } = {}) {
    this.projectRoot = String(deps.projectRoot || process.cwd());
    this.userModelDataDir = path.join(this.projectRoot, 'data', 'runtime', 'user-model');
    this.ensureLegacyLearningMigration();
  }

  /**
   * A background task whose data directory disappeared mid-flight is a shutdown
   * race, not a defect: the workspace was explicitly torn down, so there is no
   * failure to report. Every other error is still surfaced loudly.
   */
  private logBackgroundTaskFailure(origin: string, err: unknown): void {
    // Lock contention is a skipped round of best-effort reflection, not a
    // failure: the next turn re-attempts. Reporting it would flood the channel
    // with expected noise under parallel load.
    if (err instanceof FactStoreLockContentionError) {
      return;
    }
    if (!fs.existsSync(this.userModelDataDir)) {
      const message = err instanceof Error ? err.message : String(err);
      const code = (err as { code?: string } | null)?.code;
      if (code === 'ENOENT' || /ENOENT/.test(message)) {
        return;
      }
    }
    logger.warn(`${origin} failed in background`, {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  /** Awaits every scheduled background reflection before teardown. */
  public async flushBackgroundWork(): Promise<void> {
    while (this.pendingReflections.size > 0) {
      await Promise.allSettled(Array.from(this.pendingReflections));
    }
  }

  private ensureLegacyLearningMigration(): void {
    if (ZavorthProductSurfaceRuntimeService.legacyMigrationAttempted.has(this.projectRoot)) {
      return;
    }
    ZavorthProductSurfaceRuntimeService.legacyMigrationAttempted.add(this.projectRoot);
    try {
      migrateLegacyLearningPreferencesToKnownUsers({ projectRoot: this.projectRoot });
    } catch (error) { logger.debug('best-effort; learning still works with empty per-user stores', error); }
  }

  public formatInjectBlocks(input: ProductSurfaceContextInput = {}): string {
    const blocks: string[] = [];
    const includeLearning = input.includeLearning !== false;
    const includeSuperpowers = input.includeSuperpowers !== false;
    const includeReach = input.includeReach !== false;
    const userId = normalizeSurfaceUserId(input.userId);

    if (includeLearning) {
      try {
        const hub = new ZavorthLearningRuntimeHubService({
          projectRoot: this.projectRoot,
          userId,
        });
        const block = hub.formatContextBlock();
        if (block) blocks.push(block);
      } catch { /* intentionally ignored */ }
    }
    if (includeSuperpowers) {
      try {
        const includeLearned = input.includeLearnedInSuperpowers === true;
        const block = new ZavorthHumanSuperpowersService({
          projectRoot: this.projectRoot,
          userId,
        }).formatPromptBlock(undefined, { includeLearned });
        if (block) blocks.push(block);
      } catch { /* intentionally ignored */ }
    }
    if (includeReach) {
      try {
        const block = new ZavorthHumanReachService({
          projectRoot: this.projectRoot,
        }).formatPromptBlock();
        if (block) blocks.push(block);
      } catch { /* intentionally ignored */ }
    }
    return blocks.join('\n\n');
  }

  public appendInjectBlocks(systemInstruction: string, input: ProductSurfaceContextInput = {}): string {
    const blocks = this.formatInjectBlocks(input);
    if (!blocks) return systemInstruction;
    return `${systemInstruction}\n\n${blocks}`;
  }

  public async recordSuccessfulTurn(input: ProductSurfaceTurnInput): Promise<{
    ok: boolean;
    mode: string;
    appliedPreferences: number;
    draftedSkills: number;
  }> {
    const assistantText = String(input.assistantText || '').trim();
    const userMessage = String(input.userMessage || '').trim();
    if (!assistantText || !userMessage) {
      return { ok: false, mode: 'skipped', appliedPreferences: 0, draftedSkills: 0 };
    }
    const userId = normalizeSurfaceUserId(input.userId);
    const surface = String(input.surface || 'runtime').trim() || 'runtime';
    const chatId = String(input.chatId || input.sessionId || '').trim() || null;
    if (!canActorWriteLearning({
      surface,
      userId,
      chatId,
      allowLearningWrite: input.allowLearningWrite,
      actorRole: input.actorRole,
    })) {
      return { ok: false, mode: 'skipped-no-write-permission', appliedPreferences: 0, draftedSkills: 0 };
    }

    const toolExecutions = input.toolExecutions || [];
    const toolCallCount = Math.max(toolExecutions.length, Number(input.toolCallCount || 0) || 0);
    const policy = resolveLearningRuntimePolicy({ projectRoot: this.projectRoot, userId });

    const toolReceipts = toolExecutions.length > 0
      ? toolExecutions.map((exec, index) => ({
        id: `tool-${index + 1}`,
        kind: 'tool',
        status: exec.status === 'error' ? 'failed' : 'done',
        summary: exec.toolName,
      }))
      : toolCallCount > 0
      ? Array.from({ length: Math.min(toolCallCount, 8) }, (_, index) => ({
        id: `tool-${index + 1}`,
        kind: 'tool',
        status: 'done',
        summary: 'tool',
      }))
      : [];

    try {
      const factStore = new UserModelFactStore({
        dataDir: path.join(this.projectRoot, 'data', 'runtime', 'user-model'),
      });
      const reflection = new UserModelTrajectoryReflectionService({ factStore });
      const reflectionTask = reflection
        .processTurn(input)
        .then(async () => {
          try {
            const bridge = new UserModelMnemosProceduralBridgeService({
              factStore,
              projectRoot: this.projectRoot,
            });
            const facts = await factStore.listFactsByUserId(userId);
            const pendingLifecycle = facts.filter(
              (f) => f.proceduralPointer && (f.status === 'superseded' || f.status === 'retracted'),
            );
            for (const fact of pendingLifecycle) {
              await bridge.syncLifecycle(fact);
            }
            const unpromotedFacts = facts.filter(
              (f) => f.status === 'active' && !f.proceduralPointer,
            );
            const candidates = await bridge.evaluateNewFacts(unpromotedFacts);
            for (const candidate of candidates) {
              const snapshot = await bridge.proposePromotion(candidate.factId);
              if (snapshot && snapshot.status === 'ready' && snapshot.rule) {
                logger.info('Procedural promotion draft persisted for operator approval', {
                  factId: candidate.factId,
                  ruleId: snapshot.rule.id,
                  kind: snapshot.rule.kind,
                  risk: snapshot.rule.risk,
                });
              }
            }
          } catch (bridgeErr: unknown) {
            this.logBackgroundTaskFailure('UserModelMnemosProceduralBridgeService evaluation', bridgeErr);
          }
        })
        .catch((err: unknown) => {
          this.logBackgroundTaskFailure('UserModelTrajectoryReflectionService', err);
        });
      this.pendingReflections.add(reflectionTask);
      void reflectionTask.finally(() => {
        this.pendingReflections.delete(reflectionTask);
      });
    } catch (err: unknown) {
      logger.warn('Failed to initiate UserModelTrajectoryReflectionService', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    try {
      const spine = new ZavorthNativeAutonomySpineService({
        projectRoot: this.projectRoot,
        userId,
      });
      const snapshot = await spine.buildSnapshot({
        turn: {
          turnId: String(input.turnId || `surface-${Date.now().toString(36)}`),
          sessionId: input.sessionId || null,
          userId,
          outcome: 'success',
          userMessage,
          assistantResponse: assistantText,
          toolReceipts,
          toolCallCount,
          sourceSurface: surface,
        },
      });
      return {
        ok: true,
        mode: snapshot.learningWrite?.mode || policy.mode,
        appliedPreferences: snapshot.learningWrite?.appliedPreferences || 0,
        draftedSkills: snapshot.learningWrite?.draftedSkills || 0,
      };
    } catch {
      return { ok: false, mode: policy.mode, appliedPreferences: 0, draftedSkills: 0 };
    }
  }

  public scheduleSuccessfulTurn(input: ProductSurfaceTurnInput): void {
    void this.recordSuccessfulTurn(input).catch(() => undefined);
  }
}

export function normalizeSurfaceUserId(userId: string | null | undefined): string {
  const raw = String(userId || '').trim();
  if (!raw) return 'local-user';
  const safe = raw.replace(/[^a-zA-Z0-9._@+-]+/g, '_').slice(0, 120);
  return safe || 'local-user';
}

export function getProductSurfaceRuntime(projectRoot?: string | null): ZavorthProductSurfaceRuntimeService {
  return new ZavorthProductSurfaceRuntimeService({ projectRoot: projectRoot || process.cwd() });
}
