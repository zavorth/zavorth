import { asErrorLike } from '../../../utils/errorLike.js';

import * as fs from 'node:fs/promises';
import * as http from 'http';
import { safeParseInt } from '../../../ai-gateway/shared/utils/safeParseInt.js';
import { MediaGenerationService } from '../../channels/application/MediaGenerationService.js';
import { NodeMeshTransportRouteService } from './NodeMeshTransportRouteService.js';
import { NodeRegistryService } from '../../../application/services/NodeRegistryService.js';

import type {
  SalesPackInboundMessageInput,
} from '../../../contracts/core/SalesPackContract.js';
import type { SalesPackChannelIoEnvelope } from '../../../contracts/core/SalesPackChannelIoContract.js';
import { globalLiveNodeRegistry } from '../../../application/services/LiveNodeRegistryService.js';
import { TrustedDeviceAccessRouteService } from '../../security/application/TrustedDeviceAccessRouteService.js';
import { OperationalMaturityService } from '../../ecosystem/application/OperationalMaturityService.js';
import { SalesPackMvpService } from '../../ecosystem/application/sales-pack/SalesPackMvpService.js';
import { SalesPackBusinessModeService } from '../../infrastructure/application/SalesPackBusinessModeService.js';
import { SalesPackChannelIoService } from '../../channels/application/SalesPackChannelIoService.js';

import type { ZavorthControlCoreRouteDeps } from './ZavorthControlCoreRouteService.js';

import { CostSavingsDashboardService } from '../../surface/application/CostSavingsDashboardService.js';
import { MemoryGraphSnapshotService } from '../../memory/application/MemoryGraphSnapshotService.js';
import { ZavorthSessionTranscriptExportService } from '../../sessions/application/ZavorthSessionTranscriptExportService.js';
import { ZavorthA2UIService } from '../../../application/services/ZavorthA2UIService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export type ZavorthControlRouteInput = {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  pathname: string;
  deps: ZavorthControlCoreRouteDeps;
};

type PlatformRouteContext = {
  transportRoutes: NodeMeshTransportRouteService;
  operationalMaturity: OperationalMaturityService;
  salesPack: SalesPackMvpService;
  salesPackBusinessMode: SalesPackBusinessModeService;
  salesPackChannelIo: SalesPackChannelIoService;
  localAccessRoutes: TrustedDeviceAccessRouteService;
  handleExperienceRequest: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: ZavorthControlCoreRouteDeps,
  ) => Promise<boolean>;
  handleNodeMeshLiveEvents: (req: http.IncomingMessage, res: http.ServerResponse) => void;
  isNodeMeshLiveAuthorized: (
    req: http.IncomingMessage,
    url: URL,
    deps: ZavorthControlCoreRouteDeps,
    body?: Record<string, unknown>,
  ) => boolean;
  parseBoolean: (value: unknown) => boolean | null;
  readBusinessModeIdentity: (
    req: http.IncomingMessage,
    url: URL,
    body: Record<string, unknown>,
    deps: ZavorthControlCoreRouteDeps,
  ) => { userId: string | null; profileId: string | null; authorized: boolean };
  readOptionalString: (value: unknown) => string | null;
  readSalesPackChannelIoEnvelope: (
    body: Record<string, unknown>,
    headers: http.IncomingHttpHeaders,
  ) => SalesPackChannelIoEnvelope;
  readSalesPackInboundMessage: (body: Record<string, unknown>) => SalesPackInboundMessageInput | null;
};

