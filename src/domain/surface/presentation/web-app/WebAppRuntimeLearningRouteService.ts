import * as http from 'http';
import * as os from 'node:os';
import * as path from 'node:path';

import { ExperienceSkillLearningLoopService } from '../../../execution/application/ExperienceSkillLearningLoopService.js';
import { isLoopbackRemoteAddress, resolveLearningLoopApiUserId, isLearningWriteAllowed } from '../../../security/application/ZavorthLearningWriteAuth.js';
import { LocalEmbeddingService } from '../../../memory/infrastructure/embeddings/LocalEmbeddingService.js';
import { LearningGraphSqliteStore } from './LearningGraphSqliteStore.js';
import {
  HybridVectorSimilarityProvider,
  WebAppRuntimeLearningGraphService,
  type SemanticDocument,
} from './WebAppRuntimeLearningGraphService.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import type { WebAppRuntimeStateRouteHelpers } from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeLearningRouteService {
  private graphService: WebAppRuntimeLearningGraphService | null = null;
  private sqliteStore: LearningGraphSqliteStore | null = null;
  private similarityProvider: HybridVectorSimilarityProvider | null = null;
  private stopWatching: (() => void) | null = null;

  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  private getGraphService(): WebAppRuntimeLearningGraphService {
    if (this.graphService) return this.graphService;

    const dbPath = path.join(os.homedir(), '.zavorth', 'skills', 'learning-graph.sqlite');
    const sqliteStore = new LearningGraphSqliteStore(dbPath);
    const similarityProvider = new HybridVectorSimilarityProvider({
      vectorCache: sqliteStore,
      embedder: new LocalEmbeddingService(),
    });
    const svc = new WebAppRuntimeLearningGraphService({
      snapshotStore: sqliteStore,
      similarityProvider,
    });

    this.sqliteStore = sqliteStore;
    this.similarityProvider = similarityProvider;
    this.stopWatching = svc.watchSkillRoots();
    this.graphService = svc;
    return svc;
  }

  public dispose(): void {
    this.stopWatching?.();
    this.stopWatching = null;
    this.sqliteStore?.close();
    this.sqliteStore = null;
  }

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
    helpers: WebAppRuntimeStateRouteHelpers,
  ): Promise<boolean> {
    if (pathname === '/api/learning-loop' && req.method === 'GET') {
      try {
        // Prefer session identity. local UI ids (control/desktop) only on loopback socket peer.
        const requestedUserId = String(url.searchParams.get('userId') || '').trim();
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(
            res,
            {
              ok: false,
              error: resolved.error,
              detail:
                resolved.error === 'auth_required'
                  ? 'Authenticated session required when Control is network-exposed (non-loopback).'
                  : 'Arbitrary userId is not allowed without authenticated session.',
            },
            status,
          );
          return true;
        }
        const userId = resolved.userId;
        const loop = new ExperienceSkillLearningLoopService();
        const status = loop.buildStatusSnapshot(userId);
        const drafts = loop.listDrafts(userId, 50);
        deps.writeJson(
          res,
          {
            ok: true,
            ...status,
            drafts: status.drafts,
            count: status.drafts,
            workflowsLearned: status.workflowsLearned,
            badge: status.badge,
            latestTitle: status.lastSkillTitle || drafts[0]?.title || null,
            latest: status.lastSkillTitle || drafts[0]?.title || null,
            items: drafts.slice(0, 8).map((d) => ({
              id: d.id,
              title: d.title,
              useCount: d.useCount,
              revisions: d.revisions || 0,
              tools: d.tools,
            })),
          },
          200,
        );
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          500,
        );
        return true;
      }
    }

    // One-click promote for Control/Desktop skill drafts (/learn promote N — not /learning candidates).
    if (pathname === '/api/learning-loop/promote' && req.method === 'POST') {
      try {
        const body = (await deps.readJsonBody(req).catch(() => ({}))) as Record<string, unknown>;
        const requestedUserId = String(body?.userId || url.searchParams.get('userId') || '').trim();
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(
            res,
            {
              ok: false,
              error: resolved.error,
              detail:
                resolved.error === 'auth_required'
                  ? 'Authenticated session required when Control is network-exposed (non-loopback).'
                  : 'Arbitrary userId is not allowed without authenticated session.',
            },
            status,
          );
          return true;
        }
        const userId = resolved.userId;
        const dryRun = body?.dryRun === true || body?.dryRun === 'true' || body?.dryRun === 1;
        // Prefer 1-based ordinal from list order (promote 1 = first draft). Optional exact draftId.
        const ordinalRaw = body?.ordinal ?? body?.n ?? null;
        const ordinalNum = ordinalRaw == null || ordinalRaw === '' ? NaN : Number(ordinalRaw);
        const draftIdRaw = String(body?.draftId || body?.id || body?.ref || '').trim();
        let ref = '';
        if (Number.isFinite(ordinalNum) && ordinalNum >= 1) {
          ref = String(Math.floor(ordinalNum));
        } else if (draftIdRaw) {
          ref = draftIdRaw;
        }
        if (!ref) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'missing_draft_ref',
              detail: 'Provide ordinal (1-based from /learn list) or draftId.',
            },
            400,
          );
          return true;
        }
        // Real promote is a durable learning write; dry-run is read-only preview.
        if (!dryRun) {
          const writeAllowed = isLearningWriteAllowed({
            surface: isLoopback ? 'control' : 'control-api',
            userId,
            allowLearningWrite: isLoopback || Boolean(authUserId) || null,
            // resolved.ok already proved auth session or loopback local UI identity above.
            actorRole: 'owner',
          });
          if (!writeAllowed) {
            deps.writeJson(
              res,
              {
                ok: false,
                error: 'learning_write_denied',
                detail: 'Learning write not allowed for this actor/surface.',
              },
              403,
            );
            return true;
          }
        }
        const loop = new ExperienceSkillLearningLoopService();
        const result = loop.promote(userId, ref, { dryRun });
        if (!result.ok) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'promote_failed',
              detail: result.text || 'Promote failed.',
              dryRun: Boolean(result.dryRun),
              draftId: result.draftId || null,
              title: result.title || null,
              ordinal: Number.isFinite(ordinalNum) && ordinalNum >= 1 ? Math.floor(ordinalNum) : null,
              fallbackCommand:
                Number.isFinite(ordinalNum) && ordinalNum >= 1
                  ? `/learn promote ${Math.floor(ordinalNum)}${dryRun ? ' --dry-run' : ''}`
                  : '/learn list',
            },
            400,
          );
          return true;
        }
        deps.writeJson(
          res,
          {
            ok: true,
            dryRun: Boolean(result.dryRun),
            text: result.text,
            draftId: result.draftId || null,
            title: result.title || null,
            skillName: result.skillName || null,
            runtimeSkillPath: result.runtimeSkillPath || null,
            auditDest: result.auditDest || null,
            loaderReady: result.loaderReady ?? null,
            ordinal: Number.isFinite(ordinalNum) && ordinalNum >= 1 ? Math.floor(ordinalNum) : null,
            plane: 'experience-skill-drafts',
            note: '/learn promote (skill drafts) — not /learning candidates',
          },
          200,
        );
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/web/learning' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const snapshot = await deps.buildLearningPlaneSnapshot(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          snapshot: snapshot || {
            generatedAt: new Date().toISOString(),
            summary: {
              total: 0,
              pending: 0,
              approved: 0,
              rejected: 0,
              promoted: 0,
              published: 0,
              quarantined: 0,
              highConfidence: 0,
            },
            candidates: [],
            narrative: {
              headline: 'Learning plane unavailable.',
              operatorSummary: 'The current runtime did not load the learning plane.',
            },
          },
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/learning/actions' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const candidateId = String(body?.candidateId || '').trim();
      const actionId = String(body?.actionId || '')
        .trim()
        .toLowerCase();
      if (!candidateId) {
        deps.writeJson(res, { ok: false, error: 'candidateId required.' }, 400);
        return true;
      }
      if (!['approve', 'reject', 'promote'].includes(actionId)) {
        deps.writeJson(res, { ok: false, error: 'actionId invalid para learning plane.' }, 400);
        return true;
      }
      const execution = await deps.executeLearningAction({
        candidateId,
        actionId: actionId as 'approve' | 'reject' | 'promote',
      });
      deps.writeJson(res, { ok: true, execution }, 200);
      return true;
    }

    if (pathname === '/api/web/learning/metrics' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const metrics = await deps.buildLearningPlaneMetrics(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          metrics: metrics || {
            generatedAt: new Date().toISOString(),
            summary: {
              totalCandidates: 0,
              acceptedRate: 0,
              rejectedRate: 0,
              promotedRate: 0,
              averageScore: 0,
            },
            counts: {
              pending: 0,
              approved: 0,
              rejected: 0,
              promoted: 0,
              published: 0,
              quarantined: 0,
              highConfidence: 0,
            },
          },
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/memory/procedures' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const procedures = await deps.readLayeredMemoryProcedures(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          procedures: procedures || {
            generatedAt: new Date().toISOString(),
            total: 0,
            data: [],
          },
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/memory/metrics' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const metrics = await deps.readLayeredMemoryMetrics(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          metrics: metrics || {
            generatedAt: new Date().toISOString(),
            summary: {
              totalEntries: 0,
              episodic: 0,
              semantic: 0,
              procedural: 0,
              averageBudgetUsage: 0,
              pressure: 'ok',
            },
            budgets: {
              perLayer: 0,
              episodicUsage: 0,
              semanticUsage: 0,
              proceduralUsage: 0,
            },
            procedures: {
              total: 0,
              trustedLocal: 0,
              learnedDraft: 0,
              implicit: 0,
            },
          },
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/memory/search' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const query = String(url.searchParams.get('q') || '').trim();
      const limitValue = Number(url.searchParams.get('limit'));
      const search = await deps.searchLayeredMemory({
        sessionId,
        query,
        limit: Number.isFinite(limitValue) ? limitValue : undefined,
      });
      deps.writeJson(
        res,
        {
          ok: true,
          search: search || {
            generatedAt: new Date().toISOString(),
            query,
            total: 0,
            data: [],
          },
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/memory/recall' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const query = String(url.searchParams.get('q') || url.searchParams.get('query') || '').trim();
      const limitValue = Number(url.searchParams.get('limit'));
      const recall = await helpers.previewGatewayMemoryRecall({
        sessionId,
        query,
        limit: Number.isFinite(limitValue) ? limitValue : undefined,
      });
      deps.writeJson(res, recall, 200);
      return true;
    }

    if (pathname === '/api/web/memory/sources' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const sources = await helpers.listGatewayMemorySources({ sessionId });
      deps.writeJson(res, sources, 200);
      return true;
    }

    if (pathname === '/api/learning/graph' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const memResult = (await helpers.listGatewayMemorySources({ sessionId }).catch(() => ({}))) as {
        readonly sources?: ReadonlyArray<{
          readonly title?: string;
          readonly label?: string;
          readonly source?: string;
          readonly content?: string;
          readonly snippet?: string;
          readonly timestamp?: number | null;
        }>;
      };
      const graphService = this.getGraphService();
      const sources = Array.isArray(memResult?.sources) ? memResult.sources : [];
      const graph = graphService.buildGraph(sources);
      if (this.similarityProvider) {
        const warmDocs: SemanticDocument[] = graph.nodes.map((n) => ({
          id: n.id,
          text: `${n.label} ${n.category}`,
        }));
        void this.similarityProvider.warmEmbeddings(warmDocs).catch(() => undefined);
      }
      deps.writeJson(res, graph, 200);
      return true;
    }

    if (pathname === '/api/learning/node' && req.method === 'GET') {
      const nodeId = String(url.searchParams.get('id') || '').trim();
      if (!nodeId) {
        deps.writeJson(res, { ok: false, error: 'id required' }, 400);
        return true;
      }
      const sessionId = deps.resolveSessionId(url);
      const memResult = (await helpers.listGatewayMemorySources({ sessionId }).catch(() => ({}))) as {
        readonly sources?: ReadonlyArray<{
          readonly title?: string;
          readonly label?: string;
          readonly content?: string;
          readonly snippet?: string;
        }>;
      };
      const graphService = this.getGraphService();
      const detail = graphService.getNodeDetail(nodeId, Array.isArray(memResult?.sources) ? memResult.sources : []);
      if (!detail) {
        deps.writeJson(res, { ok: false, error: 'not_found' }, 404);
        return true;
      }
      deps.writeJson(res, detail, 200);
      return true;
    }

    if (pathname === '/api/learning/node' && (req.method === 'PUT' || req.method === 'DELETE')) {
      const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
      const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
      const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
      const resolved = resolveLearningLoopApiUserId({
        requestedUserId: '',
        authUserId,
        allowLocalUiWithoutAuth: isLoopback,
      });
      if (
        resolved.ok === false ||
        !isLearningWriteAllowed({
          surface: isLoopback ? 'control' : 'control-api',
          userId: resolved.userId,
          allowLearningWrite: isLoopback || Boolean(authUserId) || null,
          actorRole: 'owner',
        })
      ) {
        deps.writeJson(res, { ok: false, message: 'Authentication required' }, 401);
        return true;
      }
      const body = await deps.readJsonBody(req);
      const nodeId = String(body?.id || '').trim();
      const graphService = this.getGraphService();
      if (req.method === 'PUT') {
        const content = typeof body?.content === 'string' ? body.content : '';
        const result = graphService.editNode(nodeId, content);
        deps.writeJson(res, result, result.ok ? 200 : 400);
        return true;
      }
      const result = graphService.archiveSkillNode(nodeId);
      deps.writeJson(res, result, result.ok ? 200 : 400);
      return true;
    }

    if (pathname === '/api/learning/usage' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const skillId = String(body?.id || '').trim();
      if (!skillId) {
        deps.writeJson(res, { ok: false, error: 'id required' }, 400);
        return true;
      }
      const graphService = this.getGraphService();
      const record = graphService.recordSkillUsage(skillId);
      deps.writeJson(res, { ok: true, record }, 200);
      return true;
    }

    return false;
  }
}
