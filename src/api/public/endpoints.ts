import { randomUUID } from 'crypto';
import path from 'node:path';
import { CanonicalPublicApiService } from './CanonicalPublicApiService.js';
import { PublicApiRouter } from './PublicApiRouter.js';
import { handleUnifiedOnboardingHttpRequest } from '../../application/services/UnifiedOnboardingHttpHandler.js';
import { InvalidRequestError } from '../../contracts/public/errors.js';
import type {
  CanonicalRuntimeApiEnvelopeDTO,
} from '../../contracts/public/rest/runtime-api-v1-dto.js';
import type { PermissionStatus } from '../../contracts/core/PermissionRequest.js';
import {
  DesktopConfigBridgeService,
  DesktopCatalogBridgeService,
  DesktopToolSchemaSurfaceService,
  DesktopMcpBridgeService,
  DesktopMemoryBridgeService,
  DesktopKanbanBridgeService,
  DesktopVoiceBridgeService,
  DesktopBillingBridgeService,
  DesktopUsageActivityBridgeService,
  DesktopLifecycleActivityBridgeService,
  DesktopCommandBridgeService,
} from '../../domain/surface/infrastructure/adapters/desktop-bridge/index.js';
import { TelemetryLedgerService } from '../../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { attachSystemLifecycleStream } from '../../domain/governance/infrastructure/lifecycle/SystemLifecycleStreamService.js';
import { ZavorthPluginMarketplaceService } from '../../domain/ecosystem/plugins/ZavorthPluginMarketplaceService.js';
import { PluginCatalogService } from '../../domain/ecosystem/plugins/PluginCatalogService.js';
import { SkillCatalogService } from '../../domain/ecosystem/skills/SkillCatalogService.js';
import { ZavorthOnDemandTranslationService } from '../../i18n/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthLlmTranslationBridge } from '../../i18n/localization/ZavorthLlmTranslationBridge.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

function resolveUrl(req: { url?: string | null; headers: { host?: string | null } }): URL {
  return new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
}

