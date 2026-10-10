import { assertProviderRequestTargetAllowed } from './EgressGuard.js';
import { safeFetch, type SafeFetchOptions } from './SafeFetchService.js';

export async function sanitizedProviderFetch(
  url: string,
  init?: RequestInit,
  options?: SafeFetchOptions,
): Promise<Response> {
  await assertProviderRequestTargetAllowed(url);
  return safeFetch(url, init, { serviceName: 'Provider fetch', ...options });
}