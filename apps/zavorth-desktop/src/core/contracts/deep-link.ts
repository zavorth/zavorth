/**
 * Deep-link parsing for the `zavorth://` scheme.
 *
 * The parser is pure: it turns an argv list or a protocol URL into the small
 * target the renderer routes. It rejects anything the product does not name,
 * so a malformed link can never become a navigation.
 */

export const ZAVORTH_PROTOCOL = 'zavorth';
export const ZAVORTH_DEV_PROTOCOL = 'zavorth-dev';

export const DEEP_LINK_KINDS = [
  'settings',
  'onboarding',
  'workspace',
  'marketplace',
  'usage',
  'artifacts',
  'scheduled',
  'bots',
  'mcp-install',
] as const;

export type DeepLinkKind = (typeof DEEP_LINK_KINDS)[number];

export interface DeepLinkTarget {
  readonly kind: DeepLinkKind;
  readonly name: string | null;
  readonly params: Readonly<Record<string, string>>;
  readonly raw: string;
}

const MAX_LINK_LENGTH = 2048;
/**
 * MCP install links carry a base64url-encoded config (capped at 32 KiB decoded
 * by the renderer-side parser), so this one kind gets a larger transport cap.
 * The smaller cap still applies to every other link shape.
 */
const MAX_MCP_LINK_LENGTH = 64 * 1024;
const SAFE_SEGMENT = /^[a-z0-9][a-z0-9._-]*$/i;

/**
 * Finds the first protocol URL in an argv list.
 *
 * Windows passes a cold-start link as an argument; macOS passes it through
 * `open-url`. Both paths use this function so they agree on what a link is.
 */
export function extractDeepLinkFromArgv(
  argv: readonly string[],
  schemes: readonly string[] = [ZAVORTH_PROTOCOL, ZAVORTH_DEV_PROTOCOL],
): string | null {
  for (const argument of argv) {
    if (typeof argument !== 'string') continue;
    const candidate = argument.trim();
    if (!candidate) continue;
    // MCP install links legitimately exceed the generic cap; the parser applies
    // its own larger bound to that one shape.
    const isMcpInstall = schemes.some((scheme) =>
      candidate.toLowerCase().startsWith(`${scheme.toLowerCase()}://mcp/install`),
    );
    if (candidate.length > (isMcpInstall ? MAX_MCP_LINK_LENGTH : MAX_LINK_LENGTH)) continue;
    const lower = candidate.toLowerCase();
    if (schemes.some((scheme) => lower.startsWith(`${scheme.toLowerCase()}://`))) {
      return candidate;
    }
  }
  return null;
}

/**
 * Parses a `zavorth://` URL into a routable target.
 *
 * Supported shapes:
 * - `zavorth://settings/providers?pview=keys`
 * - `zavorth://onboarding`
 * - `zavorth://desktop?settings=mcp` (legacy desktop shape)
 * - `zavorth://mcp/install?name=…&config=…` (MCP install, larger length cap)
 *
 * Anything else — another scheme, an unknown kind, a nested path, a control
 * character or a traversal segment — is not a link and returns null.
 */
export function parseDeepLink(raw: string): DeepLinkTarget | null {
  if (typeof raw !== 'string') return null;

  const candidate = raw.trim();
  if (!candidate) return null;
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return null;
  if (/(?:^|\/)\.\.(?:\/|$|\?)/.test(candidate)) return null;
  if (/%2e%2e|%252e%252e/i.test(candidate)) return null;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (scheme !== ZAVORTH_PROTOCOL && scheme !== ZAVORTH_DEV_PROTOCOL) return null;

  const host = url.hostname.toLowerCase();
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value;
  });

  if (host === 'mcp') {
    // `zavorth://mcp/install?name=…&config=…` — the config is validated and
    // classified by the renderer-side MCP parser; this layer only routes it.
    if (candidate.length > MAX_MCP_LINK_LENGTH) return null;
    if (url.pathname !== '/install') return null;
    const installName = params.name?.trim() ?? '';
    const installConfig = params.config ?? '';
    if (!installName || !installConfig) return null;
    return { kind: 'mcp-install', name: installName, params, raw: candidate };
  }

  if (candidate.length > MAX_LINK_LENGTH) return null;

  if (host === 'desktop') {
    const settingsName = params.settings?.trim().toLowerCase();
    if (!settingsName || !SAFE_SEGMENT.test(settingsName)) return null;
    return { kind: 'settings', name: settingsName, params, raw: candidate };
  }

  if (!(DEEP_LINK_KINDS as readonly string[]).includes(host)) return null;

  const rawSegments = url.pathname.split('/').filter(Boolean);
  if (rawSegments.length > 1) return null;

  let name: string | null = null;
  if (rawSegments.length === 1) {
    try {
      name = decodeURIComponent(rawSegments[0]);
    } catch {
      return null;
    }
    if (!SAFE_SEGMENT.test(name)) return null;
  }

  return {
    kind: host as DeepLinkKind,
    name,
    params,
    raw: candidate,
  };
}