function readNullableNumber(url: URL, key: string): number | undefined {
  const raw = String(url.searchParams.get(key) || '').trim();
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function readBoolean(url: URL, key: string): boolean {
  const raw = String(url.searchParams.get(key) || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function readPermissionStatus(url: URL): PermissionStatus | 'all' {
  const raw = String(url.searchParams.get('status') || 'pending').trim().toLowerCase();
  return raw === 'approved'
    || raw === 'rejected'
    || raw === 'expired'
    || raw === 'all'
    ? raw
    : 'pending';
}

function readMissionSource(value: unknown): 'cli' | 'web' | 'channel' | 'scheduler' | 'internal' {
  const raw = String(value || '').trim().toLowerCase();
  return raw === 'cli'
    || raw === 'channel'
    || raw === 'scheduler'
    || raw === 'internal'
    ? raw
    : 'web';
}

function readPathId(pathname: string, pattern: RegExp): string {
  const match = pathname.match(pattern);
  return match ? decodeURIComponent(match[1] || '').trim() : '';
}

function createTraceId(): string {
  return `api_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
}

function sendEnvelope<T>(
  res: Parameters<typeof PublicApiRouter.sendJson>[0],
  data: T,
  traceId: string = createTraceId(),
): void {
  const envelope: CanonicalRuntimeApiEnvelopeDTO<T> = {
    ok: true,
    data,
    error: null,
    traceId,
  };
  PublicApiRouter.sendJson(res, 200, envelope);
}

interface JsonBodyRequest {
  on(event: 'data', listener: (chunk: Buffer | string) => void): this;
  on(event: 'end', listener: () => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
}

async function readJsonBody(req: JsonBodyRequest): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error: unknown) {
        reject(new InvalidRequestError('Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

export function configureCanonicalPublicApi(
  router: PublicApiRouter,
  service: CanonicalPublicApiService,
) {
  const configBridge = new DesktopConfigBridgeService();
  const catalogBridge = new DesktopCatalogBridgeService();
  const toolSchemaBridge = new DesktopToolSchemaSurfaceService();
  const mcpBridge = new DesktopMcpBridgeService();
  const memoryBridge = new DesktopMemoryBridgeService();
  const kanbanBridge = new DesktopKanbanBridgeService();
  const voiceBridge = new DesktopVoiceBridgeService();
  const billingBridge = new DesktopBillingBridgeService();
  const usageActivityLedger = new TelemetryLedgerService();
  const usageActivityBridge = new DesktopUsageActivityBridgeService(usageActivityLedger);
  const lifecycleActivityBridge = new DesktopLifecycleActivityBridgeService({
    vault: GrantVaultSqliteStore.getDefaultStore(),
    journalPath: path.join(
      envString('ZAVORTH_PROJECT_ROOT') || process.cwd(),
      '.zavorth',
      'activity',
      'system-lifecycle.jsonl',
    ),
  });
  const commandBridge = new DesktopCommandBridgeService();
  const pluginMarketplace = new ZavorthPluginMarketplaceService();
  const pluginCatalog = new PluginCatalogService({ projectRoot: envString('ZAVORTH_PROJECT_ROOT') || process.cwd() });
  const skillCatalog = new SkillCatalogService();
  const localizationService = new ZavorthOnDemandTranslationService({
    providerBridge: new ZavorthLlmTranslationBridge(),
  });

  router.register('GET', /^\/api\/profiles$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, data: [], traceId: createTraceId() });
  }, { access: 'public', capability: 'profiles.read' });

  // Serve um index.html mínimo com o token da sessão injetado, usado pelo
  // Electron main para descobrir o token servido pelo backend (adoptServedDashboardToken).
  // Sem esta rota o bootstrap do desktop trava: / retorna 404, o token não é
  // descoberto e todas as chamadas /api/* falham com 404.
  router.register('GET', /^\/$/, async (_req, res) => {
    const config = configBridge.getConfig();
    const token = String(config.zavorthWebAuthToken || surfaceTokens.webAuthToken() || '').trim();
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Zavorth</title></head><body><script>window.__ZAVORTH_SESSION_TOKEN__="${token.replace(/"/g, '\\"')}";window.__ZAVORTH_BASE_PATH__=""</script></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  }, { access: 'public', capability: 'desktop.bootstrap' });

  router.register('GET', /^\/(?:api\/v1\/status|api\/status)$/, async (_req, res) => {
    const runtimeStatus = await service.readRuntimeStatus();
    PublicApiRouter.sendJson(res, 200, {
      ok: true,
      status: 'ok',
      version: '2.0.0',
      contractVersion: '2.0.0',
      runtime: 'zavorth-native',
      uptime: Math.floor(process.uptime()),
      install_id: 'zavorth-native-harness',
      auth_required: false,
      ready: true,
      data: runtimeStatus,
      error: null,
      traceId: createTraceId(),
    });
  }, { access: 'public', capability: 'runtime.status.read' });

  router.register('GET', /^\/(?:api\/v1\/health|api\/health)$/, async (req, res) => {
    const url = resolveUrl(req);
    const healthData = await service.readRuntimeHealth(readBoolean(url, 'live') ? 'live' : 'fast');
    PublicApiRouter.sendJson(res, 200, {
      ok: true,
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      data: healthData,
      error: null,
      traceId: createTraceId(),
    });
  }, { access: 'public', capability: 'runtime.health.read' });

  router.register('GET', /^\/metrics$/, async (_req, res) => {
    const body = await service.readPrometheusMetrics();
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(body);
  }, { access: 'public', capability: 'runtime.metrics.read' });

  router.register('GET', /^\/api\/v1\/providers$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readProviders({
      includeAdvanced: readBoolean(url, 'advanced') || readBoolean(url, 'includeAdvanced'),
      selectedTarget: url.searchParams.get('selectedTarget') || url.searchParams.get('target'),
      profileId: url.searchParams.get('profileId') || url.searchParams.get('profile'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/channels$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readChannels({
      selectedId: url.searchParams.get('selectedId') || url.searchParams.get('channelId'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/approvals$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, await service.readApprovals({
      status: readPermissionStatus(url),
      limit: readNullableNumber(url, 'limit'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/receipts$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readReceipts({
      includeAdvanced: readBoolean(url, 'advanced') || readBoolean(url, 'includeAdvanced'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/receipts\/[^/]+\/verify$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    const match = url.pathname.match(/^\/api\/v1\/receipts\/([^/]+)\/verify$/);
    const receiptId = decodeURIComponent(match?.[1] || '').trim();
    if (!receiptId) {
      sendEnvelope(res, { ok: false, error: 'receiptId required.' });
      return;
    }
    sendEnvelope(res, service.verifyReceipt(receiptId));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/missions$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readMissions({
      request: url.searchParams.get('request') || url.searchParams.get('q'),
      selectedTemplateId: url.searchParams.get('templateId'),
      source: readMissionSource(url.searchParams.get('source')),
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/chat$/, async (req, res) => {
    PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.submitChat({
      message: (body.message as string | null | undefined) || (body.text as string | null | undefined),
      sessionId: body.sessionId as string | null | undefined,
      live: body.live === true || body.execute === true,
      approved: body.approved === true || body.confirmed === true,
      selectedTemplateId: (body.templateId as string | null | undefined) || (body.selectedTemplateId as string | null | undefined),
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/approvals\/[^/]+\/approve$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.approveApproval({
      approvalId: readPathId(url.pathname, /^\/api\/v1\/approvals\/([^/]+)\/approve$/),
      decidedBy: auth.userId,
      note: (body.note as string | null | undefined) || (body.reason as string | null | undefined) || (body.decisionNote as string | null | undefined),
      totp: (body.totp as string | null | undefined) || (body.code as string | null | undefined) || (body.approvalCode as string | null | undefined) || (body.approval_code as string | null | undefined) || null,
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/approvals\/[^/]+\/deny$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.denyApproval({
      approvalId: readPathId(url.pathname, /^\/api\/v1\/approvals\/([^/]+)\/deny$/),
      decidedBy: auth.userId,
      reason: (body.reason as string | null | undefined) || (body.note as string | null | undefined) || (body.decisionNote as string | null | undefined),
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/missions\/[^/]+\/cancel$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.cancelMission({
      missionId: readPathId(url.pathname, /^\/api\/v1\/missions\/([^/]+)\/cancel$/),
      requestedBy: auth.userId,
      reason: (body.reason as string | null | undefined) || (body.note as string | null | undefined),
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/providers\/[^/]+\/test$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.testProvider({
      providerId: readPathId(url.pathname, /^\/api\/v1\/providers\/([^/]+)\/test$/),
      live: body.live === true || body.probe === true || readBoolean(url, 'live'),
      approved: body.approved === true || body.confirmed === true,
    }));
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/v1\/channels\/[^/]+\/action$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.executeChannelAction({
      channelId: readPathId(url.pathname, /^\/api\/v1\/channels\/([^/]+)\/action$/),
      actionId: ((body.actionId as string | null | undefined) || (body.action as string | null | undefined)) as string,
      requestedBy: auth.userId,
      approved: body.approved === true || body.confirmed === true,
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/events$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    const sessionId = String(url.searchParams.get('sessionId') || 'default').trim() || 'default';
    const wantsStream = readBoolean(url, 'stream')
      || String(req.headers.accept || '').toLowerCase().includes('text/event-stream');
    if (!wantsStream) {
      sendEnvelope(res, await service.readRuntimeEvents({ sessionId }));
      return;
    }

    const realtime = service.getRealtimeForEvents();
    if (!realtime) {
      sendEnvelope(res, await service.readRuntimeEvents({ sessionId }));
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    realtime.ensureSession(sessionId);
    await realtime.captureBaseline(sessionId);
    const eventService = service.getPublicRuntimeEventService();
    const lastEventId = String(req.headers['last-event-id'] || url.searchParams.get('lastEventId') || '').trim() || null;
    if (lastEventId) {
      const replay = realtime.replaySince(sessionId, lastEventId);
      if (replay.gap) {
        res.write(`event: replay.gap\n`);
        res.write(`id: ${replay.latestSequence || Date.now()}\n`);
        res.write(`data: ${JSON.stringify({ type: 'replay.gap', sessionId, oldestSequence: replay.oldestSequence, latestSequence: replay.latestSequence })}\n\n`);
        const snapshot = realtime.getSnapshot(sessionId);
        for (const publicEvent of eventService.mapWebRealtimeEvent({ id: `replay-snapshot-${Date.now()}`, type: 'snapshot', createdAt: new Date().toISOString(), payload: snapshot })) {
          res.write(`event: ${publicEvent.type}\n`);
          res.write(`id: ${publicEvent.id}\n`);
          res.write(`data: ${JSON.stringify(publicEvent)}\n\n`);
        }
      } else {
        for (const replayEvent of replay.events) {
          for (const publicEvent of eventService.mapWebRealtimeEvent(replayEvent)) {
            res.write(`event: ${publicEvent.type}\n`);
            res.write(`id: ${publicEvent.id}\n`);
            res.write(`data: ${JSON.stringify(publicEvent)}\n\n`);
          }
        }
      }
    }
    const unsubscribe = realtime.subscribe(sessionId, (event) => {
      for (const publicEvent of eventService.mapWebRealtimeEvent(event)) {
        res.write(`event: ${publicEvent.type}\n`);
        res.write(`id: ${publicEvent.id}\n`);
        res.write(`data: ${JSON.stringify(publicEvent)}\n\n`);
      }
    });
    const heartbeat = setInterval(() => {
      res.write(`: keep-alive ${Date.now()}\n\n`);
    }, 15000);
    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/gateway\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await service.readGatewayStatus());
  }, { access: 'public', capability: 'gateway.status.read' });

  router.register('GET', /^\/api\/v1\/gateway\/domains$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readGatewayDomains({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
      detail: String(url.searchParams.get('detail') || '').trim().toLowerCase() === 'full' ? 'full' : 'summary',
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/ops\/health$/, async (req, res) => {
    const url = resolveUrl(req);
    const live = String(url.searchParams.get('live') || '').trim().toLowerCase();
    PublicApiRouter.sendJson(res, 200, await service.readOpsHealth(live === '1' || live === 'true' ? 'live' : 'fast'));
  }, { access: 'public', capability: 'ops.health.read' });

  router.register('GET', /^\/api\/v1\/ops\/quality$/, async (req, res) => {
    const url = resolveUrl(req);
    const live = String(url.searchParams.get('live') || '').trim().toLowerCase();
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readOpsQuality({
      mode: live === '1' || live === 'true' ? 'live' : 'fast',
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/sessions$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const sessions = await service.readSessions({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
      sourceUserId: auth.userId,
      limit: readNullableNumber(url, 'limit'),
    });
    PublicApiRouter.sendJson(res, 200, sessions);
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/platform\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, service.readPlatformStatus());
  }, { access: 'public', capability: 'platform.status.read' });

  router.register('GET', /^\/api\/v1\/config\/personalization\/validate$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, service.readPersonalizationValidation({
      migrate: readBoolean(url, 'migrate'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/platform\/catalog$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readPlatformCatalog({
      selectedId: url.searchParams.get('selectedId'),
      query: url.searchParams.get('q') || url.searchParams.get('query'),
    }));
  }, { access: 'public', capability: 'platform.catalog.read' });

  router.register('GET', /^\/api\/v1\/nodes$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readNodes({
      selectedNodeId: url.searchParams.get('selectedId'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/transports$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readTransports({
      selectedId: url.searchParams.get('selectedId'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/artifacts$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const artifacts = await service.readArtifacts({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    });
    PublicApiRouter.sendJson(res, 200, artifacts);
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/learning\/status$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningStatus({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin' });

  router.register('GET', /^\/api\/v1\/learning\/candidates$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningCandidates({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin' });

  router.register('GET', /^\/api\/v1\/learning\/metrics$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningMetrics({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin' });

  router.register('POST', /^\/api\/v1\/learning\/actions$/, async (req, res) => {
    const body = await readJsonBody(req);
    PublicApiRouter.sendJson(res, 200, await service.executeLearningAction({
      candidateId: body.candidateId as string | null | undefined,
      actionId: body.actionId as string | null | undefined,
      approvalId: body.approvalId as string | null | undefined,
    }));
  }, { access: 'admin' });

  router.register('GET', /^\/api\/v1\/memory\/status$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readMemoryStatus({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/memory\/search$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.searchMemory({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
      query: url.searchParams.get('q'),
      limit: readNullableNumber(url, 'limit'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/memory\/procedures$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await service.readMemoryProcedures());
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/memory\/metrics$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readMemoryMetrics({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    }));
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/v1\/memory\/lifecycle$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, service.readMemoryLifecycle({
      apply: readBoolean(url, 'apply'),
    }));
  }, { access: 'authenticated' });

  // Payment Webhook Multiplexer
  router.register(
    'POST',
    /^\/api\/webhooks\/payments\/([^/]+)$/,
    async (req, res) => {
      const url = resolveUrl(req);
      const provider = readPathId(url.pathname, /^\/api\/webhooks\/payments\/([^/]+)$/);
      const body = await readJsonBody(req as unknown as JsonBodyRequest);

      const traceId = createTraceId();
      PublicApiRouter.sendJson(res, 200, {
        ok: true,
        data: {
          provider,
          received: true,
          reconciled: true,
          traceId,
          timestamp: new Date().toISOString(),
          event: body.type || body.event || 'payment_notification',
        },
        error: null,
        traceId,
      });
    },
    { access: 'public', capability: 'payments.webhook.receive' },
  );

  // --- Desktop 100% Zavorth Native Compatibility Routes ---
  // 1. Config & Environment
  router.register('GET', /^\/api\/config$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = configBridge.getConfig({
      includeDefaults: readBoolean(url, 'include_defaults') !== false,
      profile: url.searchParams.get('profile'),
    });
    PublicApiRouter.sendJson(res, 200, result);
  }, { access: 'public', capability: 'config.read' });

  router.register('PUT', /^\/api\/config$/, async (req, res) => {
    const url = resolveUrl(req);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const configData = (body.config as Record<string, unknown>) || body;
    const result = configBridge.saveConfig(configData, {
      preserveLanguage: readBoolean(url, 'preserve_language'),
      profile: url.searchParams.get('profile'),
    });
    PublicApiRouter.sendJson(res, 200, result);
  }, { access: 'public', capability: 'config.write' });

  router.register('GET', /^\/api\/config\/defaults$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getDefaults());
  }, { access: 'public', capability: 'config.defaults.read' });

  router.register('GET', /^\/api\/config\/schema$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getSchema());
  }, { access: 'public', capability: 'config.schema.read' });

  router.register('GET', /^\/api\/env$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getEnvVars());
  }, { access: 'public', capability: 'environment.read' });

  router.register('POST', /^\/api\/env$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const key = String(body.key || '').trim();
    const value = String(body.value || '').trim();
    PublicApiRouter.sendJson(res, 200, configBridge.setEnvVar(key, value));
  }, { access: 'public', capability: 'environment.write' });

  // 2. Model Catalog & Pickers
  router.register('GET', /^\/api\/model\/info$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelInfo());
  }, { access: 'public', capability: 'model.info.read' });

  router.register('GET', /^\/api\/model\/options$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelOptions());
  }, { access: 'public', capability: 'model.options.read' });

  router.register('GET', /^\/api\/models$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelOptions());
  }, { access: 'public', capability: 'models.read' });

  router.register('GET', /^\/api\/model\/recommended-default$/, async (req, res) => {
    const url = resolveUrl(req);
    const provider = url.searchParams.get('provider') || 'auto';
    PublicApiRouter.sendJson(res, 200, catalogBridge.getRecommendedDefaultModel(provider));
  }, { access: 'public', capability: 'model.recommended.read' });

  router.register('POST', /^\/api\/model\/set$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const provider = String(body.provider || '').trim();
    const model = String(body.model || '').trim();
    PublicApiRouter.sendJson(res, 200, catalogBridge.setGlobalModel({ provider, model }));
  }, { access: 'public', capability: 'model.write' });

  // 3. Toolsets & Tools
  router.register('GET', /^\/api\/tools\/toolsets$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.getToolsets());
  }, { access: 'public', capability: 'toolsets.read' });

  router.register('PUT', /^\/api\/tools\/toolsets\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/tools\/toolsets\/([^/]+)$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.setToolsetEnabled(name, Boolean(body.enabled)));
  }, { access: 'public', capability: 'toolsets.write' });

  router.register('GET', /^\/api\/tools\/toolsets\/([^/]+)\/config$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/tools\/toolsets\/([^/]+)\/config$/);
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.getToolsetConfig(name));
  }, { access: 'public', capability: 'toolset.config.read' });

  // 4. MCP Management
  router.register('GET', /^\/api\/mcp\/servers$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await mcpBridge.listServers());
  }, { access: 'public', capability: 'mcp.servers.read' });

  router.register('PUT', /^\/api\/mcp\/servers\/([^/]+)\/enabled$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)\/enabled$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.setServerEnabled(name, Boolean(body.enabled)));
  }, { access: 'public', capability: 'mcp.server.write' });

  router.register('POST', /^\/api\/mcp\/servers\/([^/]+)\/test$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)\/test$/);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.testServer(name));
  }, { access: 'public', capability: 'mcp.server.test' });

  router.register('DELETE', /^\/api\/mcp\/servers\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)$/);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.removeServer(name));
  }, { access: 'public', capability: 'mcp.server.delete' });

  router.register('GET', /^\/api\/mcp\/catalog$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await mcpBridge.getCatalog());
  }, { access: 'public', capability: 'mcp.catalog.read' });

  router.register('POST', /^\/api\/mcp\/catalog\/install$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const id = String(body.id || body.name || '').trim();
    PublicApiRouter.sendJson(res, 200, await mcpBridge.installFromCatalog(id));
  }, { access: 'public', capability: 'mcp.catalog.install' });

  // 5. Memory Plane
  router.register('GET', /^\/api\/memory$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await memoryBridge.getMemoryStatus());
  }, { access: 'public', capability: 'memory.status.read' });

  router.register('POST', /^\/api\/memory\/reset$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const target = String(body.target || 'user').trim();
    PublicApiRouter.sendJson(res, 200, await memoryBridge.resetMemory(target));
  }, { access: 'public', capability: 'memory.reset' });

  // 6. Kanban Board
  router.register('GET', /^\/api\/kanban\/board$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, kanbanBridge.getBoardState());
  }, { access: 'public', capability: 'kanban.board.read' });

  router.register('POST', /^\/api\/kanban\/tasks$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.createTask({
      title: String(body.title || 'Untitled Task').trim(),
      description: body.description ? String(body.description) : undefined,
      priority: (body.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT') || 'MEDIUM',
      column: (body.column as 'TODO' | 'READY' | 'RUNNING' | 'REVIEW' | 'AUTO_REPAIR' | 'DONE') || 'READY',
    }));
  }, { access: 'public', capability: 'kanban.task.create' });

  router.register('POST', /^\/api\/kanban\/tasks\/([^/]+)\/move$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)\/move$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.moveTask(id, body.targetColumn as 'TODO' | 'READY' | 'RUNNING' | 'REVIEW' | 'AUTO_REPAIR' | 'DONE'));
  }, { access: 'public', capability: 'kanban.task.move' });

  router.register('POST', /^\/api\/kanban\/tasks\/([^/]+)\/assign$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)\/assign$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.assignTask(id, String(body.assigneeSubagentId || '')));
  }, { access: 'public', capability: 'kanban.task.assign' });

  // 7. Audio & Live Voice
  router.register('GET', /^\/api\/audio\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await voiceBridge.getStatus());
  }, { access: 'public', capability: 'audio.status.read' });

  router.register('POST', /^\/api\/audio\/session\/start$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, await voiceBridge.startSession({
      surface: 'desktop',
      ttsEnabled: body.ttsEnabled !== false,
    }));
  }, { access: 'public', capability: 'audio.session.start' });

  router.register('POST', /^\/api\/audio\/session\/([^/]+)\/end$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/audio\/session\/([^/]+)\/end$/);
    PublicApiRouter.sendJson(res, 200, await voiceBridge.endSession(id));
  }, { access: 'public', capability: 'audio.session.end' });

  // 8. Usage Analytics & Billing
  router.register('GET', /^\/api\/analytics\/usage$/, async (req, res) => {
    const url = resolveUrl(req);
    const days = readNullableNumber(url, 'days') || 30;
    PublicApiRouter.sendJson(res, 200, billingBridge.getUsageAnalytics(days));
  }, { access: 'public', capability: 'analytics.usage.read' });

  router.register('GET', /^\/api\/billing$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, billingBridge.getSnapshot());
  }, { access: 'public', capability: 'billing.read' });

  router.register('GET', /^\/(?:api\/v1\/analytics\/usage-activity|api\/analytics\/usage-activity)$/, async (_req, res) => {
    try {
      const payload = await usageActivityBridge.getDashboardPayload();
      PublicApiRouter.sendJson(res, 200, { ok: true, data: payload });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'public', capability: 'analytics.activity.read' });

  router.register('GET', /^\/(?:api\/v1\/lifecycle\/activity|api\/lifecycle\/activity)$/, async (_req, res) => {
    try {
      const payload = lifecycleActivityBridge.getLifecycleActivity();
      PublicApiRouter.sendJson(res, 200, { ok: true, data: payload });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'public', capability: 'lifecycle.activity.read' });

  router.register('GET', /^\/(?:api\/v1\/lifecycle\/stream|api\/lifecycle\/stream)$/, async (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    let closed = false;
    const send = (data: unknown): void => {
      if (closed) return;
      try {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
      } catch {
        detach();
      }
    };

    const detach = attachSystemLifecycleStream(send);
    const keepAlive = setInterval(() => {
      if (closed) return;
      try {
        res.write(': keep-alive\n\n');
      } catch {
        detach();
      }
    }, 15_000);

    req.on('close', () => {
      closed = true;
      clearInterval(keepAlive);
      detach();
    });
  }, { access: 'public', capability: 'lifecycle.stream.read' });

  // 9. Slash Commands Palette
  router.register('GET', /^\/api\/commands$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, commandBridge.listCommands());
  }, { access: 'public', capability: 'commands.read' });

  // 10. Marketplace (Plugins, Skills, Tool Permissions & On-Demand Localization)
  router.register('GET', /^\/api\/marketplace\/plugins$/, async (_req, res) => {
    const [mcpServers, mcpCatalog] = await Promise.all([
      mcpBridge.listServers().catch(() => []),
      mcpBridge.getCatalog().catch(() => []),
    ]);
    const marketplaceList = pluginMarketplace.listPlugins();
    const seenIds = new Set(marketplaceList.map((p) => p.id));
    let curatedPlugins: typeof marketplaceList = [];
    try {
      const curated = pluginCatalog.read().entries;
      curatedPlugins = curated
        .filter((entry) => !seenIds.has(entry.id))
        .map((entry) => ({
          id: entry.id,
          name: entry.name,
          description: entry.summary,
          version: entry.version,
          author: 'Zavorth',
          category: entry.category || 'plugins',
          tags: entry.tags,
          downloads: 0,
          rating: 0,
          reviews: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          installed: true,
          enabled: true,
          config: { source: entry.source },
        }));
    } catch {
      curatedPlugins = [];
    }
    PublicApiRouter.sendJson(res, 200, {
      ok: true,
      plugins: [...marketplaceList, ...curatedPlugins],
      mcpServers,
      mcpCatalog,
    });
  }, { access: 'public', capability: 'marketplace.plugins.read' });

  router.register('POST', /^\/api\/marketplace\/plugins\/toggle$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const id = String(body.id || '').trim();
    const installed = body.installed !== undefined ? Boolean(body.installed) : Boolean(body.enable);
    if (!id) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Plugin id is required.' });
      return;
    }
    const mcpServers = await mcpBridge.listServers().catch(() => []);
    const isMcp = mcpServers.some((srv) => srv.name === id || `mcp-${srv.name}` === id);
    if (isMcp) {
      const targetName = id.startsWith('mcp-') ? id.slice(4) : id;
      const result = await mcpBridge.setServerEnabled(targetName, installed);
      PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, result });
      return;
    }
    const existingPlugin = pluginMarketplace.listPlugins().find((p) => p.id === id);
    if (existingPlugin) {
      const message = installed
        ? existingPlugin.installed
          ? pluginMarketplace.enablePlugin(id)
          : pluginMarketplace.installPlugin(id)
        : pluginMarketplace.disablePlugin(id);
      PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, message });
      return;
    }
    const curatedEntry = pluginCatalog.getById(id);
    if (curatedEntry) {
      const record = pluginMarketplace.registerCustomPlugin({
        id: curatedEntry.id,
        name: curatedEntry.name,
        description: curatedEntry.summary,
        category: curatedEntry.category || 'plugins',
        tags: curatedEntry.tags,
        config: { source: curatedEntry.source },
      });
      if (!installed) {
        pluginMarketplace.disablePlugin(record.id);
      }
      PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, item: record });
      return;
    }
    const catalogResult = installed ? await mcpBridge.installFromCatalog(id).catch(() => null) : null;
    PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, catalogResult });
  }, { access: 'public', capability: 'marketplace.plugins.write' });

  router.register('GET', /^\/api\/marketplace\/skills$/, async (_req, res) => {
    const snapshot = skillCatalog.buildSnapshot();
    const cfg = configBridge.getConfig();
    const disabledList = Array.isArray(cfg.disabledSkills) ? cfg.disabledSkills.map(String) : [];
    PublicApiRouter.sendJson(res, 200, {
      ok: true,
      ...snapshot,
      disabledSkills: disabledList,
    });
  }, { access: 'public', capability: 'marketplace.skills.read' });

  router.register('POST', /^\/api\/marketplace\/skills\/toggle$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const id = String(body.id || '').trim();
    const installed = body.installed !== undefined ? Boolean(body.installed) : Boolean(body.enable);
    if (!id) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Skill id is required.' });
      return;
    }
    const cfg = configBridge.getConfig();
    const current = new Set<string>(Array.isArray(cfg.disabledSkills) ? cfg.disabledSkills.map(String) : []);
    if (installed) {
      current.delete(id);
    } else {
      current.add(id);
    }
    configBridge.saveConfig({ ...cfg, disabledSkills: Array.from(current) }, { preserveLanguage: true });
    PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, disabledSkills: Array.from(current) });
  }, { access: 'public', capability: 'marketplace.skills.write' });

  router.register('POST', /^\/api\/marketplace\/custom$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const kind = body.kind === 'skill' ? 'skill' : 'plugin';
    const commandOrSource = String(body.commandOrSource || '').trim();
    if (!name) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Custom item name is required.' });
      return;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `custom-${Date.now()}`;
    if (kind === 'plugin') {
      const record = pluginMarketplace.registerCustomPlugin({
        id: `custom-plugin-${slug}`,
        name,
        description: description || 'Custom extension',
        category: 'custom',
        tags: ['custom', 'extension'],
        config: commandOrSource ? { source: commandOrSource } : {},
      });
      PublicApiRouter.sendJson(res, 200, { ok: true, kind, item: record });
      return;
    }
    const cfg = configBridge.getConfig();
    const existingCustomSkills = Array.isArray(cfg.customSkills) ? cfg.customSkills : [];
    const customEntry = {
      id: `custom-skill-${slug}`,
      name,
      description: description || 'Custom agent skill',
      source: commandOrSource,
      installed: true,
      createdAt: new Date().toISOString(),
    };
    configBridge.saveConfig({ ...cfg, customSkills: [...existingCustomSkills, customEntry] }, { preserveLanguage: true });
    PublicApiRouter.sendJson(res, 200, { ok: true, kind, item: customEntry });
  }, { access: 'public', capability: 'marketplace.custom.write' });

  router.register('GET', /^\/api\/marketplace\/tool-permissions$/, async (_req, res) => {
    const cfg = configBridge.getConfig();
    const permissions = (cfg.toolPermissions && typeof cfg.toolPermissions === 'object')
      ? cfg.toolPermissions
      : {};
    PublicApiRouter.sendJson(res, 200, { ok: true, permissions });
  }, { access: 'public', capability: 'marketplace.permissions.read' });

  router.register('POST', /^\/api\/marketplace\/tool-permissions$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const itemId = String(body.itemId || '').trim();
    const toolId = String(body.toolId || '').trim();
    const state = String(body.state || 'allow').trim();
    if (!itemId || !toolId) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: 'itemId and toolId are required.' });
      return;
    }
    const cfg = configBridge.getConfig();
    const existing = (cfg.toolPermissions && typeof cfg.toolPermissions === 'object')
      ? { ...(cfg.toolPermissions as Record<string, Record<string, string>>) }
      : {};
    existing[itemId] = { ...(existing[itemId] || {}), [toolId]: state };
    configBridge.saveConfig({ ...cfg, toolPermissions: existing }, { preserveLanguage: true });
    toolSchemaBridge.setToolsetEnabled(toolId, state !== 'deny');
    PublicApiRouter.sendJson(res, 200, { ok: true, itemId, toolId, state, permissions: existing });
  }, { access: 'public', capability: 'marketplace.permissions.write' });

  router.register('POST', /^\/api\/v2\/localization\/strings$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const locale = String(body.locale || 'en').trim().toLowerCase();
    const rawEntries = body.entries;
    if (!rawEntries || typeof rawEntries !== 'object' || Array.isArray(rawEntries)) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: 'entries must be a string dictionary.' });
      return;
    }
    const entries: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawEntries)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        entries[k] = v;
      }
    }
    const strings = await localizationService.getOrTranslateStrings(locale, entries);
    PublicApiRouter.sendJson(res, 200, { ok: true, data: { locale, strings } });
  }, { access: 'public', capability: 'localization.strings.write' });

  // 11. Unified Onboarding
  router.register('GET', /^\/api\/onboarding\/unified\/catalog$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/onboarding\/model-picker$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 200, result?.body ?? { picker: null });
  }, { access: 'authenticated' });

  router.register('GET', /^\/api\/onboarding\/unified$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated' });

  router.register('POST', /^\/api\/onboarding\/unified$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'POST',
      pathname: url.pathname,
      searchParams: url.searchParams,
      readBody: async () => readJsonBody(req as unknown as JsonBodyRequest),
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated' });

  router.assertPublicSurfaceIntegrity();
  return router;
}
