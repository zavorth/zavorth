import { remoteRequestMatchesBaseUrl } from './ConnectionProfile.js';

export interface RemoteHeaderSource {
  headers?: Record<string, string>;
  kind?: string;
  url?: string;
}

interface RemoteRequestDetails {
  url: string;
  requestHeaders?: Record<string, string>;
}

type RemoteRequestCallback = (result: { requestHeaders?: Record<string, string> }) => void;

interface SessionLike {
  webRequest?: {
    onBeforeSendHeaders?: (
      listener: (details: RemoteRequestDetails, callback: RemoteRequestCallback) => void,
    ) => void;
  };
}

/**
 * Header blocks that Chromium (login window, renderer WS) may attach to a
 * remote gateway request. Registry profiles are the live source. Longer
 * base URLs win so a path-prefixed gateway is not shadowed by its origin
 * sibling. Values arrive already sanitized by the profile normalizer.
 */
export function collectRemoteHeaderSources(input: {
  connections?: RemoteHeaderSource[];
  v1Remote?: RemoteHeaderSource | null;
}): RemoteHeaderSource[] {
  const sources: RemoteHeaderSource[] = [];

  for (const connection of input.connections || []) {
    if (connection.kind && connection.kind !== 'remote' && connection.kind !== 'cloud') {
      continue;
    }

    if (!connection.url || !connection.headers || Object.keys(connection.headers).length === 0) {
      continue;
    }

    sources.push({ headers: connection.headers, url: connection.url });
  }

  if (input.v1Remote?.url && input.v1Remote.headers && Object.keys(input.v1Remote.headers).length > 0) {
    sources.push({
      headers: input.v1Remote.headers,
      url: input.v1Remote.url,
    });
  }

  return sources.sort((a, b) => String(b.url || '').length - String(a.url || '').length);
}

export function resolveRemoteRequestHeaders(
  requestUrl: string,
  options: { exactHeaders?: Record<string, string>; sources?: RemoteHeaderSource[] } = {},
): Record<string, string> {
  const exact = options.exactHeaders || {};

  if (Object.keys(exact).length > 0) {
    return exact;
  }

  for (const source of options.sources || []) {
    if (!source.url || !source.headers) {
      continue;
    }

    if (Object.keys(source.headers).length > 0 && remoteRequestMatchesBaseUrl(requestUrl, source.url)) {
      return source.headers;
    }
  }

  return {};
}

export function formatLoadUrlExtraHeaders(headers: Record<string, string> = {}): string {
  return Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n');
}

export function oauthLoginLoadUrlOptions(headers: Record<string, string> = {}): { extraHeaders?: string } {
  const extraHeaders = formatLoadUrlExtraHeaders(headers);

  return extraHeaders ? { extraHeaders } : {};
}

export function attachRemoteRequestHeaderListener(
  sessionLike: SessionLike | undefined | null,
  headersForRequest: (requestUrl: string) => Record<string, string>,
): void {
  sessionLike?.webRequest?.onBeforeSendHeaders?.((details, callback) => {
    applyRemoteRequestHeaders(details, callback, headersForRequest);
  });
}

export function createRemoteWsHeaderStore(limit = 100) {
  const headersByUrl = new Map<string, Record<string, string>>();

  const remember = (wsUrl: string, headers: Record<string, string> = {}) => {
    if (!wsUrl || Object.keys(headers).length === 0) {
      return;
    }

    headersByUrl.set(String(wsUrl), headers);

    while (headersByUrl.size > limit) {
      const oldest = headersByUrl.keys().next().value;

      if (!oldest) {
        break;
      }

      headersByUrl.delete(oldest);
    }
  };

  const headersFor = (requestUrl: string): Record<string, string> => {
    const key = String(requestUrl);
    const headers = headersByUrl.get(key);

    if (!headers) {
      return {};
    }

    headersByUrl.delete(key);
    headersByUrl.set(key, headers);

    return headers;
  };

  return { headersFor, remember };
}

export function applyRemoteRequestHeaders(
  details: RemoteRequestDetails,
  callback: RemoteRequestCallback,
  headersForRequest: (requestUrl: string) => Record<string, string>,
): void {
  const headers = headersForRequest(details.url);

  if (Object.keys(headers).length === 0) {
    callback({});
    return;
  }

  callback({ requestHeaders: { ...details.requestHeaders, ...headers } });
}
