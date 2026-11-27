import { assertProviderRequestTargetAllowed } from './EgressGuard.js';
import { safeFetch, type SafeFetchOptions } from './SafeFetchService.js';

export async function sanitizedProviderFetch(
  url: string,
  init?: RequestInit,
  options?: SafeFetchOptions,
): Promise<Response> {
  await assertProviderRequestTargetAllowed(url);
  const allowPrivateLoopback = process.env.ALLOW_PRIVATE_EGRESS_TARGETS === 'true';
  return safeFetch(url, init, {
    serviceName: 'Provider fetch',
    ...(allowPrivateLoopback
      ? {
          allowPrivateEnvVar: 'ALLOW_PRIVATE_EGRESS_TARGETS',
          allowLoopback: true,
          forceHttps: false,
        }
      : {}),
    ...options,
  });
}