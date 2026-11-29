/**
 * local-request policy for the web runtime.
 *
 * Host headers and Request URLs are client-controlled and are therefore not
 * proof that a network peer is local. A no-credential local mode is only
 * possible when the runtime itself is configured to bind exclusively to a
 * loopback interface. Forwarded client-address headers, when present, must
 * also contain loopback addresses only.
 *
 * When the caller can report the peer address the server actually observed
 * (`socket.remoteAddress`), that address is decisive: a header claiming
 * `localhost` cannot turn a non-loopback peer into a local request.
 */

/**
 * Normalizes a value into a bare hostname or IP address.
 *
 * IPv6 literals are returned as-is (mapped IPv4 suffixes stripped) because a
 * URL parser cannot read a bare `::1`; splitting on ':' would silently turn
 * every IPv6 literal into an empty, non-loopback hostname.
 */
function normalizeHostname(value: string | null | undefined): string {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';

  const withoutMappedPrefix = raw.startsWith('::ffff:')
    ? raw.slice('::ffff:'.length)
    : raw;

  if (withoutMappedPrefix.includes(':')) {
    return withoutMappedPrefix
      .replace(/^\[/, '')
      .replace(/\]$/, '')
      .replace(/^::ffff:/, '');
  }

  try {
    return new URL(`http://${withoutMappedPrefix}`)
      .hostname.toLowerCase()
      .replace(/^\[/, '')
      .replace(/\]$/, '')
      .replace(/^::ffff:/, '');
  } catch {
    return withoutMappedPrefix
      .replace(/^\[/, '')
      .replace(/\]$/, '')
      .replace(/^::ffff:/, '');
  }
}

export function isLoopbackHostname(value: string | null | undefined): boolean {
  const hostname = normalizeHostname(value);
  return hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '::1'
    || hostname === '0:0:0:0:0:0:0:1';
}

export function isLoopbackOnlyWebBinding(env: NodeJS.ProcessEnv = process.env): boolean {
  if (String(env.ZAVORTH_TRUST_LOCAL_REQUESTS || '').trim().toLowerCase() === 'false') {
    return false;
  }

  const configuredHost = String(
    env.ZAVORTH_WEB_HOST || (env.PORT ? '0.0.0.0' : '127.0.0.1'),
  ).trim();
  return isLoopbackHostname(configuredHost);
}

function header(request: Request, name: string): string {
  return String(request.headers?.get?.(name) || '').trim();
}

/**
 * Reads the client addresses a request claims through forwarding headers.
 *
 * These values are only usable as negative evidence: a proxy that reports a
 * non-loopback client means the request did not originate locally, while an
 * attacker can always omit them.
 */
function forwardedClientAddresses(request: Request): string[] {
  return [
    ...header(request, 'x-forwarded-for').split(',').map((entry) => entry.trim()).filter(Boolean),
    header(request, 'x-real-ip'),
    header(request, 'cf-connecting-ip'),
  ].filter(Boolean);
}

/**
 * Reports whether a request may use the no-credential local mode.
 *
 * Locality is established by the runtime's bind configuration and, when the
 * caller supplies it, by the peer address the server observed. Neither the
 * request URL nor any host header is treated as evidence, because a remote
 * client controls both and can claim `localhost`.
 */
export function isTrustedLoopbackRequest(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
  peerAddress?: string | null,
): boolean {
  if (!isLoopbackOnlyWebBinding(env)) return false;

  const observedPeer = String(peerAddress ?? '').trim();
  if (observedPeer && !isLoopbackHostname(observedPeer)) {
    return false;
  }

  return forwardedClientAddresses(request).every(isLoopbackHostname);
}