export async function handleControlPlatformRoutes(
  input: ZavorthControlRouteInput,
  context: PlatformRouteContext,
): Promise<boolean | null> {
  const { req, res, url, pathname, deps } = input;
  if (pathname === '/') {
    deps.writeRedirect(res, '/control');
    return true;
  }

  if (pathname === '/api/v2/localization/catalog' && req.method === 'GET') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const locale = String(url.searchParams.get('locale') || '').trim();
      if (!locale) {
        deps.writeJson(res, { ok: false, error: 'locale required' }, 400);
        return true;
      }
      const { ZavorthLocalizationService } = await import('../../../i18n/localization/ZavorthLocalizationService.js');
      const { ZavorthOnDemandTranslationService } = await import('../../../i18n/localization/ZavorthOnDemandTranslationService.js');
      const { ZavorthLlmTranslationBridge } = await import('../../../i18n/localization/ZavorthLlmTranslationBridge.js');
      const { TranslationMemory } = await import('../../../i18n/localization/translation-memory.js');
      const { TranslationCoverageCollector } = await import('../../../i18n/localization/coverage-metrics.js');
      const localization = new ZavorthLocalizationService();
      const normalized = localization.normalizeLocaleTag(locale) || locale;
      const builtin = localization.isSupportedLocale(normalized)
        ? localization.getCatalog(normalized)
        : null;
      if (builtin) {
        deps.writeJson(res, { ok: true, data: { locale: normalized, source: 'builtin', catalog: builtin } });
        return true;
      }
      const onDemand = new ZavorthOnDemandTranslationService({
        providerBridge: new ZavorthLlmTranslationBridge(),
        translationMemory: new TranslationMemory(),
        coverageCollector: new TranslationCoverageCollector(),
      });
      const catalog = await onDemand.getOrSynthesizeCatalog(locale);
      const source = catalog === (await import('../../../i18n/catalogs/en.js')).en
        ? 'fallback'
        : 'synthesized';
      deps.writeJson(res, { ok: true, data: { locale, source, catalog } });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  if (pathname === '/api/v2/localization/strings' && req.method === 'POST') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const body = await deps.readJsonBody(req) as { locale?: unknown; entries?: unknown };
      const locale = String(body.locale || '').trim();
      const rawEntries = body.entries;
      if (!locale || !rawEntries || typeof rawEntries !== 'object' || Array.isArray(rawEntries)) {
        deps.writeJson(res, { ok: false, error: 'locale and entries object required' }, 400);
        return true;
      }
      const entries: Record<string, string> = {};
      for (const [key, value] of Object.entries(rawEntries as Record<string, unknown>)) {
        if (typeof value === 'string' && value.trim()) entries[key] = value;
      }
      if (Object.keys(entries).length === 0) {
        deps.writeJson(res, { ok: false, error: 'entries must contain non-empty strings' }, 400);
        return true;
      }
      const { ZavorthOnDemandTranslationService } = await import('../../../i18n/localization/ZavorthOnDemandTranslationService.js');
      const { ZavorthLlmTranslationBridge } = await import('../../../i18n/localization/ZavorthLlmTranslationBridge.js');
      const { TranslationMemory } = await import('../../../i18n/localization/translation-memory.js');
      const { TranslationCoverageCollector } = await import('../../../i18n/localization/coverage-metrics.js');
      const onDemand = new ZavorthOnDemandTranslationService({
        providerBridge: new ZavorthLlmTranslationBridge(),
        translationMemory: new TranslationMemory(),
        coverageCollector: new TranslationCoverageCollector(),
      });
      const translations = await onDemand.getOrTranslateStrings(locale, entries);
      deps.writeJson(res, { ok: true, data: { locale, translations, persisted: true } });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  if (pathname.startsWith('/api/v2/local-access')) {
    return context.localAccessRoutes.handleRequest(req, res, pathname, deps);
  }

  if (pathname === '/api/runtime/capabilities' && req.method === 'GET') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    await deps.experienceCore?.syncRuntimeOperationalState?.({
      userId: String(url.searchParams.get('userId') || 'desktop-user'),
      sessionId: String(url.searchParams.get('sessionId') || 'desktop-main'),
      workspacePath: url.searchParams.get('workspacePath'),
    });
    const snapshot = deps.experienceCore?.buildRuntimeCapabilities?.() || null;
    deps.writeJson(
      res,
      snapshot || { ok: false, error: 'Runtime capabilities are not attached.' },
      snapshot ? 200 : 503,
    );
    return true;
  }

  if (pathname.startsWith('/api/experience')) {
    return context.handleExperienceRequest(req, res, url, pathname, deps);
  }

  if (pathname === '/api/v2/cost-savings' && req.method === 'GET') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const snap = new CostSavingsDashboardService().buildSnapshot();
      deps.writeJson(res, { ok: true, data: snap });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  if (pathname === '/api/v2/memory-graph' && req.method === 'GET') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const snap = new MemoryGraphSnapshotService().buildSnapshot();
      deps.writeJson(res, {
        ok: true,
        data: {
          ...snap,
          stats: {
            nodeCount: snap.nodeCount,
            edgeCount: snap.edgeCount,
            byType: snap.byType,
          },
        },
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  if (pathname === '/api/v2/session-export' && (req.method === 'GET' || req.method === 'POST')) {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const service = new ZavorthSessionTranscriptExportService();
      const query = url.searchParams;
      let body: Record<string, unknown> = {};
      if (
        req.method === 'POST' &&
        typeof (req as { body?: unknown }).body === 'object' &&
        (req as { body?: unknown }).body
      ) {
        body = (req as { body?: Record<string, unknown> }).body || {};
      }
      const redactRaw = body.redact ?? query.get('redact');
      const redact = redactRaw === false || redactRaw === 'false' || redactRaw === '0' ? false : true;
      const snap = service.export({
        sessionId: String(body.sessionId || query.get('session') || query.get('sessionId') || '').trim() || undefined,
        format: String(body.format || query.get('format') || 'markdown').trim() as 'markdown' | 'html' | 'prompt',
        title: String(body.title || query.get('title') || '').trim() || undefined,
        exportPath: String(body.exportPath || query.get('exportPath') || '').trim() || undefined,
        approvalId: String(body.approvalId || query.get('approvalId') || '').trim() || undefined,
        redact,
        includeSystem: body.includeSystem === true || query.get('includeSystem') === 'true',
        messages: Array.isArray(body.messages) ? (body.messages as never) : undefined,
      });
      deps.writeJson(res, { ok: true, data: snap });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  if (pathname === '/api/v2/maturity/snapshot' && req.method === 'GET') {
    deps.writeJson(res, {
      ok: true,
      data: context.operationalMaturity.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/snapshot' && req.method === 'GET') {
    deps.writeJson(res, {
      ok: true,
      data: context.salesPack.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/business-mode' && req.method === 'GET') {
    const identity = context.readBusinessModeIdentity(req, url, {}, deps);
    if (!identity.authorized) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    deps.writeJson(res, {
      ok: true,
      data: context.salesPackBusinessMode.readSnapshot(identity),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/business-mode' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const identity = context.readBusinessModeIdentity(req, url, body, deps);
    if (!identity.authorized) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    const enabled = context.parseBoolean(body.enabled);
    if (enabled === null) {
      deps.writeJson(
        res,
        {
          ok: false,
          error: 'Campo "enabled" needs ser booleano.',
        },
        400,
      );
      return true;
    }
    deps.writeJson(res, {
      ok: true,
      data: context.salesPackBusinessMode.setEnabled({
        userId: identity.userId,
        profileId: identity.profileId,
        enabled,
        updatedBy: context.readOptionalString(body.updatedBy) || 'zavorthControl',
      }),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/demo' && req.method === 'POST') {
    const result = context.salesPack.seedDemoScenario();
    deps.writeJson(res, {
      ok: true,
      data: result,
      snapshot: context.salesPack.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/inbound' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const input = context.readSalesPackInboundMessage(body);
    if (!input) {
      deps.writeJson(
        res,
        {
          ok: false,
          error: 'Fields "text" and "customerId" must be non-empty strings.',
        },
        400,
      );
      return true;
    }

    const result = context.salesPack.processInboundMessage(input);
    deps.writeJson(res, {
      ok: true,
      data: result,
      snapshot: context.salesPack.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/channel-io/snapshot' && req.method === 'GET') {
    deps.writeJson(res, {
      ok: true,
      data: context.salesPackChannelIo.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/v2/sales-pack/channel-io/inbound' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const result = context.salesPackChannelIo.receiveInbound(context.readSalesPackChannelIoEnvelope(body, req.headers));
    deps.writeJson(
      res,
      {
        ok: result.ok,
        data: result,
        snapshot: context.salesPack.buildSnapshot(),
        channelIo: context.salesPackChannelIo.buildSnapshot(),
      },
      result.status === 'rejected' ? 400 : 200,
    );
    return true;
  }

  if (pathname === '/api/v2/sales-pack/channel-io/whatsapp-cloud' && req.method === 'POST') {
    const rawBody = await deps.readRawBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = rawBody.trim() ? (JSON.parse(rawBody) as unknown as Record<string, unknown>) : {};
    } catch (error: unknown) {
      deps.writeJson(res, { ok: false, error: 'Payload JSON invalid to WhatsApp Cloud API.' }, 400);
      return true;
    }
    const result = context.salesPackChannelIo.receiveInbound({
      provider: 'whatsapp-cloud-api',
      platform: 'whatsapp',
      headers: req.headers,
      rawBody,
      body,
    });
    deps.writeJson(
      res,
      {
        ok: result.ok,
        data: result,
        snapshot: context.salesPack.buildSnapshot(),
        channelIo: context.salesPackChannelIo.buildSnapshot(),
      },
      result.status === 'rejected' ? 400 : 200,
    );
    return true;
  }

  if (pathname === '/api/node-mesh/pairing/claim' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const result = context.transportRoutes.handleClaim(body, {
      nodeHeartbeat: deps.nodeHeartbeat,
      nodeMesh: deps.nodeMesh,
    });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/node-mesh/heartbeat' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const result = context.transportRoutes.handleHeartbeat(body, {
      nodeHeartbeat: deps.nodeHeartbeat,
      nodeMesh: deps.nodeMesh,
    });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/node-mesh/federated-message' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const sigHeader = req.headers['x-zavorth-signature'];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    const registry = new NodeRegistryService();
    const depsWithFederation = deps as ZavorthControlCoreRouteDeps & {
      readonly onFederatedMessage?: (
        envelope: import('./RemotePeerFederationBridge.js').FederatedPeerEnvelope,
      ) => Promise<{ readonly messageId: string }> | { readonly messageId: string };
    };
    const result = await context.transportRoutes.handleFederatedMessage(body, signature, {
      nodeHeartbeat: deps.nodeHeartbeat,
      nodeMesh: deps.nodeMesh,
      resolvePeerSharedSecret: (nodeId) => registry.getSecretValue(nodeId, 'sharedSecret'),
      onFederatedMessage:
        depsWithFederation.onFederatedMessage ??
        ((env) => ({ messageId: `fed-${env.nodeId}-${env.timestamp}` })),
    });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/node-mesh/space/invite/accept' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const peerLabel = typeof body.peerLabel === 'string' ? body.peerLabel.trim() : undefined;
    if (!code) {
      deps.writeJson(res, { ok: false, error: 'code is required.' }, 400);
      return true;
    }
    const depsWithInvite = deps as ZavorthControlCoreRouteDeps & {
      readonly onAcceptSpaceInvite?: (input: {
        readonly code: string;
        readonly peerLabel?: string;
      }) => Promise<Record<string, unknown>> | Record<string, unknown>;
    };
    if (!depsWithInvite.onAcceptSpaceInvite) {
      deps.writeJson(
        res,
        { ok: false, error: 'Remote space invite acceptance is not configured on this host.' },
        501,
      );
      return true;
    }
    try {
      const accepted = await depsWithInvite.onAcceptSpaceInvite({ code, peerLabel });
      deps.writeJson(res, { ok: true, ...accepted }, 200);
    } catch (err: unknown) {
      deps.writeJson(
        res,
        { ok: false, error: err instanceof Error ? err.message : 'Invite acceptance failed.' },
        400,
      );
    }
    return true;
  }

  if (pathname === '/api/node-mesh/live/snapshot' && req.method === 'GET') {
    if (!context.isNodeMeshLiveAuthorized(req, url, deps)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    deps.writeJson(res, {
      ok: true,
      live: globalLiveNodeRegistry.buildSnapshot(),
      nodeMesh: deps.nodeMesh?.buildSnapshot({}) || null,
    });
    return true;
  }

  if (pathname === '/api/node-mesh/live/events' && req.method === 'GET') {
    if (!context.isNodeMeshLiveAuthorized(req, url, deps)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    context.handleNodeMeshLiveEvents(req, res);
    return true;
  }

  if (pathname === '/api/node-mesh/live/disconnect' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    if (!context.isNodeMeshLiveAuthorized(req, url, deps, body)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    globalLiveNodeRegistry.markDisconnected(
      String(body.nodeId || '').trim(),
      String(body.reason || 'Disconnected through zavorthControl live endpoint.').trim(),
    );
    deps.writeJson(res, {
      ok: true,
      live: globalLiveNodeRegistry.buildSnapshot(),
    });
    return true;
  }

  if (pathname === '/api/webhooks/slack' && req.method === 'POST') {
    if (!deps.slackIngressGateway) {
      deps.writeJson(res, { ok: false, error: 'Slack webhook unavailable.' }, 503);
      return true;
    }

    const rawBody = await deps.readRawBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = rawBody.trim() ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch (error: unknown) {
      deps.writeJson(res, { ok: false, error: 'Payload JSON invalid to webhook do Slack.' }, 400);
      return true;
    }

    const result = await deps.slackIngressGateway.handleWebhookEvent({
      headers: req.headers,
      rawBody,
      body,
    });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/webhooks/whatsapp' && req.method === 'GET') {
    if (!deps.whatsappIngressGateway) {
      deps.writeText(res, 'WhatsApp webhook unavailable.', 503);
      return true;
    }

    const verification = deps.whatsappIngressGateway.handleWebhookVerification(url);
    deps.writeText(res, verification.textBody, verification.statusCode);
    return true;
  }

  if (pathname === '/api/webhooks/whatsapp' && req.method === 'POST') {
    if (!deps.whatsappIngressGateway) {
      deps.writeJson(res, { ok: false, error: 'WhatsApp webhook unavailable.' }, 503);
      return true;
    }

    const rawBody = await deps.readRawBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = rawBody.trim() ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch (error: unknown) {
      deps.writeJson(res, { ok: false, error: 'Payload JSON invalid to webhook do WhatsApp.' }, 400);
      return true;
    }

    const result = await deps.whatsappIngressGateway.handleWebhookEvent({
      headers: req.headers,
      rawBody,
      body,
    });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/webhooks/instagram' && req.method === 'GET') {
    if (!deps.instagramIngressGateway) {
      deps.writeText(res, 'Instagram webhook unavailable.', 503);
      return true;
    }

    const verification = deps.instagramIngressGateway.handleWebhookVerification(url);
    deps.writeText(res, verification.textBody, verification.statusCode);
    return true;
  }

  if (pathname === '/api/webhooks/instagram' && req.method === 'POST') {
    if (!deps.instagramIngressGateway) {
      deps.writeJson(res, { ok: false, error: 'Instagram webhook unavailable.' }, 503);
      return true;
    }

    const body = await deps.readJsonBody(req);
    const result = await deps.instagramIngressGateway.handleWebhookEvent({ body });
    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  if (pathname === '/api/webhooks/teams' && req.method === 'POST') {
    if (!deps.teamsIngressGateway) {
      deps.writeJson(res, { ok: false, error: 'Teams webhook unavailable.' }, 503);
      return true;
    }

    const rawBody = await deps.readRawBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = rawBody.trim() ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch (error: unknown) {
      deps.writeJson(res, { ok: false, error: 'Payload JSON invalid to webhook do Teams.' }, 400);
      return true;
    }
    const result = await deps.teamsIngressGateway.handleWebhookEvent({
      headers: req.headers,
      rawBody,
      body,
    });

    deps.writeJson(res, result.body, result.statusCode);
    return true;
  }

  const a2ui =
    deps.a2ui ??
    (() => {
      logger.warn('[ZavorthControlPlatformRoutes] deps.a2ui is missing; using resilient ZavorthA2UIService fallback');
      return new ZavorthA2UIService();
    })();

  if (pathname === '/api/v2/a2ui/snapshot' && req.method === 'GET') {
    const surfaceId = url.searchParams.get('surfaceId') || undefined;
    const snapshot =
      typeof a2ui.readSnapshot === 'function'
        ? a2ui.readSnapshot(surfaceId)
        : {
            generatedAt: new Date().toISOString(),
            protocolVersion: 'a2ui.v1',
            capabilities: ['snapshot'],
            allowedComponents: [],
            surfaceId: surfaceId || null,
            surfaces: typeof a2ui.listSurfaces === 'function' ? a2ui.listSurfaces() : [],
            commands: {
              snapshot: '/api/v2/a2ui/snapshot',
              action: '/api/v2/a2ui/action',
              events: '/api/v2/a2ui/events',
              stream: '/api/v2/a2ui/stream',
              assets: '/api/v2/a2ui/assets',
            },
          };
    deps.writeJson(res, { ok: true, data: snapshot });
    return true;
  }

  if (pathname === '/api/v2/a2ui/events' && req.method === 'GET') {
    const surfaceId = url.searchParams.get('surfaceId') || undefined;
    const limitRaw = url.searchParams.get('limit');
    const limit = limitRaw ? safeParseInt(limitRaw, 20) : 20;
    const events =
      typeof a2ui.listEvents === 'function'
        ? a2ui.listEvents(surfaceId, Number.isFinite(limit) ? limit : 20)
        : [];
    deps.writeJson(res, { ok: true, data: events });
    return true;
  }

  if (pathname === '/api/v2/a2ui/stream' && req.method === 'GET') {
    const surfaceId = url.searchParams.get('surfaceId') || undefined;
    const limitRaw = url.searchParams.get('limit');
    const limit = limitRaw ? safeParseInt(limitRaw, 20) : 20;
    const stream =
      typeof a2ui.readStream === 'function'
        ? a2ui.readStream(surfaceId, Number.isFinite(limit) ? limit : 20)
        : {
            generatedAt: new Date().toISOString(),
            protocolVersion: 'a2ui.v1',
            surfaceId: surfaceId || null,
            items: [],
            commands: {
              events: '/api/v2/a2ui/events',
              action: '/api/v2/a2ui/action',
            },
          };
    deps.writeJson(res, { ok: true, data: stream });
    return true;
  }

  if (pathname === '/api/v2/a2ui/assets' && req.method === 'GET') {
    const surfaceId = url.searchParams.get('surfaceId') || undefined;
    const assets = typeof a2ui.listAssets === 'function' ? a2ui.listAssets(surfaceId) : [];
    deps.writeJson(res, { ok: true, data: assets });
    return true;
  }

  if (pathname === '/api/v2/a2ui/action' && req.method === 'POST') {
    const body = await deps.readJsonBody(req);
    if (
      !body['surfaceId'] ||
      typeof body['surfaceId'] !== 'string' ||
      !body.actionId ||
      typeof body.actionId !== 'string'
    ) {
      deps.writeJson(
        res,
        {
          ok: false,
          error: 'Fields "surfaceId" (string) and "actionId" (string) are required.',
        },
        400,
      );
      return true;
    }

    if (typeof a2ui.dispatchAction !== 'function') {
      deps.writeJson(
        res,
        {
          ok: false,
          error: 'A2UI action dispatch unavailable nesta surface.',
        },
        503,
      );
      return true;
    }

    const result = await a2ui.dispatchAction({
      surfaceId: body['surfaceId'] as string,
      actionId: body.actionId,
      requestedBy: typeof body['requestedBy'] === 'string' ? body['requestedBy'] : 'zavorthControl',
      payload: body.payload && typeof body.payload === 'object' ? (body.payload as Record<string, unknown>) : {},
      correlation:
        body.correlation && typeof body.correlation === 'object' ? (body.correlation as Record<string, unknown>) : null,
    });
    deps.writeJson(res, result, result.ok ? 200 : result.status === 'not_found' ? 404 : 409);
    return true;
  }

  if (pathname === '/api/v2/a2ui/surfaces' && req.method === 'GET') {
    deps.writeJson(res, {
      ok: true,
      deprecated: true,
      canonical: '/api/v2/a2ui/snapshot',
      data: a2ui?.listSurfaces ? a2ui.listSurfaces() : [],
    });
    return true;
  }

  if (pathname.startsWith('/api/v2/a2ui/surface/') && req.method === 'GET') {
    const surfaceId = pathname.split('/').pop() || '';
    const state = a2ui?.getSurfaceState ? a2ui.getSurfaceState(surfaceId) : null;
    deps.writeJson(res, {
      ok: !!state,
      deprecated: true,
      canonical: `/api/v2/a2ui/snapshot...surfaceId=${encodeURIComponent(surfaceId)}`,
      data: state,
    });
    return true;
  }

  if (pathname === '/api/v2/media/generate' && req.method === 'POST') {
    if (deps.authService && !deps.authService.resolveAuthenticatedIdentity(req)) {
      deps.writeJson(res, { ok: false, error: 'Unauthorized' }, 401);
      return true;
    }
    try {
      const body = await deps.readJsonBody(req);
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const styleHint = typeof body.style === 'string' && body.style.trim() ? body.style.trim() : null;
      const sizeHint = typeof body.size === 'string' && body.size.trim() ? body.size.trim() : '1024x1024';
      const result = await new MediaGenerationService().generate({
        prompt,
        modality: 'image',
        count: 1,
        sizeHint,
        styleHint,
      });
      if (!result.ok || result.artifacts.length === 0) {
        deps.writeJson(
          res,
          {
            ok: false,
            code: result.error?.code || 'GENERATION_FAILED',
            error: result.error?.providerDetail || result.error?.message || result.summary,
          },
          result.error?.code === 'PROVIDER_UNAVAILABLE' ? 503 : 422,
        );
        return true;
      }
      const primary = result.artifacts[0];
      let previewDataUrl: string | undefined;
      try {
        const bytes = await fs.readFile(primary.storageRef);
        previewDataUrl = `data:${primary.contentType};base64,${bytes.toString('base64')}`;
      } catch (readErr: unknown) {
        logger.warn('[PlatformRoutes] Failed to inline generated media artifact:', readErr);
      }
      deps.writeJson(res, {
        ok: true,
        data: {
          artifactId: primary.artifactId,
          storageRef: primary.storageRef,
          contentType: primary.contentType,
          previewDataUrl,
        },
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      deps.writeJson(res, { ok: false, error: (err as Error).message }, 500);
    }
    return true;
  }

  return null;
}
