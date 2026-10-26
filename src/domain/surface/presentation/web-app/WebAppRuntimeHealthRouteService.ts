import * as http from 'http';

import { config } from '../../../../shared/config/index.js';
import { ZavorthRuntimeReadinessService } from '../../../../domain/governance/infrastructure/health/ZavorthRuntimeReadinessService.js';
import { ZavorthRuntimeGuidedFixesService } from '../../../infrastructure/application/ZavorthRuntimeGuidedFixesService.js';
import { ZavorthRuntimeReadinessUxService } from '../../../../domain/governance/infrastructure/health/ZavorthRuntimeReadinessUxService.js';
import { ZavorthReadyToGoService } from '../../../../application/services/ZavorthReadyToGoService.js';
import { ZavorthStayOnlineService } from '../../../../application/services/ZavorthStayOnlineService.js';
import { LlmRoleRoutingService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRoleRoutingService.js';
import {
  normalizeRoleSurface,
  resolveLlmRoleScopeId,
  type LlmRoleBinding,
  type LlmRoleRoutingConfig,
} from '../../../../contracts/runtime/LlmRoleRoutingContract.js';
import { LlmRoleSurfaceCommands } from '../../../../../src/domain/providers/infrastructure/llm/LlmRoleSurfaceCommands.js';
import { getRuntimeCompositionRoot } from '../../../execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { isLoopbackRemoteAddress, resolveLearningLoopApiUserId } from '../../../security/application/ZavorthLearningWriteAuth.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';

export class WebAppRuntimeHealthRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/runtime/readiness' && req.method === 'GET') {
      const userId = String(url.searchParams.get('userId') || 'zavorthControl-operator');
      const sessionId = String(url.searchParams.get('sessionId') || 'zavorthControl-runtime-readiness');
      const readiness = await new ZavorthRuntimeReadinessService().buildSnapshot({
        userId,
        sessionId,
        workspaceHint: config.projectRoot,
      });
      const runtimeReadinessUx = new ZavorthRuntimeReadinessUxService().buildSnapshot(readiness);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: runtimeReadinessUx.generatedAt,
          runtimeReadinessUx,
          readiness: url.searchParams.get('detail') === 'technical' ? readiness : undefined,
          safety: runtimeReadinessUx.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/readiness/fixes' && req.method === 'GET') {
      const userId = String(url.searchParams.get('userId') || 'zavorthControl-operator');
      const sessionId = String(url.searchParams.get('sessionId') || 'zavorthControl-runtime-guided-fixes');
      const readiness = await new ZavorthRuntimeReadinessService().buildSnapshot({
        userId,
        sessionId,
        workspaceHint: config.projectRoot,
      });
      const runtimeGuidedFixes = new ZavorthRuntimeGuidedFixesService().buildSnapshot(readiness);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: runtimeGuidedFixes.generatedAt,
          runtimeGuidedFixes,
          safety: runtimeGuidedFixes.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/ready-to-go' && req.method === 'GET') {
      const refreshProviders = url.searchParams.get('refreshProviders') === 'true';
      const readyToGo = await new ZavorthReadyToGoService().buildSnapshot({
        refreshProviders,
        includeAdvancedProviders: url.searchParams.get('advanced') === 'true',
        userId: String(url.searchParams.get('userId') || 'zavorthControl-operator'),
        sessionId: String(url.searchParams.get('sessionId') || 'zavorthControl-ready-to-go'),
        workspaceHint: config.projectRoot,
      });
      deps.writeJson(
        res,
        {
          ok: true,
          live: refreshProviders,
          generatedAt: readyToGo.generatedAt,
          readyToGo,
          safety: readyToGo.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/stay-online' && req.method === 'GET') {
      const refreshProviders = url.searchParams.get('refreshProviders') === 'true';
      const stayOnline = await new ZavorthStayOnlineService().buildSnapshot({
        refreshProviders,
        writeSnapshot: url.searchParams.get('write') === 'true',
        intervalMs: Number(url.searchParams.get('intervalMs') || 0) || undefined,
        userId: String(url.searchParams.get('userId') || 'zavorthControl-operator'),
        sessionId: String(url.searchParams.get('sessionId') || 'zavorthControl-stay-online'),
        workspaceHint: config.projectRoot,
      });
      deps.writeJson(
        res,
        {
          ok: true,
          live: refreshProviders,
          generatedAt: stayOnline.generatedAt,
          stayOnline,
          safety: stayOnline.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/providers/readiness' && req.method === 'GET') {
      if (this.service.isProviderLiveProbeRequested(url)) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'provider_live_probe_requires_explicit_operator_cli_or_approved_api',
            detail:
              'ZavorthControl exposes readiness/projection only. Live provider probes do not run on a normal Control render.',
          },
          403,
        );
        return true;
      }
      const providerCockpit = await this.service.buildProviderCockpitProjection(url);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: providerCockpit.generatedAt,
          providerCockpit,
          safety: providerCockpit.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/llm-roles' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const roleService = new LlmRoleRoutingService();
        const surfaceCommands = new LlmRoleSurfaceCommands(roleService);
        const runtime = getRuntimeCompositionRoot('web-app').getLlmRuntimeService();
        const isUsable = (name: string) => runtime.isProviderAvailable(name);
        // Same loopback-or-auth gate as /api/learning-loop so Desktop/Control keep working on 127.0.0.1.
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
        const surface = normalizeRoleSurface(url.searchParams.get('surface') || 'control');
        const scopeId = resolveLlmRoleScopeId({ userId, surface });
        const cmdCtx = {
          userId,
          surface,
          roleScopeId: scopeId,
          isProviderUsable: isUsable,
        };

        if (req.method === 'GET') {
          await roleService.refreshLiveCatalog(isUsable).catch(() => 0);
          const configRoles = roleService.getConfig(scopeId);
          const health = roleService.healthCheck(scopeId, isUsable);
          const proposal = roleService.buildSetupQuestion(isUsable);
          deps.writeJson(
            res,
            {
              ok: true,
              scopeId,
              surface,
              roles: configRoles,
              health,
              proposal: proposal.proposal,
              usableSummary: proposal.usableSummary,
              statusText: surfaceCommands.formatStatus(cmdCtx),
              forceStrongActive: roleService.isForceStrongActive(scopeId),
            },
            200,
          );
          return true;
        }

        const body = (await deps.readJsonBody(req).catch(() => ({}))) as Record<string, unknown>;
        if (body?.action === 'set') {
          const next = roleService.setRoles(scopeId, {
            default: (body.default as LlmRoleBinding | null) ?? undefined,
            strong: (body.strong as LlmRoleBinding | null) ?? undefined,
            background: (body.background as LlmRoleBinding | null) ?? undefined,
            strongOnDefaultFailure: typeof body.strongOnDefaultFailure === 'boolean' ? body.strongOnDefaultFailure : undefined,
            taskStrong: body.taskStrong as LlmRoleRoutingConfig['taskStrong'],
            source: 'ui',
          });
          deps.writeJson(
            res,
            {
              ok: true,
              surface,
              roles: next,
              statusText: surfaceCommands.formatStatus(cmdCtx),
            },
            200,
          );
          return true;
        }
        if (body?.action === 'forceStrong') {
          const next = roleService.setForceStrong(scopeId, body.enabled !== false);
          deps.writeJson(
            res,
            {
              ok: true,
              surface,
              roles: next,
              statusText: surfaceCommands.formatStatus(cmdCtx),
            },
            200,
          );
          return true;
        }
        if (body?.action === 'dismiss') {
          const next = roleService.dismissPrompt(scopeId);
          deps.writeJson(res, { ok: true, surface, roles: next }, 200);
          return true;
        }
        if (body?.action === 'setup') {
          const prompt = surfaceCommands.promptSetup(cmdCtx, true);
          deps.writeJson(
            res,
            {
              ok: true,
              surface,
              prompt: prompt.text,
              reason: prompt.reason,
              roles: roleService.getConfig(scopeId),
            },
            200,
          );
          return true;
        }
        deps.writeJson(res, { ok: false, error: 'unknown_action' }, 400);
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

    if (pathname === '/api/providers/model-catalog' && req.method === 'GET') {
      if (this.service.isProviderLiveProbeRequested(url)) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'provider_model_catalog_live_probe_requires_explicit_operator_cli_or_approved_api',
            detail:
              'zavorthControl renders the provider/model catalog without hidden live calls. Live proof must be triggered explicitly by the operator.',
          },
          403,
        );
        return true;
      }
      const providerModelCatalog = await this.service.buildProviderModelCatalogProjection(url);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: providerModelCatalog.generatedAt,
          providerModelCatalog,
          safety: providerModelCatalog.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/providers/activation' && req.method === 'GET') {
      if (this.service.isProviderLiveProbeRequested(url)) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'provider_activation_live_probe_requires_explicit_operator_cli_or_approved_api',
            detail:
              'zavorthControl renders provider activation without hidden live calls. Live proof must be explicitly triggered by the operator.',
          },
          403,
        );
        return true;
      }
      const providerActivation = await this.service.buildProviderActivationProjection(url);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: providerActivation.generatedAt,
          providerActivation,
          safety: providerActivation.safety,
        },
        200,
      );
      return true;
    }

    return false;
  }
}
