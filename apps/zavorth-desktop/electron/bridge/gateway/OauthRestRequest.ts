import { isGatewayAuthRejection } from './ConnectionProfile.js';
import { NativeAuthChangedError, type NativeAccessTokenOptions } from './NativeAccessToken.js';
import { shouldRotateNativeTokenAfterRejection } from './NativeAuthDecisions.js';

export interface OauthRestRequestDeps<T> {
  ensureNativeAccessToken: (baseUrl: string, options?: NativeAccessTokenOptions) => Promise<string | null>;
  requestWithBearer: (accessToken: string) => Promise<T>;
  requestWithCookie: () => Promise<T>;
}

async function cookieFallback<T>(request: () => Promise<T>, nativeError: unknown): Promise<T> {
  // An old request must not cross into a newly selected identity's cookie jar.
  if (nativeError instanceof NativeAuthChangedError) {
    throw nativeError;
  }

  try {
    return await request();
  } catch (cookieError) {
    if (isGatewayAuthRejection(cookieError)) {
      throw nativeError;
    }

    throw cookieError;
  }
}

/**
 * Native-first OAuth selection for REST, readiness, downloads and media.
 * Cookie coexistence can recover a failed refresh, but an empty cookie jar
 * cannot turn that transport failure into a terminal sign-in verdict.
 * Never replay a submitted request: it may be a non-idempotent mutation.
 */
export async function requestWithOauthFallback<T>(baseUrl: string, deps: OauthRestRequestDeps<T>): Promise<T> {
  let nativeAccessToken: string | null;

  try {
    nativeAccessToken = await deps.ensureNativeAccessToken(baseUrl);
  } catch (error) {
    return cookieFallback(deps.requestWithCookie, error);
  }

  return nativeAccessToken ? deps.requestWithBearer(nativeAccessToken) : deps.requestWithCookie();
}

export interface MintGatewayWsTicketDeps {
  ensureNativeAccessToken: OauthRestRequestDeps<unknown>['ensureNativeAccessToken'];
  fetchJson: (url: string, token: string | null, options: Record<string, unknown>) => Promise<unknown>;
  fetchJsonViaOauthSession: (url: string, options: Record<string, unknown>) => Promise<unknown>;
}

/** Ticket minting is replay-safe, unlike arbitrary REST mutations. */
export async function mintGatewayWsTicket(
  baseUrl: string,
  deps: MintGatewayWsTicketDeps,
  headers: Record<string, string> = {},
): Promise<string> {
  const url = `${baseUrl}/api/auth/ws-ticket`;
  const options: Record<string, unknown> = { method: 'POST', timeoutMs: 8_000, headers };

  const ticketFrom = async (request: Promise<unknown>): Promise<string> => {
    const body = (await request) as { ticket?: unknown } | null;

    if (!body?.ticket || typeof body.ticket !== 'string') {
      throw new Error('Gateway did not return a WS ticket.');
    }

    return body.ticket;
  };

  const mintWithBearer = (bearer: string): Promise<string> =>
    ticketFrom(deps.fetchJson(url, null, { ...options, bearer }));
  const requestWithCookie = (): Promise<string> => ticketFrom(deps.fetchJsonViaOauthSession(url, options));

  return requestWithOauthFallback(baseUrl, {
    ensureNativeAccessToken: deps.ensureNativeAccessToken,
    requestWithCookie,
    requestWithBearer: async (nativeAt) => {
      try {
        try {
          return await mintWithBearer(nativeAt);
        } catch (error) {
          // Only a structured 401 earns one forced refresh; never a 403.
          if (!shouldRotateNativeTokenAfterRejection(error)) {
            throw error;
          }

          const rotatedAt = await deps.ensureNativeAccessToken(baseUrl, {
            forceRefresh: true,
            rejectedAccessToken: nativeAt,
          });

          if (!rotatedAt || rotatedAt === nativeAt) {
            throw error;
          }

          return await mintWithBearer(rotatedAt);
        }
      } catch (error) {
        return cookieFallback(requestWithCookie, error);
      }
    },
  });
}
