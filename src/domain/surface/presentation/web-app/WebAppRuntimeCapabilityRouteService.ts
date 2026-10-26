import * as http from 'http';

import { ZavorthCapabilityMeshService } from '../../../ecosystem/application/ZavorthCapabilityMeshService.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';

export class WebAppRuntimeCapabilityRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/runtime/capability-mesh' && req.method === 'GET') {
      const mesh = new ZavorthCapabilityMeshService();
      const snapshot = mesh.buildSnapshot({
        requestText: url.searchParams.get('request') || url.searchParams.get('intent') || '',
        requestedBy: url.searchParams.get('requestedBy') || 'zavorthControl-operator',
        channel: 'zavorthControl',
        preferExternal: url.searchParams.get('preferExternal') === 'true',
        allowExternalAgents: url.searchParams.get('allowExternalAgents') !== 'false',
        allowSkillCreation: url.searchParams.get('allowSkillCreation') !== 'false',
        allowExternalAdaptation: url.searchParams.get('allowExternalAdaptation') !== 'false',
        maxCandidates: Number(url.searchParams.get('maxCandidates') || 0) || null,
      });
      deps.writeJson(
        res,
        { ok: true, live: false, generatedAt: snapshot.generatedAt, capabilityMesh: snapshot, safety: snapshot.safety },
        200,
      );
      return true;
    }

    if (pathname === '/api/runtime/capability-mesh' && req.method === 'POST') {
      const body = await deps.readJsonBody(req);
      const mesh = new ZavorthCapabilityMeshService();
      const snapshot = mesh.buildSnapshot({
        requestText: String(body?.request || body?.intent || body?.prompt || '').trim(),
        requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
        channel: String(body?.channel || 'zavorthControl').trim(),
        preferExternal: body?.preferExternal === true,
        allowExternalAgents: body?.allowExternalAgents !== false,
        allowSkillCreation: body?.allowSkillCreation !== false,
        allowExternalAdaptation: body?.allowExternalAdaptation !== false,
        maxCandidates: Number(body?.maxCandidates || 0) || null,
      });
      deps.writeJson(
        res,
        { ok: true, live: false, generatedAt: snapshot.generatedAt, capabilityMesh: snapshot, safety: snapshot.safety },
        200,
      );
      return true;
    }

    return false;
  }
}
