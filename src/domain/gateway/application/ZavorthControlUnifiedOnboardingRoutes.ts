import type * as http from 'node:http';
import { handleUnifiedOnboardingHttpRequest } from '../../../application/services/UnifiedOnboardingHttpHandler.js';
import type { ZavorthControlCoreRouteDeps } from './ZavorthControlCoreRouteService.js';

export async function handleControlUnifiedOnboardingRoutes(input: {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  url: URL;
  pathname: string;
  deps: ZavorthControlCoreRouteDeps;
}): Promise<boolean | null> {
  const { req, res, url, pathname, deps } = input;
  if (
    pathname !== '/api/onboarding/unified' &&
    pathname !== '/api/onboarding/unified/catalog' &&
    pathname !== '/api/onboarding/model-picker'
  ) {
    return null;
  }

  const result = await handleUnifiedOnboardingHttpRequest({
    method: req.method || 'GET',
    pathname,
    searchParams: url.searchParams,
    readBody: async () => deps.readJsonBody(req),
  });
  if (!result) {
    return false;
  }
  deps.writeJson(res, result.body, result.status);
  return true;
}
