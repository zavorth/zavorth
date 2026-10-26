import { config } from '../shared/config/index.js';
import { logger } from '../logger.js';
import type { ZavorthAgentGateway } from '../domain/execution/infrastructure/agent/index.js';
import { SessionContinuumService, resolveSessionContinuumStorePath } from '../domain/sessions/application/SessionContinuumService.js';
import { captureConversationTurn } from '../domain/memory/learned-knowledge/ConversationContinuumCapture.js';
import {
  getProductSurfaceRuntime,
  type ProductSurfaceToolExecution,
} from '../domain/surface/application/ZavorthProductSurfaceRuntimeService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';

type AgentRunCompletedRequest = {
  messages?: Array<{ role?: string; content?: unknown }>;
  surface?: unknown;
  channel?: unknown;
};

type AgentRunCompletedCallback = (
  run: { id?: string | null; sessionId?: string | null },
  request: AgentRunCompletedRequest,
  replyText: string,
) => void;

type AgentGatewayRunCompletionPatch = {
  onRunCompleted?: AgentRunCompletedCallback;
  runService: {
    onRunCompleted?: AgentRunCompletedCallback;
  };
};

/**
 * Session continuum + turn capture wiring: materializes the local session
 * continuum store and composes the agent gateway's runService.onRunCompleted
 * callback so completed turns feed the product surface runtime and the
 * learned knowledge continuum.
 */
export function wireSessionContinuumCapture(services: {
  agentGateway: ZavorthAgentGateway;
  logRepo: LogRepository;
}): void {
  const { agentGateway, logRepo } = services;
  const sessionContinuum = new SessionContinuumService({
    storePath: resolveSessionContinuumStorePath(config.runtimeDir),
    stateDbPath: config.dbPath || null,
  });
  const patchedGateway = agentGateway as unknown as AgentGatewayRunCompletionPatch;
  const existingGatewayOnRunCompleted = patchedGateway.onRunCompleted;
  const existingServiceOnRunCompleted = patchedGateway.runService?.onRunCompleted?.bind(patchedGateway.runService);
  patchedGateway.runService.onRunCompleted = (run, request, replyText) => {
    existingGatewayOnRunCompleted?.(run, request, replyText);
    existingServiceOnRunCompleted?.(run, request, replyText);
    const requestRecord = request && typeof request === 'object' ? (request as Record<string, unknown>) : {};
    const messageUser = Array.isArray(requestRecord.messages)
      ? (requestRecord.messages as Array<{ role?: string; content?: string }>).find(
          (message) => message?.role === 'user',
        )?.content
      : '';
    const runRecord = (run && typeof run === 'object' ? run : {}) as Record<string, unknown>;
    const userMessage = String(
      requestRecord.text || requestRecord.input || runRecord.input || messageUser || '',
    ).trim();
    const surface = requestRecord.surface || requestRecord.channel || 'runtime';
    const sessionId = run?.sessionId || run?.id || undefined;
    if (userMessage) {
      const toolExecutions: ProductSurfaceToolExecution[] = (runRecord.events && Array.isArray(runRecord.events)
        ? (runRecord.events as Array<{ kind?: string; title?: string; status?: string; detail?: string; metadata?: Record<string, unknown> }>)
        : [])
        .filter((e) => e.kind === 'tool' || String(e.title || '').toLowerCase().includes('tool'))
        .map((e) => ({
          toolName: String(e.metadata?.toolName || e.title || 'unknown'),
          status: e.status === 'failed' ? 'error' as const : 'success' as const,
          errorSnippet: e.detail || undefined,
          paramsSummary: typeof e.metadata?.params === 'string' ? e.metadata.params : undefined,
        }));

      getProductSurfaceRuntime(config.projectRoot).scheduleSuccessfulTurn({
        turnId: `turn-${String(run?.id || Date.now().toString(36))}`,
        sessionId: sessionId || null,
        userId: (runRecord.userId as string | undefined) || (requestRecord.userId as string | undefined) || undefined,
        userMessage: String(userMessage).slice(0, 5000),
        assistantText: replyText.slice(0, 5000),
        toolExecutions,
        surface: String(surface),
      });
    }
    try {
      // captureConversationTurn no-ops when ZAVORTH_CONTINUUM_CAPTURE=0.
      captureConversationTurn({
        sessionId: sessionId || null,
        userMessage: userMessage ? String(userMessage).slice(0, 8000) : null,
        assistantMessage: replyText ? String(replyText).slice(0, 8000) : null,
        surface: String(surface || 'runtime'),
        runtimeDir: config.runtimeDir,
        dbPath: config.dbPath || null,
        source: 'AgentRunService.onRunCompleted',
        metadata: {
          runId: run?.id || null,
        },
      });
    } catch (error: unknown) {
      logger.warn('[Session Continuum] local appendTurn failed', error);
    }
  };
  logRepo.log('info', 'TurnCapture', 'User model turn capture active.');
  logRepo.log('info', 'SessionContinuum', `local session continuum store: ${sessionContinuum.getStorePath()}`);
}
