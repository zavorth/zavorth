import { gatewayTicketFailure } from './ConnectionProfile.js';
import { oauthTicketFailureAuthMessage } from './NativeAuthDecisions.js';

export function isZavorthCloudAgentUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;

    return host.endsWith('.agents.zavorth.com') || host.includes('agents.zavorth');
  } catch {
    return false;
  }
}

/** HTTP 502/503/504 from the backend — a server-side fault, not connectivity/auth. */
export function isServerSideHttpError(error: unknown): { statusCode: number; detail: string } | null {
  if (!(error instanceof Error)) {
    return null;
  }

  if ('statusCode' in error) {
    const structured = Number((error as { statusCode?: unknown }).statusCode);

    if (Number.isInteger(structured) && (structured === 502 || structured === 503 || structured === 504)) {
      return { statusCode: structured, detail: error.message };
    }
  }

  const match = /^(\d{3}):/.exec(error.message);

  if (!match) {
    return null;
  }

  const code = Number.parseInt(match[1] ?? '', 10);

  if (code === 502 || code === 503 || code === 504) {
    return { statusCode: code, detail: error.message };
  }

  return null;
}

export class CloudBackendDownError extends Error {
  readonly isCloudBackendDown = true;
  readonly statusCode: number;
  readonly detail: string;

  constructor(message: string, statusCode: number, detail: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'CloudBackendDownError';
    this.statusCode = statusCode;
    this.detail = detail;
  }
}

/**
 * The one factory for the actionable Zavorth Cloud agent-is-down error.
 * Returns null unless the backend is a *.agents.zavorth.com host AND the
 * error classifies as 502/503/504.
 */
export function makeZavorthCloudBackendDownError(baseUrl: string, error: unknown): CloudBackendDownError | null {
  if (!isZavorthCloudAgentUrl(baseUrl)) {
    return null;
  }

  const serverError = isServerSideHttpError(error);

  if (serverError === null) {
    return null;
  }

  let hostname = baseUrl;

  try {
    hostname = new URL(baseUrl).hostname;
  } catch {
    void 0;
  }

  const detail = error instanceof Error ? error.message : String(error ?? '');

  return new CloudBackendDownError(
    `Zavorth Cloud agent ${hostname} is down ` +
      `(HTTP ${serverError.statusCode}: server-side fault). ` +
      'Check https://portal.zavorth.com for backend status, ' +
      'or switch to Local mode in Settings → Gateway. ' +
      'You can also reach out on Discord at discord.gg/zavorth ' +
      `for immediate assistance. Original detail: ${detail}`,
    serverError.statusCode,
    detail,
    error,
  );
}

interface RemoteOauthTicketDeps {
  hasNativeSession: (baseUrl: string) => boolean;
  mintGatewayWsTicket: (baseUrl: string, headers: Record<string, string>) => Promise<string>;
}

// Roster dials use this same mint path before readiness; the ordinary 10s
// deadline can discard a healthy OAuth source while its cold session warms.
export function rosterSourceEnumerationTimeoutMs(connection: { kind?: string; authMode?: string }): number {
  return (connection.kind === 'remote' || connection.kind === 'cloud') && connection.authMode === 'oauth'
    ? 30_000
    : 10_000;
}

export async function resolveRemoteOauthTicket(
  baseUrl: string,
  headers: Record<string, string>,
  deps: RemoteOauthTicketDeps,
): Promise<string> {
  // The mint is authoritative: a cold cookie partition may not yet report
  // a session. Snapshot native state only for copy; a rejected mint can
  // erase it.
  const hadNativeSession = deps.hasNativeSession(baseUrl);

  try {
    return await deps.mintGatewayWsTicket(baseUrl, headers);
  } catch (error) {
    throw (
      makeZavorthCloudBackendDownError(baseUrl, error) ??
      gatewayTicketFailure(
        error,
        oauthTicketFailureAuthMessage(hadNativeSession),
        'Could not reach the remote Zavorth gateway while refreshing its WebSocket ticket. Try reconnecting.',
      )
    );
  }
}
