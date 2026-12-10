import { randomUUID } from 'crypto';
import path from 'node:path';
import { ServiceRegistry } from '../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../bootstrap/ServiceTokens.js';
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
  DesktopRoomCollaborationBridgeService,
} from '../../domain/surface/infrastructure/adapters/desktop-bridge/index.js';
import { TelemetryLedgerService } from '../../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { attachSystemLifecycleStream } from '../../domain/governance/infrastructure/lifecycle/SystemLifecycleStreamService.js';
import { ZavorthPluginMarketplaceService } from '../../domain/ecosystem/plugins/ZavorthPluginMarketplaceService.js';
import { PluginCatalogService } from '../../domain/ecosystem/plugins/PluginCatalogService.js';
import { SkillCatalogService } from '../../domain/ecosystem/skills/SkillCatalogService.js';
import { ComputerUseWatchModeStateFileService } from '../../domain/workspace/application/ComputerUseWatchModeStateFileService.js';
import { ZavorthControlSchedulerRoutes } from '../../domain/gateway/application/ZavorthControlSchedulerRoutes.js';
import type { ZavorthControlCoreRouteDeps } from '../../domain/gateway/application/ZavorthControlCoreRouteService.js';
import { TurnDeliverablesService } from '../../domain/workspace/snapshot/TurnDeliverablesService.js';
import { ShadowCheckpointStoreService } from '../../domain/workspace/snapshot/ShadowCheckpointStoreService.js';
import { SqliteValueHubStore } from '../../domain/value-hub/infrastructure/SqliteValueHubStore.js';
import { DisposableVirtualCardService } from '../../domain/governance/infrastructure/transaction/DisposableVirtualCardService.js';
import { PixMultiSurfaceNegotiator } from '../../domain/value-hub/chat/PixMultiSurfaceNegotiator.js';
import { PixPayloadGenerator } from '../../domain/governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.js';
import type { PendingPixCharge } from '../../domain/governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.js';
import { CronBlueprintSuggestionService, type ObservedRunPattern } from '../../domain/execution/infrastructure/agent/CronBlueprintSuggestionService.js';
import { parseMoaCommand } from '../../domain/execution/orchestrator/MoaTurnRouter.js';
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
  const usageActivityLedger = ServiceRegistry.has(ServiceTokens.TelemetryLedgerService)
    ? ServiceRegistry.get(ServiceTokens.TelemetryLedgerService)
    : new TelemetryLedgerService();
  const billingBridge = ServiceRegistry.has(ServiceTokens.DesktopBillingBridgeService)
    ? ServiceRegistry.get(ServiceTokens.DesktopBillingBridgeService)
    : new DesktopBillingBridgeService(undefined, usageActivityLedger);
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

  router.register('GET', /^\/api\/profiles$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, data: [], traceId: createTraceId() });
  }, { access: 'public', capability: 'profiles.read', authorization: { action: 'profiles.read', effect: 'read', resource: { kind: 'profiles', owner: 'public-bootstrap' } } });

  // Token-free operator bootstrap page. The page carries no credential: the
  // client opens a renewable control session through POST /api/session, which is
  // registered only by a loopback-bound runtime, and presents it as an HttpOnly
  // cookie. Publishing a reusable token here would expose it to every reader of
  // the document, so the page intentionally contains only the base path.
  router.register('GET', /^\/$/, async (_req, res) => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Zavorth</title></head><body><script>window.__ZAVORTH_BASE_PATH__=""</script></body></html>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  }, { access: 'public', capability: 'desktop.bootstrap', authorization: { action: 'desktop.bootstrap', effect: 'read', resource: { kind: 'desktop-bootstrap', owner: 'public-bootstrap' } } });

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
  }, { access: 'public', capability: 'runtime.status.read', authorization: { action: 'runtime.status.read', effect: 'read', resource: { kind: 'runtime-status', owner: 'public-bootstrap' } } });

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
  }, { access: 'public', capability: 'runtime.health.read', authorization: { action: 'runtime.health.read', effect: 'read', resource: { kind: 'runtime-health', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/metrics$/, async (_req, res) => {
    const body = await service.readPrometheusMetrics();
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(body);
  }, { access: 'authenticated', authorization: { action: 'runtime.metrics.read', effect: 'read', resource: { kind: 'runtime-metrics', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/providers$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readProviders({
      includeAdvanced: readBoolean(url, 'advanced') || readBoolean(url, 'includeAdvanced'),
      selectedTarget: url.searchParams.get('selectedTarget') || url.searchParams.get('target'),
      profileId: url.searchParams.get('profileId') || url.searchParams.get('profile'),
    }));
  }, { access: 'authenticated', authorization: { action: 'runtime.providers.read', effect: 'read', resource: { kind: 'runtime-provider', owner: 'tenant' } } });

  router.register('GET', /^\/api\/v1\/channels$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readChannels({
      selectedId: url.searchParams.get('selectedId') || url.searchParams.get('channelId'),
    }));
  }, { access: 'authenticated', authorization: { action: 'runtime.channels.read', effect: 'read', resource: { kind: 'runtime-channel', owner: 'tenant' } } });

  router.register('GET', /^\/api\/v1\/approvals$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, await service.readApprovals({
      status: readPermissionStatus(url),
      limit: readNullableNumber(url, 'limit'),
    }));
  }, { access: 'authenticated', authorization: { action: 'approvals.read', effect: 'read', resource: { kind: 'approval', owner: 'tenant' } } });

  router.register('GET', /^\/api\/v1\/receipts$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readReceipts({
      includeAdvanced: readBoolean(url, 'advanced') || readBoolean(url, 'includeAdvanced'),
    }));
  }, { access: 'authenticated', authorization: { action: 'receipts.read', effect: 'read', resource: { kind: 'receipt', owner: 'tenant' } } });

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
  }, { access: 'authenticated', authorization: { action: 'receipts.verify', effect: 'execute', resource: { kind: 'receipt', owner: 'tenant' } } });

  router.register('GET', /^\/api\/v1\/missions$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    sendEnvelope(res, service.readMissions({
      request: url.searchParams.get('request') || url.searchParams.get('q'),
      selectedTemplateId: url.searchParams.get('templateId'),
      source: readMissionSource(url.searchParams.get('source')),
    }));
  }, { access: 'authenticated', authorization: { action: 'missions.read', effect: 'read', resource: { kind: 'mission', owner: 'authenticated-principal' } } });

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
  }, { access: 'authenticated', authorization: { action: 'chat.submit', effect: 'execute', resource: { kind: 'chat-session', owner: 'authenticated-principal' } } });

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
  }, { access: 'authenticated', authorization: { action: 'approvals.approve', effect: 'write', resource: { kind: 'approval', owner: 'tenant' } } });

  router.register('POST', /^\/api\/v1\/approvals\/[^/]+\/deny$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.denyApproval({
      approvalId: readPathId(url.pathname, /^\/api\/v1\/approvals\/([^/]+)\/deny$/),
      decidedBy: auth.userId,
      reason: (body.reason as string | null | undefined) || (body.note as string | null | undefined) || (body.decisionNote as string | null | undefined),
    }));
  }, { access: 'authenticated', authorization: { action: 'approvals.deny', effect: 'write', resource: { kind: 'approval', owner: 'tenant' } } });

  router.register('POST', /^\/api\/v1\/runs\/[^/]+\/cancel$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.cancelRun({
      runId: readPathId(url.pathname, /^\/api\/v1\/runs\/([^/]+)\/cancel$/),
      requestedBy: auth.userId,
      reason: (body.reason as string | null | undefined) || (body.note as string | null | undefined),
    }));
  }, { access: 'authenticated', authorization: { action: 'runs.cancel', effect: 'write', resource: { kind: 'run', owner: 'authenticated-principal' } } });

  router.register('POST', /^\/api\/v1\/missions\/[^/]+\/cancel$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.cancelMission({
      missionId: readPathId(url.pathname, /^\/api\/v1\/missions\/([^/]+)\/cancel$/),
      requestedBy: auth.userId,
      reason: (body.reason as string | null | undefined) || (body.note as string | null | undefined),
    }));
  }, { access: 'authenticated', authorization: { action: 'missions.cancel', effect: 'write', resource: { kind: 'mission', owner: 'authenticated-principal' } } });

  router.register('POST', /^\/api\/v1\/providers\/[^/]+\/test$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    const body = await readJsonBody(req);
    sendEnvelope(res, await service.testProvider({
      providerId: readPathId(url.pathname, /^\/api\/v1\/providers\/([^/]+)\/test$/),
      live: body.live === true || body.probe === true || readBoolean(url, 'live'),
      approved: body.approved === true || body.confirmed === true,
    }));
  }, { access: 'authenticated', authorization: { action: 'runtime.provider.test', effect: 'execute', resource: { kind: 'runtime-provider', owner: 'tenant' } } });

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
  }, { access: 'authenticated', authorization: { action: 'runtime.channel.action', effect: 'execute', resource: { kind: 'runtime-channel', owner: 'tenant' } } });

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
  }, { access: 'authenticated', authorization: { action: 'runtime.events.read', effect: 'read', resource: { kind: 'runtime-event', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/gateway\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await service.readGatewayStatus());
  }, { access: 'public', capability: 'gateway.status.read', authorization: { action: 'gateway.status.read', effect: 'read', resource: { kind: 'gateway-status', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/v1\/gateway\/domains$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readGatewayDomains({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
      detail: String(url.searchParams.get('detail') || '').trim().toLowerCase() === 'full' ? 'full' : 'summary',
    }));
  }, { access: 'authenticated', authorization: { action: 'gateway.domains.read', effect: 'read', resource: { kind: 'gateway-domain', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/ops\/health$/, async (req, res) => {
    const url = resolveUrl(req);
    const live = String(url.searchParams.get('live') || '').trim().toLowerCase();
    PublicApiRouter.sendJson(res, 200, await service.readOpsHealth(live === '1' || live === 'true' ? 'live' : 'fast'));
  }, { access: 'public', capability: 'ops.health.read', authorization: { action: 'ops.health.read', effect: 'read', resource: { kind: 'ops-health', owner: 'public-bootstrap' } } });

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
  }, { access: 'authenticated', authorization: { action: 'ops.quality.read', effect: 'read', resource: { kind: 'ops-quality', owner: 'authenticated-principal' } } });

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
  }, { access: 'authenticated', authorization: { action: 'sessions.read', effect: 'read', resource: { kind: 'session', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/platform\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, service.readPlatformStatus());
  }, { access: 'public', capability: 'platform.status.read', authorization: { action: 'platform.status.read', effect: 'read', resource: { kind: 'platform-status', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/v1\/config\/personalization\/validate$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, service.readPersonalizationValidation({
      migrate: readBoolean(url, 'migrate'),
    }));
  }, { access: 'authenticated', authorization: { action: 'config.personalization.validate', effect: 'execute', resource: { kind: 'config-personalization', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/platform\/catalog$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readPlatformCatalog({
      selectedId: url.searchParams.get('selectedId'),
      query: url.searchParams.get('q') || url.searchParams.get('query'),
    }));
  }, { access: 'public', capability: 'platform.catalog.read', authorization: { action: 'platform.catalog.read', effect: 'read', resource: { kind: 'platform-catalog', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/v1\/nodes$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readNodes({
      selectedNodeId: url.searchParams.get('selectedId'),
    }));
  }, { access: 'authenticated', authorization: { action: 'nodes.read', effect: 'read', resource: { kind: 'node', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/transports$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readTransports({
      selectedId: url.searchParams.get('selectedId'),
    }));
  }, { access: 'authenticated', authorization: { action: 'transports.read', effect: 'read', resource: { kind: 'transport', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/artifacts$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    const artifacts = await service.readArtifacts({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    });
    PublicApiRouter.sendJson(res, 200, artifacts);
  }, { access: 'authenticated', authorization: { action: 'artifacts.read', effect: 'read', resource: { kind: 'artifact', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/learning\/status$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningStatus({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin', authorization: { action: 'learning.status.read', effect: 'read', resource: { kind: 'learning-status', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/learning\/candidates$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningCandidates({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin', authorization: { action: 'learning.candidates.read', effect: 'read', resource: { kind: 'learning-candidate', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/learning\/metrics$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.sendJson(res, 200, service.readLearningMetrics({
      workspace: url.searchParams.get('workspace'),
    }));
  }, { access: 'admin', authorization: { action: 'learning.metrics.read', effect: 'read', resource: { kind: 'learning-metrics', owner: 'runtime-instance' } } });

  router.register('POST', /^\/api\/v1\/learning\/actions$/, async (req, res) => {
    const body = await readJsonBody(req);
    PublicApiRouter.sendJson(res, 200, await service.executeLearningAction({
      candidateId: body.candidateId as string | null | undefined,
      actionId: body.actionId as string | null | undefined,
      approvalId: body.approvalId as string | null | undefined,
    }));
  }, { access: 'admin', authorization: { action: 'learning.action.execute', effect: 'execute', resource: { kind: 'learning-action', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/memory\/status$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readMemoryStatus({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    }));
  }, { access: 'authenticated', authorization: { action: 'memory.status.read', effect: 'read', resource: { kind: 'memory-status', owner: 'authenticated-principal' } } });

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
  }, { access: 'authenticated', authorization: { action: 'memory.search', effect: 'read', resource: { kind: 'memory-store', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/memory\/procedures$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await service.readMemoryProcedures());
  }, { access: 'authenticated', authorization: { action: 'memory.procedures.read', effect: 'read', resource: { kind: 'memory-procedure', owner: 'runtime-instance' } } });

  router.register('GET', /^\/api\/v1\/memory\/metrics$/, async (req, res) => {
    const url = resolveUrl(req);
    const auth = PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, await service.readMemoryMetrics({
      userId: auth.userId,
      sessionId: url.searchParams.get('sessionId'),
      chatId: url.searchParams.get('chatId'),
    }));
  }, { access: 'authenticated', authorization: { action: 'memory.metrics.read', effect: 'read', resource: { kind: 'memory-metrics', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/v1\/memory\/lifecycle$/, async (req, res) => {
    const url = resolveUrl(req);
    PublicApiRouter.requireAuth(req);
    PublicApiRouter.sendJson(res, 200, service.readMemoryLifecycle({
      apply: readBoolean(url, 'apply'),
    }));
  }, { access: 'authenticated', authorization: { action: 'memory.lifecycle.read', effect: 'read', resource: { kind: 'memory-lifecycle', owner: 'runtime-instance' } } });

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
    { access: 'public', capability: 'payments.webhook.receive', authorization: { action: 'payments.webhook.receive', effect: 'execute', resource: { kind: 'payment-webhook', owner: 'public-bootstrap' } } },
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
  }, { access: 'authenticated', authorization: { action: 'config.read', effect: 'read', resource: { kind: 'runtime-config', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/config$/, async (req, res) => {
    const url = resolveUrl(req);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const configData = (body.config as Record<string, unknown>) || body;
    const result = configBridge.saveConfig(configData, {
      preserveLanguage: readBoolean(url, 'preserve_language'),
      profile: url.searchParams.get('profile'),
    });
    PublicApiRouter.sendJson(res, 200, result);
  }, { access: 'authenticated', authorization: { action: 'config.write', effect: 'write', resource: { kind: 'runtime-config', owner: 'tenant' } } });

  router.register('GET', /^\/api\/config\/defaults$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getDefaults());
  }, { access: 'public', capability: 'config.defaults.read', authorization: { action: 'config.defaults.read', effect: 'read', resource: { kind: 'runtime-config-defaults', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/config\/schema$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getSchema());
  }, { access: 'public', capability: 'config.schema.read', authorization: { action: 'config.schema.read', effect: 'read', resource: { kind: 'runtime-config-schema', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/env$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, configBridge.getEnvVars());
  }, { access: 'authenticated', authorization: { action: 'environment.read', effect: 'read', resource: { kind: 'runtime-environment', owner: 'tenant' } } });

  router.register('POST', /^\/api\/env$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const key = String(body.key || '').trim();
    const value = String(body.value || '').trim();
    PublicApiRouter.sendJson(res, 200, configBridge.setEnvVar(key, value));
  }, { access: 'authenticated', authorization: { action: 'environment.write', effect: 'write', resource: { kind: 'runtime-environment', owner: 'tenant' } } });

  // 2. Model Catalog & Pickers
  router.register('GET', /^\/api\/model\/info$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelInfo());
  }, { access: 'public', capability: 'model.info.read', authorization: { action: 'model.info.read', effect: 'read', resource: { kind: 'model-catalog', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/model\/options$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelOptions());
  }, { access: 'public', capability: 'model.options.read', authorization: { action: 'model.options.read', effect: 'read', resource: { kind: 'model-catalog', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/models$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await catalogBridge.getModelOptions());
  }, { access: 'public', capability: 'models.read', authorization: { action: 'models.read', effect: 'read', resource: { kind: 'model-catalog', owner: 'public-bootstrap' } } });

  router.register('GET', /^\/api\/model\/recommended-default$/, async (req, res) => {
    const url = resolveUrl(req);
    const provider = url.searchParams.get('provider') || 'auto';
    PublicApiRouter.sendJson(res, 200, catalogBridge.getRecommendedDefaultModel(provider));
  }, { access: 'public', capability: 'model.recommended.read', authorization: { action: 'model.recommended.read', effect: 'read', resource: { kind: 'model-recommendation', owner: 'public-bootstrap' } } });

  router.register('POST', /^\/api\/model\/set$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const provider = String(body.provider || '').trim();
    const model = String(body.model || '').trim();
    PublicApiRouter.sendJson(res, 200, catalogBridge.setGlobalModel({ provider, model }));
  }, { access: 'authenticated', authorization: { action: 'model.write', effect: 'write', resource: { kind: 'model-selection', owner: 'tenant' } } });

  // 3. Toolsets & Tools
  router.register('GET', /^\/api\/tools\/toolsets$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.getToolsets());
  }, { access: 'public', capability: 'toolsets.read', authorization: { action: 'toolsets.read', effect: 'read', resource: { kind: 'toolsets', owner: 'public-bootstrap' } } });

  router.register('PUT', /^\/api\/tools\/toolsets\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/tools\/toolsets\/([^/]+)$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.setToolsetEnabled(name, Boolean(body.enabled)));
  }, { access: 'authenticated', authorization: { action: 'toolsets.write', effect: 'write', resource: { kind: 'toolsets', owner: 'tenant' } } });

  router.register('GET', /^\/api\/tools\/toolsets\/([^/]+)\/config$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/tools\/toolsets\/([^/]+)\/config$/);
    PublicApiRouter.sendJson(res, 200, toolSchemaBridge.getToolsetConfig(name));
  }, { access: 'public', capability: 'toolset.config.read', authorization: { action: 'toolset.config.read', effect: 'read', resource: { kind: 'toolset-config', owner: 'public-bootstrap' } } });

  // 4. MCP Management
  router.register('GET', /^\/api\/mcp\/servers$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await mcpBridge.listServers());
  }, { access: 'authenticated', authorization: { action: 'mcp.servers.read', effect: 'read', resource: { kind: 'mcp-servers', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/mcp\/servers\/([^/]+)\/enabled$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)\/enabled$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.setServerEnabled(name, Boolean(body.enabled)));
  }, { access: 'authenticated', authorization: { action: 'mcp.server.write', effect: 'write', resource: { kind: 'mcp-server', owner: 'tenant' } } });

  router.register('POST', /^\/api\/mcp\/servers\/([^/]+)\/test$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)\/test$/);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.testServer(name));
  }, { access: 'authenticated', authorization: { action: 'mcp.server.test', effect: 'execute', resource: { kind: 'mcp-server', owner: 'tenant' } } });

  router.register('DELETE', /^\/api\/mcp\/servers\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const name = readPathId(url.pathname, /^\/api\/mcp\/servers\/([^/]+)$/);
    PublicApiRouter.sendJson(res, 200, await mcpBridge.removeServer(name));
  }, { access: 'authenticated', authorization: { action: 'mcp.server.delete', effect: 'delete', resource: { kind: 'mcp-server', owner: 'tenant' } } });

  router.register('GET', /^\/api\/mcp\/catalog$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await mcpBridge.getCatalog());
  }, { access: 'public', capability: 'mcp.catalog.read', authorization: { action: 'mcp.catalog.read', effect: 'read', resource: { kind: 'mcp-catalog', owner: 'public-bootstrap' } } });

  router.register('POST', /^\/api\/mcp\/catalog\/install$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const id = String(body.id || body.name || '').trim();
    PublicApiRouter.sendJson(res, 200, await mcpBridge.installFromCatalog(id));
  }, { access: 'authenticated', authorization: { action: 'mcp.catalog.install', effect: 'write', resource: { kind: 'mcp-catalog', owner: 'tenant' } } });

  // 5. Memory Plane
  router.register('GET', /^\/api\/memory$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await memoryBridge.getMemoryStatus());
  }, { access: 'authenticated', authorization: { action: 'memory.status.read', effect: 'read', resource: { kind: 'memory-status', owner: 'tenant' } } });

  router.register('POST', /^\/api\/memory\/reset$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    const target = String(body.target || 'user').trim();
    PublicApiRouter.sendJson(res, 200, await memoryBridge.resetMemory(target));
  }, { access: 'authenticated', authorization: { action: 'memory.reset', effect: 'write', resource: { kind: 'memory-store', owner: 'tenant' } } });

  // 6. Kanban Board
  router.register('GET', /^\/api\/kanban\/board$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, kanbanBridge.getBoardState());
  }, { access: 'public', capability: 'kanban.board.read', authorization: { action: 'kanban.board.read', effect: 'read', resource: { kind: 'kanban-board', owner: 'public-bootstrap' } } });

  router.register('POST', /^\/api\/kanban\/tasks$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.createTask({
      title: String(body.title || 'Untitled Task').trim(),
      description: body.description ? String(body.description) : undefined,
      priority: (body.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT') || 'MEDIUM',
      column: (body.column as 'TODO' | 'READY' | 'RUNNING' | 'REVIEW' | 'AUTO_REPAIR' | 'DONE') || 'READY',
    }));
  }, { access: 'authenticated', authorization: { action: 'kanban.task.create', effect: 'write', resource: { kind: 'kanban-task', owner: 'tenant' } } });

  router.register('POST', /^\/api\/kanban\/tasks\/([^/]+)\/move$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)\/move$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.moveTask(id, body.targetColumn as 'TODO' | 'READY' | 'RUNNING' | 'REVIEW' | 'AUTO_REPAIR' | 'DONE'));
  }, { access: 'authenticated', authorization: { action: 'kanban.task.move', effect: 'write', resource: { kind: 'kanban-task', owner: 'tenant' } } });

  router.register('POST', /^\/api\/kanban\/tasks\/([^/]+)\/assign$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)\/assign$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.assignTask(id, String(body.assigneeSubagentId || '')));
  }, { access: 'authenticated', authorization: { action: 'kanban.task.assign', effect: 'write', resource: { kind: 'kanban-task', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/kanban\/tasks\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, kanbanBridge.updateTask(id, {
      ...(body.title !== undefined ? { title: String(body.title) } : {}),
      ...(body.description !== undefined ? { description: String(body.description) } : {}),
      ...(body.priority !== undefined ? { priority: body.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' } : {}),
      ...(body.column !== undefined ? { column: body.column as 'TODO' | 'READY' | 'RUNNING' | 'REVIEW' | 'AUTO_REPAIR' | 'DONE' } : {}),
    }));
  }, { access: 'authenticated', authorization: { action: 'kanban.task.update', effect: 'write', resource: { kind: 'kanban-task', owner: 'tenant' } } });

  router.register('DELETE', /^\/api\/kanban\/tasks\/([^/]+)$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/kanban\/tasks\/([^/]+)$/);
    PublicApiRouter.sendJson(res, 200, { deleted: kanbanBridge.deleteTask(id), id });
  }, { access: 'authenticated', authorization: { action: 'kanban.task.delete', effect: 'write', resource: { kind: 'kanban-task', owner: 'tenant' } } });

  // 7. Audio & Live Voice
  router.register('GET', /^\/api\/audio\/status$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, await voiceBridge.getStatus());
  }, { access: 'public', capability: 'audio.status.read', authorization: { action: 'audio.status.read', effect: 'read', resource: { kind: 'audio-status', owner: 'public-bootstrap' } } });

  router.register('POST', /^\/api\/audio\/session\/start$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest);
    PublicApiRouter.sendJson(res, 200, await voiceBridge.startSession({
      surface: 'desktop',
      ttsEnabled: body.ttsEnabled !== false,
    }));
  }, { access: 'authenticated', authorization: { action: 'audio.session.start', effect: 'execute', resource: { kind: 'audio-session', owner: 'tenant' } } });

  router.register('POST', /^\/api\/audio\/session\/([^/]+)\/end$/, async (req, res) => {
    const url = resolveUrl(req);
    const id = readPathId(url.pathname, /^\/api\/audio\/session\/([^/]+)\/end$/);
    PublicApiRouter.sendJson(res, 200, await voiceBridge.endSession(id));
  }, { access: 'authenticated', authorization: { action: 'audio.session.end', effect: 'execute', resource: { kind: 'audio-session', owner: 'tenant' } } });

  // 8. Usage Analytics & Billing
  router.register('GET', /^\/api\/analytics\/usage$/, async (req, res) => {
    const url = resolveUrl(req);
    const days = readNullableNumber(url, 'days') || 30;
    PublicApiRouter.sendJson(res, 200, billingBridge.getUsageAnalytics(days));
  }, { access: 'authenticated', authorization: { action: 'analytics.usage.read', effect: 'read', resource: { kind: 'usage-analytics', owner: 'tenant' } } });

  router.register('GET', /^\/api\/billing$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, billingBridge.getSnapshot());
  }, { access: 'authenticated', authorization: { action: 'billing.read', effect: 'read', resource: { kind: 'billing', owner: 'tenant' } } });

  router.register('GET', /^\/(?:api\/v1\/analytics\/usage-activity|api\/analytics\/usage-activity)$/, async (_req, res) => {
    try {
      const payload = await usageActivityBridge.getDashboardPayload();
      PublicApiRouter.sendJson(res, 200, { ok: true, data: payload });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'analytics.activity.read', effect: 'read', resource: { kind: 'usage-activity', owner: 'tenant' } } });

  router.register('GET', /^\/(?:api\/v1\/analytics\/spend-by-actor|api\/analytics\/spend-by-actor)$/, async (req, res) => {
    try {
      const url = resolveUrl(req);
      const since = String(url.searchParams.get('since') || '').trim() || undefined;
      const actors = await usageActivityLedger.getSpendByActor(since ? { since } : undefined);
      PublicApiRouter.sendJson(res, 200, {
        ok: true,
        data: actors,
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'analytics.spend.read', effect: 'read', resource: { kind: 'usage-spend', owner: 'tenant' } } });

  // 8b. Unified Cron / Scheduler REST Contract
  let mountedSchedulerRoutes: ZavorthControlSchedulerRoutes | null = null;
  const resolveMountedSchedulerRoutes = (): ZavorthControlSchedulerRoutes => {
    if (!mountedSchedulerRoutes) {
      mountedSchedulerRoutes = new ZavorthControlSchedulerRoutes();
    }
    return mountedSchedulerRoutes;
  };
  const handleSchedulerProxy = async (
    req: Parameters<Parameters<PublicApiRouter['register']>[2]>[0],
    res: Parameters<Parameters<PublicApiRouter['register']>[2]>[1],
  ): Promise<void> => {
    try {
      const url = resolveUrl(req);
      const deps = {
        writeJson: (targetRes: typeof res, payload: unknown, statusCode = 200): void => {
          PublicApiRouter.sendJson(targetRes, statusCode, payload);
        },
        readJsonBody: async (targetReq: typeof req): Promise<Record<string, unknown>> =>
          readJsonBody(targetReq as unknown as JsonBodyRequest),
      } as unknown as ZavorthControlCoreRouteDeps;
      await resolveMountedSchedulerRoutes().handleRequest({
        req: req as unknown as import('http').IncomingMessage,
        res: res as unknown as import('http').ServerResponse,
        url,
        pathname: url.pathname,
        deps,
      });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
  router.register('GET', /^\/api\/cron(?:\/.*)?$/, handleSchedulerProxy, {
    access: 'authenticated',
    authorization: { action: 'scheduler.read', effect: 'read', resource: { kind: 'cron-job', owner: 'tenant' } },
  });
  router.register('POST', /^\/api\/cron(?:\/.*)?$/, handleSchedulerProxy, {
    access: 'authenticated',
    authorization: { action: 'scheduler.write', effect: 'write', resource: { kind: 'cron-job', owner: 'tenant' } },
  });
  router.register('PUT', /^\/api\/cron(?:\/.*)?$/, handleSchedulerProxy, {
    access: 'authenticated',
    authorization: { action: 'scheduler.write', effect: 'write', resource: { kind: 'cron-job', owner: 'tenant' } },
  });
  router.register('DELETE', /^\/api\/cron(?:\/.*)?$/, handleSchedulerProxy, {
    access: 'authenticated',
    authorization: { action: 'scheduler.delete', effect: 'delete', resource: { kind: 'cron-job', owner: 'tenant' } },
  });

  // 8c. Global Artifacts Library, Capabilities Marketplace & Channel Pairing Surface
  router.register('GET', /^\/api\/artifacts\/library$/, async (req, res) => {
    try {
      const url = resolveUrl(req);
      const auth = PublicApiRouter.requireAuth(req);
      const result = await service.readArtifacts({
        userId: auth.userId,
        sessionId: url.searchParams.get('sessionId'),
        chatId: url.searchParams.get('chatId'),
      });
      PublicApiRouter.sendJson(res, 200, { ok: true, data: result.data });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'artifacts.library.read', effect: 'read', resource: { kind: 'artifact', owner: 'tenant' } } });

  router.register('GET', /^\/api\/channels\/overview$/, async (req, res) => {
    try {
      const url = resolveUrl(req);
      PublicApiRouter.requireAuth(req);
      sendEnvelope(res, service.readChannels({
        selectedId: url.searchParams.get('selectedId') || url.searchParams.get('channelId'),
      }));
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'channels.overview.read', effect: 'read', resource: { kind: 'channel', owner: 'tenant' } } });

  router.register('POST', /^\/api\/channels\/([^/]+)\/action$/, async (req, res) => {
    try {
      const url = resolveUrl(req);
      PublicApiRouter.requireAuth(req);
      const channelId = readPathId(url.pathname, /^\/api\/channels\/([^/]+)\/action$/);
      const body = await readJsonBody(req as unknown as JsonBodyRequest);
      const actionId = String(body.actionId || '').trim();
      if (!channelId || !actionId) {
        PublicApiRouter.sendJson(res, 400, { ok: false, error: 'channelId and actionId are required.' });
        return;
      }
      const result = await service.executeChannelAction({
        channelId,
        actionId,
        approved: Boolean(body.approved),
      });
      sendEnvelope(res, result);
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'channels.action.execute', effect: 'execute', resource: { kind: 'channel', owner: 'tenant' } } });

  router.register('GET', /^\/api\/marketplace\/plugins$/, async (_req, res) => {
    try {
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
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'marketplace.plugins.read', effect: 'read', resource: { kind: 'marketplace-plugin', owner: 'tenant' } } });

  router.register('POST', /^\/api\/marketplace\/plugins\/toggle$/, async (req, res) => {
    try {
      const body = await readJsonBody(req as unknown as JsonBodyRequest);
      const id = String(body.id || '').trim();
      const installed = body.installed !== undefined ? Boolean(body.installed) : Boolean(body.enable);
      if (!id) {
        PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Plugin id is required.' });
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
        });
        if (!installed) {
          pluginMarketplace.disablePlugin(record.id);
        }
        PublicApiRouter.sendJson(res, 200, { ok: true, id, installed, item: record });
        return;
      }
      PublicApiRouter.sendJson(res, 200, { ok: true, id, installed });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'marketplace.plugins.write', effect: 'write', resource: { kind: 'marketplace-plugin', owner: 'tenant' } } });

  router.register('GET', /^\/api\/marketplace\/skills$/, async (_req, res) => {
    try {
      const snapshot = skillCatalog.buildSnapshot();
      const cfg = configBridge.getConfig() as { disabledSkills?: string[] };
      PublicApiRouter.sendJson(res, 200, {
        ok: true,
        ...snapshot,
        disabledSkills: Array.isArray(cfg.disabledSkills) ? cfg.disabledSkills.map(String) : [],
      });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'marketplace.skills.read', effect: 'read', resource: { kind: 'marketplace-skill', owner: 'tenant' } } });

  router.register('POST', /^\/api\/marketplace\/skills\/toggle$/, async (req, res) => {
    try {
      const body = await readJsonBody(req as unknown as JsonBodyRequest);
      const id = String(body.id || '').trim();
      const enable = Boolean(body.enable ?? body.installed);
      if (!id) {
        PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Skill id is required.' });
        return;
      }
      const cfg = configBridge.getConfig() as Record<string, unknown> & { disabledSkills?: string[] };
      const currentDisabled = new Set(Array.isArray(cfg.disabledSkills) ? cfg.disabledSkills : []);
      if (enable) currentDisabled.delete(id);
      else currentDisabled.add(id);
      configBridge.saveConfig({ ...cfg, disabledSkills: Array.from(currentDisabled) }, { preserveLanguage: true });
      PublicApiRouter.sendJson(res, 200, { ok: true, id, enabled: enable });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'marketplace.skills.write', effect: 'write', resource: { kind: 'marketplace-skill', owner: 'tenant' } } });

  router.register('GET', /^\/(?:api\/v1\/lifecycle\/activity|api\/lifecycle\/activity)$/, async (_req, res) => {
    try {
      const payload = lifecycleActivityBridge.getLifecycleActivity();
      PublicApiRouter.sendJson(res, 200, { ok: true, data: payload });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'lifecycle.activity.read', effect: 'read', resource: { kind: 'lifecycle-activity', owner: 'tenant' } } });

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
  }, { access: 'authenticated', authorization: { action: 'lifecycle.stream.read', effect: 'read', resource: { kind: 'lifecycle-stream', owner: 'tenant' } } });

  router.register('GET', /^\/api\/web\/watch-mode\/runs$/, async (req, res) => {
    try {
      const url = resolveUrl(req);
      const limit = readNullableNumber(url, 'limit') || 10;
      const stateFile = new ComputerUseWatchModeStateFileService();
      const snapshot = stateFile.readSnapshot();
      const runs = Array.isArray(snapshot?.runs) ? snapshot.runs.slice(0, limit) : [];
      PublicApiRouter.sendJson(res, 200, { ok: true, runs });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'watch-mode.runs.read', effect: 'read', resource: { kind: 'watch-mode-runs', owner: 'tenant' } } });

  // 9. Slash Commands Palette
  router.register('GET', /^\/api\/commands$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, commandBridge.listCommands());
  }, { access: 'public', capability: 'commands.read', authorization: { action: 'commands.read', effect: 'read', resource: { kind: 'slash-commands', owner: 'public-bootstrap' } } });

  // 10. Unified Onboarding
  router.register('GET', /^\/api\/onboarding\/unified\/catalog$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated', authorization: { action: 'onboarding.catalog.read', effect: 'read', resource: { kind: 'onboarding-catalog', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/onboarding\/model-picker$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 200, result?.body ?? { picker: null });
  }, { access: 'authenticated', authorization: { action: 'onboarding.model-picker.read', effect: 'read', resource: { kind: 'onboarding-model-picker', owner: 'authenticated-principal' } } });

  router.register('GET', /^\/api\/onboarding\/unified$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'GET',
      pathname: url.pathname,
      searchParams: url.searchParams,
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated', authorization: { action: 'onboarding.unified.read', effect: 'read', resource: { kind: 'onboarding-unified', owner: 'authenticated-principal' } } });

  router.register('POST', /^\/api\/onboarding\/unified$/, async (req, res) => {
    const url = resolveUrl(req);
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'POST',
      pathname: url.pathname,
      searchParams: url.searchParams,
      readBody: async () => readJsonBody(req as unknown as JsonBodyRequest),
    });
    PublicApiRouter.sendJson(res, result?.status ?? 404, result?.body ?? { success: false });
  }, { access: 'authenticated', authorization: { action: 'onboarding.unified.write', effect: 'write', resource: { kind: 'onboarding-unified', owner: 'authenticated-principal' } } });

  // 11. Wave F: Room Shared Tables, Room File Library & Vault Per-Agent Policies (SQLite-backed)
  const roomCollabBridge = new DesktopRoomCollaborationBridgeService();

  router.register('GET', /^\/api\/rooms\/([^/]+)\/tables$/, async (req, res) => {
    const channelId = readPathId(resolveUrl(req).pathname, /^\/api\/rooms\/([^/]+)\/tables$/);
    PublicApiRouter.sendJson(res, 200, { ok: true, tables: roomCollabBridge.getRoomTables(channelId) });
  }, { access: 'authenticated', authorization: { action: 'rooms.tables.read', effect: 'read', resource: { kind: 'room-tables', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/rooms\/([^/]+)\/tables$/, async (req, res) => {
    const channelId = readPathId(resolveUrl(req).pathname, /^\/api\/rooms\/([^/]+)\/tables$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as { readonly tables?: unknown };
    const saved = roomCollabBridge.saveRoomTables(
      channelId,
      Array.isArray(body?.tables) ? body.tables : [],
    );
    PublicApiRouter.sendJson(res, 200, { ok: true, tables: saved });
  }, { access: 'authenticated', authorization: { action: 'rooms.tables.write', effect: 'write', resource: { kind: 'room-tables', owner: 'tenant' } } });

  router.register('GET', /^\/api\/rooms\/([^/]+)\/files$/, async (req, res) => {
    const channelId = readPathId(resolveUrl(req).pathname, /^\/api\/rooms\/([^/]+)\/files$/);
    PublicApiRouter.sendJson(res, 200, { ok: true, files: roomCollabBridge.getRoomFiles(channelId) });
  }, { access: 'authenticated', authorization: { action: 'rooms.files.read', effect: 'read', resource: { kind: 'room-files', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/rooms\/([^/]+)\/files$/, async (req, res) => {
    const channelId = readPathId(resolveUrl(req).pathname, /^\/api\/rooms\/([^/]+)\/files$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as { readonly files?: unknown };
    const saved = roomCollabBridge.saveRoomFiles(
      channelId,
      Array.isArray(body?.files) ? body.files : [],
    );
    PublicApiRouter.sendJson(res, 200, { ok: true, files: saved });
  }, { access: 'authenticated', authorization: { action: 'rooms.files.write', effect: 'write', resource: { kind: 'room-files', owner: 'tenant' } } });

  router.register('GET', /^\/api\/vault\/agent-policies$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, policies: roomCollabBridge.listVaultAgentPolicies() });
  }, { access: 'authenticated', authorization: { action: 'vault.policies.read', effect: 'read', resource: { kind: 'vault-policies', owner: 'tenant' } } });

  router.register('PUT', /^\/api\/vault\/agent-policies$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as {
      readonly agentId?: string;
      readonly policy?: 'ask' | 'allow' | 'deny';
    };
    if (!body?.agentId || !body?.policy) {
      throw new InvalidRequestError('agentId and policy are required');
    }
    const policies = roomCollabBridge.setVaultAgentPolicy(body.agentId, body.policy);
    PublicApiRouter.sendJson(res, 200, { ok: true, policies });
  }, { access: 'authenticated', authorization: { action: 'vault.policies.write', effect: 'write', resource: { kind: 'vault-policies', owner: 'tenant' } } });

  router.register('POST', /^\/api\/vault\/agent-policies\/evaluate$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as { readonly agentId?: string };
    const evaluation = roomCollabBridge.evaluateAgentVaultAccess(String(body?.agentId || ''));
    PublicApiRouter.sendJson(res, 200, { ok: true, ...evaluation });
  }, { access: 'authenticated', authorization: { action: 'vault.policies.evaluate', effect: 'read', resource: { kind: 'vault-policies', owner: 'tenant' } } });

  // 12. Waves 5 & 6 Bridges: Turn Deliverables & Rollback, Cron/Blueprint Suggestions, and /moa Command Parser
  const workspaceRoot = process.cwd();
  const turnDeliverablesService = new TurnDeliverablesService(
    new ShadowCheckpointStoreService({ projectRoot: workspaceRoot }),
  );
  const cronSuggestionService = new CronBlueprintSuggestionService();

  router.register('GET', /^\/api\/turns\/deliverables$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, {
      ok: true,
      turns: turnDeliverablesService.listDeliverables(),
    });
  }, { access: 'authenticated', authorization: { action: 'turns.deliverables.read', effect: 'read', resource: { kind: 'turn-deliverables', owner: 'tenant' } } });

  router.register('POST', /^\/api\/turns\/([^/]+)\/rollback$/, async (req, res) => {
    const turnId = readPathId(resolveUrl(req).pathname, /^\/api\/turns\/([^/]+)\/rollback$/);
    const result = await turnDeliverablesService.rollbackTurn(turnId);
    PublicApiRouter.sendJson(res, result.success ? 200 : 404, { ok: result.success, ...result });
  }, { access: 'authenticated', authorization: { action: 'turns.deliverables.rollback', effect: 'write', resource: { kind: 'turn-deliverables', owner: 'tenant' } } });

  router.register('GET', /^\/api\/schedule\/suggestions$/, async (_req, res) => {
    const defaultPatterns: readonly ObservedRunPattern[] = [
      {
        taskTitle: 'Daily repository health & CI check',
        promptTemplate: 'Audit git status, test suite health, and unresolved blockers across the workspace.',
        occurrences: 4,
        averageIntervalHours: 24,
        toolsUsed: ['git', 'tests'],
      },
      {
        taskTitle: 'Weekly dependency & security hygiene audit',
        promptTemplate: 'Inspect outdated packages, lockfile drift, and supply-chain advisories.',
        occurrences: 3,
        averageIntervalHours: 168,
        toolsUsed: ['security', 'package'],
      },
    ];
    const suggestions = cronSuggestionService.generateSuggestions(defaultPatterns);
    PublicApiRouter.sendJson(res, 200, { ok: true, ...suggestions });
  }, { access: 'authenticated', authorization: { action: 'schedule.suggestions.read', effect: 'read', resource: { kind: 'schedule-suggestions', owner: 'tenant' } } });

  router.register('POST', /^\/api\/chat\/moa\/parse$/, async (req, res) => {
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as { readonly text?: string };
    const parsed = parseMoaCommand(String(body?.text || ''));
    PublicApiRouter.sendJson(res, 200, { ok: true, isMoa: parsed !== null, command: parsed });
  }, { access: 'authenticated', authorization: { action: 'chat.moa.parse', effect: 'read', resource: { kind: 'chat-moa', owner: 'tenant' } } });

  // 14. Value Hub (Spending Buckets, Disposable Virtual Cards, PIX & Payment Webhooks)
  let fallbackValueHubStore: SqliteValueHubStore | null = null;
  const getValueHubStore = (): SqliteValueHubStore => {
    if (ServiceRegistry.has(ServiceTokens.ValueHubStore)) {
      return ServiceRegistry.get(ServiceTokens.ValueHubStore);
    }
    if (!fallbackValueHubStore) {
      fallbackValueHubStore = new SqliteValueHubStore(
        path.join(envString('ZAVORTH_PROJECT_ROOT') || process.cwd(), 'data', 'runtime', 'value-hub.sqlite'),
      );
    }
    return fallbackValueHubStore;
  };
  const getVirtualCardService = (): DisposableVirtualCardService =>
    ServiceRegistry.has(ServiceTokens.DisposableVirtualCardService)
      ? ServiceRegistry.get(ServiceTokens.DisposableVirtualCardService)
      : new DisposableVirtualCardService();
  const getPixNegotiator = (): PixMultiSurfaceNegotiator =>
    ServiceRegistry.has(ServiceTokens.PixMultiSurfaceNegotiator)
      ? ServiceRegistry.get(ServiceTokens.PixMultiSurfaceNegotiator)
      : new PixMultiSurfaceNegotiator();

  router.register('GET', /^\/api\/value-hub\/buckets$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, buckets: getValueHubStore().listBuckets() });
  }, { access: 'authenticated', authorization: { action: 'value-hub.buckets.read', effect: 'read', resource: { kind: 'value-hub-buckets', owner: 'tenant' } } });

  router.register('POST', /^\/api\/value-hub\/buckets$/, async (req, res) => {
    try {
      const body = await readJsonBody(req as unknown as JsonBodyRequest);
      const bucket = getValueHubStore().upsertBucket(body);
      PublicApiRouter.sendJson(res, 200, { ok: true, bucket });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'value-hub.buckets.write', effect: 'write', resource: { kind: 'value-hub-buckets', owner: 'tenant' } } });

  router.register('GET', /^\/api\/value-hub\/cards$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, cards: getValueHubStore().listCards() });
  }, { access: 'authenticated', authorization: { action: 'value-hub.cards.read', effect: 'read', resource: { kind: 'value-hub-cards', owner: 'tenant' } } });

  router.register('POST', /^\/api\/value-hub\/cards$/, async (req, res) => {
    try {
      const body = await readJsonBody(req as unknown as JsonBodyRequest) as {
        readonly personaId?: string;
        readonly merchantDomain?: string;
        readonly maxAmount?: number;
        readonly currency?: string;
        readonly ttlSeconds?: number;
      };
      const grant = getVirtualCardService().issueCard({
        personaId: String(body?.personaId || 'default').trim(),
        merchantDomain: String(body?.merchantDomain || 'example.com').trim(),
        maxAmount: Number(body?.maxAmount || 100),
        currency: String(body?.currency || 'BRL').trim(),
        ttlSeconds: body?.ttlSeconds ? Number(body.ttlSeconds) : undefined,
      });
      const card = getValueHubStore().saveCard(grant);
      PublicApiRouter.sendJson(res, 200, { ok: true, card });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'value-hub.cards.write', effect: 'write', resource: { kind: 'value-hub-cards', owner: 'tenant' } } });

  router.register('POST', /^\/api\/value-hub\/cards\/([^/]+)\/burn$/, async (req, res) => {
    const grantId = readPathId(resolveUrl(req).pathname, /^\/api\/value-hub\/cards\/([^/]+)\/burn$/);
    const burned = getValueHubStore().burnCard(grantId);
    PublicApiRouter.sendJson(res, burned ? 200 : 404, { ok: burned, grantId, burned });
  }, { access: 'authenticated', authorization: { action: 'value-hub.cards.burn', effect: 'write', resource: { kind: 'value-hub-cards', owner: 'tenant' } } });

  router.register('GET', /^\/api\/value-hub\/pix$/, async (_req, res) => {
    PublicApiRouter.sendJson(res, 200, { ok: true, charges: getValueHubStore().listPixCharges() });
  }, { access: 'authenticated', authorization: { action: 'value-hub.pix.read', effect: 'read', resource: { kind: 'value-hub-pix', owner: 'tenant' } } });

  router.register('POST', /^\/api\/value-hub\/pix$/, async (req, res) => {
    try {
      const body = await readJsonBody(req as unknown as JsonBodyRequest) as {
        readonly key?: string;
        readonly amount?: number;
        readonly merchantName?: string;
        readonly merchantCity?: string;
        readonly description?: string;
        readonly surface?: string;
        readonly locale?: string;
      };
      const amount = Number(body?.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        PublicApiRouter.sendJson(res, 400, { ok: false, error: 'Amount must be positive.' });
        return;
      }
      const key = String(body?.key || 'pix@zavorth.local').trim();
      const merchantName = String(body?.merchantName || 'Zavorth Operator').trim();
      const emv = PixPayloadGenerator.generateEmvPayload({
        key,
        amount,
        merchantName,
        merchantCity: body?.merchantCity ? String(body.merchantCity).trim() : 'Sao Paulo',
        description: body?.description ? String(body.description).trim() : undefined,
      });
      const now = Date.now();
      const charge: PendingPixCharge = {
        txid: emv.txid,
        amount,
        currency: 'BRL',
        merchantName,
        pixKey: key,
        emvPayload: emv.emvPayload,
        copiaECola: emv.copiaECola,
        qrVisual: PixPayloadGenerator.renderTerminalQrVisual(emv.copiaECola),
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
        status: 'pending',
      };
      getValueHubStore().savePixCharge(charge);
      const negotiated = getPixNegotiator().negotiate(charge, body?.surface || 'web', {
        locale: body?.locale || 'en',
      });
      PublicApiRouter.sendJson(res, 200, { ok: true, charge, negotiated });
    } catch (err: unknown) {
      PublicApiRouter.sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, { access: 'authenticated', authorization: { action: 'value-hub.pix.write', effect: 'write', resource: { kind: 'value-hub-pix', owner: 'tenant' } } });

  router.register('POST', /^\/api\/value-hub\/pix\/([^/]+)\/confirm$/, async (req, res) => {
    const txid = readPathId(resolveUrl(req).pathname, /^\/api\/value-hub\/pix\/([^/]+)\/confirm$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as { readonly status?: 'paid' | 'cancelled'; readonly endToEndId?: string };
    const status = body?.status === 'cancelled' ? 'cancelled' : 'paid';
    const updated = getValueHubStore().updatePixChargeStatus(txid, status, body?.endToEndId);
    PublicApiRouter.sendJson(res, updated ? 200 : 404, { ok: updated, txid, status });
  }, { access: 'authenticated', authorization: { action: 'value-hub.pix.confirm', effect: 'write', resource: { kind: 'value-hub-pix', owner: 'tenant' } } });

  router.register('POST', /^\/api\/webhooks\/payments\/([^/]+)$/, async (req, res) => {
    const provider = readPathId(resolveUrl(req).pathname, /^\/api\/webhooks\/payments\/([^/]+)$/);
    const body = await readJsonBody(req as unknown as JsonBodyRequest) as {
      readonly txid?: string;
      readonly grantId?: string;
      readonly status?: string;
      readonly endToEndId?: string;
    };
    let updated = false;
    if (body?.txid) {
      const nextStatus = body.status === 'cancelled' ? 'cancelled' : 'reconciled';
      updated = getValueHubStore().updatePixChargeStatus(String(body.txid), nextStatus, body.endToEndId);
    } else if (body?.grantId && body.status === 'burned') {
      updated = getValueHubStore().burnCard(String(body.grantId));
    }
    PublicApiRouter.sendJson(res, 200, { ok: true, received: true, provider, updated });
  }, { access: 'authenticated', authorization: { action: 'webhooks.payments.ingest', effect: 'write', resource: { kind: 'payment-webhook', owner: 'tenant' } } });

  router.assertPublicSurfaceIntegrity();
  return router;
}
