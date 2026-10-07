import * as http from 'http';

import { ZavorthExternalAgentOnboardingService } from '../../../../services/ZavorthExternalAgentOnboardingService.js';
import { ZavorthExternalAgentGatewayService } from '../../../../services/ZavorthExternalAgentGatewayService.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import {
  isExternalAgentApiApprovalAccepted,
  isExternalAgentApiApprovalRequested,
  normalizeExternalAgentAdapter,
  normalizeExternalAgentIsolation,
  normalizeExternalAgentNetwork,
  normalizeExternalAgentPromptMode,
} from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeExternalAgentRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/runtime/external-agent-onboarding' && req.method === 'GET') {
      const onboarding = new ZavorthExternalAgentOnboardingService().buildSnapshot({
        consent: url.searchParams.get('consent') === 'true',
        pathHint: url.searchParams.get('path'),
        approximatePathHint: url.searchParams.get('approxPath') || url.searchParams.get('approximatePath'),
        commandHint: url.searchParams.get('command') || url.searchParams.get('cli'),
        endpointHint: url.searchParams.get('endpoint') || url.searchParams.get('url'),
        requestedBy: url.searchParams.get('requestedBy') || 'zavorthControl-operator',
        maxDepth: Number(url.searchParams.get('maxDepth') || 0) || null,
        writeSnapshot: url.searchParams.get('write') === 'true',
      });
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: onboarding.generatedAt,
          onboarding,
          safety: onboarding.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/external-agent-onboarding' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const onboarding = new ZavorthExternalAgentOnboardingService().buildSnapshot({
        consent: body?.consent === true || body?.readOnlyConsent === true,
        pathHint: String(body?.path || body?.pathHint || '').trim() || null,
        approximatePathHint:
          String(body?.approxPath || body?.approximatePath || body?.approximatePathHint || '').trim() || null,
        commandHint: String(body?.command || body?.cli || body?.commandHint || '').trim() || null,
        endpointHint: String(body?.endpoint || body?.url || body?.endpointHint || '').trim() || null,
        requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
        maxDepth: Number(body?.maxDepth || 0) || null,
        writeSnapshot: body?.write === true,
      });
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: onboarding.generatedAt,
          onboarding,
          safety: onboarding.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/external-agents' && req.method === 'GET') {
      const gateway = new ZavorthExternalAgentGatewayService();
      const registry = gateway.buildRegistrySnapshot();
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: registry.generatedAt,
          registry,
          safety: registry.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/external-agents' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const gateway = new ZavorthExternalAgentGatewayService();
      const action = String(body?.action || body?.kind || '')
        .trim()
        .toLowerCase();
      const approvalRequested = isExternalAgentApiApprovalRequested(body);
      const apiApprovalAccepted = isExternalAgentApiApprovalAccepted(req, body);
      const apiApprovalSafety = {
        apiApprovalAccepted,
        bodyApprovalIgnored: approvalRequested && !apiApprovalAccepted,
        approvalRequiresHeaderToken: true,
      };
      if (action === 'register') {
        const receipt = gateway.registerProfile({
          id: String(body?.id || '').trim() || null,
          label: String(body?.label || '').trim() || null,
          adapter: normalizeExternalAgentAdapter(body?.adapter),
          root: String(body?.root || body?.cwd || '').trim() || null,
          command: String(body?.command || body?.cmd || '').trim() || null,
          args: Array.isArray(body?.args) ? body.args.map((entry: unknown) => String(entry)) : [],
          endpoint: String(body?.endpoint || body?.url || '').trim() || null,
          promptMode: normalizeExternalAgentPromptMode(body?.promptMode),
          enableLive: body?.enableLive === true && apiApprovalAccepted,
          allowRemoteNetwork: body?.allowRemoteNetwork === true && apiApprovalAccepted,
          isolation: normalizeExternalAgentIsolation(body?.isolation || body?.sandbox),
          dockerImage: String(body?.dockerImage || body?.sandboxImage || '').trim() || null,
          wslDistro: String(body?.wslDistro || '').trim() || null,
          workspaceMount: String(body?.workspaceMount || body?.mount || '').trim() || null,
          sandboxWorkdir: String(body?.sandboxWorkdir || body?.containerWorkdir || '').trim() || null,
          network: normalizeExternalAgentNetwork(body?.network),
          readOnlyRoot: body?.readOnlyRoot === true,
          requireStrongIsolation: body?.requireStrongIsolation === true,
          approvalGranted: apiApprovalAccepted,
          requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
          source: 'api',
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: receipt.execution.liveExecutionPerformed,
            receipt,
            safety: { ...receipt.safety, ...apiApprovalSafety },
          },
          200,
        );
        return true;
      }
      if (action === 'run' || action === 'invoke') {
        const receipt = await gateway.invoke({
          profileId: String(body?.id || body?.profileId || '').trim(),
          prompt: String(body?.prompt || body?.message || '').trim(),
          approvalGranted: apiApprovalAccepted,
          dryRun: body?.dryRun === true || !apiApprovalAccepted,
          timeoutMs: Number(body?.timeoutMs || 0) || null,
          requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: receipt.execution.liveExecutionPerformed,
            receipt,
            safety: { ...receipt.safety, ...apiApprovalSafety },
          },
          200,
        );
        return true;
      }
      deps.writeJson(res, { ok: false, error: 'unknown_external_agent_gateway_action' }, 400);
      return true;
    }

    return false;
  }
}
