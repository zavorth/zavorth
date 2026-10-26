/**
 * A2aEnvironmentConfig — the A2A channel's configuration seam.
 *
 * The A2A plugin reads its own environment variables (validated with Zod at
 * the boundary) instead of growing the shared config singleton: a channel
 * plugin owns its configuration surface, and the shared factory stays free
 * of per-channel knowledge — the same law the channel packages follow in
 * code, applied to configuration.
 *
 * Variables:
 *   A2A_ADVERTISED_URL       — the public URL this agent is reachable at
 *                              (required to be a peer on the network)
 *   A2A_INBOUND_TOKEN        — the bearer token foreign agents must present
 *   A2A_PEERS                — JSON array: [{ name, url, tokenEnv }]
 *   A2A_EXPOSE_SKILLS        — 'true' publishes the channel skill list in
 *                              the agent card (default: true)
 */

import { z } from 'zod';

const a2aPeerSchema = z.object({
  name: z.string().min(1),
  url: z.string().url(),
  /** Name of the env var holding the outbound token (never the token). */
  tokenEnv: z.string().min(1),
});

export type A2aPeerConfig = z.infer<typeof a2aPeerSchema>;

const a2aPeersJsonSchema = z.array(a2aPeerSchema);

export interface A2aEnvironmentConfig {
  advertisedUrl: string;
  inboundToken: string;
  peers: A2aPeerConfig[];
  exposeSkills: boolean;
}

export function readA2aEnvironment(env: NodeJS.ProcessEnv = process.env): A2aEnvironmentConfig | null {
  const advertisedUrl = String(env.A2A_ADVERTISED_URL ?? '').trim();
  const inboundToken = String(env.A2A_INBOUND_TOKEN ?? '').trim();
  if (!advertisedUrl || !inboundToken) {
    return null;
  }

  let peers: A2aPeerConfig[] = [];
  const rawPeers = String(env.A2A_PEERS ?? '').trim();
  if (rawPeers) {
    try {
      const parsed: unknown = JSON.parse(rawPeers);
      peers = a2aPeersJsonSchema.parse(parsed);
    } catch {
      peers = [];
    }
  }

  return {
    advertisedUrl,
    inboundToken,
    peers,
    exposeSkills: String(env.A2A_EXPOSE_SKILLS ?? 'true').trim().toLowerCase() !== 'false',
  };
}

/**
 * Resolves the outbound token for a configured peer. Returns null when the
 * referenced env var is unset — an unauthenticated peer is an unconfigured
 * peer, and the caller refuses the send.
 */
export function resolveA2aPeerToken(peer: A2aPeerConfig, env: NodeJS.ProcessEnv = process.env): string | null {
  const token = String(env[peer.tokenEnv] ?? '').trim();
  return token || null;
}

/** Constant-time inbound token comparison — no auth oracles. */
export function a2aTokenMatches(presented: string, expected: string): boolean {
  if (presented.length !== expected.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= presented.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

export function extractBearerToken(header: string | undefined | null): string | null {
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return match ? match[1].trim() : null;
}
