/**
 * External agent session binding.
 *
 * A binding persists the session identity of the last successful invocation
 * per profile so later invocations can resume the same conversation when the
 * transport supports it.
 *
 * Resume support by transport:
 * - `flag`: the profile declares a flag template (e.g. `--session {sessionId}`)
 *   injected into the CLI args on resume. The agent decides whether the id is
 *   valid; an unknown id surfaces as the agent's own error.
 * - `none`: the transport or profile does not support resume; every invocation
 *   starts a fresh conversation and the binding is informational only.
 */

import type { TransportKind } from './TransportKind.js';

export type SessionResumeMode = 'flag' | 'none';

export type ExternalAgentSessionBinding = {
  profileId: string;
  transportKind: TransportKind;
  sessionId: string;
  createdAt: string;
  lastUsedAt: string;
  useCount: number;
};

export type SessionResumeProfileConfig = {
  mode: SessionResumeMode;
  /** Template with a `{sessionId}` placeholder, e.g. `--session {sessionId}`. */
  flagTemplate?: string | null;
};

const SESSION_ID_PATTERN = /^[A-Za-z0-9._:@/-]{1,200}$/;
const FLAG_TEMPLATE_PATTERN = /^[A-Za-z0-9._:/=@{} -]{1,200}$/;

export function isValidSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

export function isValidFlagTemplate(value: unknown): value is string {
  return typeof value === 'string' && value.includes('{sessionId}') && FLAG_TEMPLATE_PATTERN.test(value);
}

/**
 * Expands a flag template into argv entries. Returns null when the template
 * or the session id is unsafe — callers must treat null as "no resume".
 */
export function buildResumeArgs(flagTemplate: string, sessionId: string): string[] | null {
  if (!isValidFlagTemplate(flagTemplate) || !isValidSessionId(sessionId)) {
    return null;
  }
  return flagTemplate.trim().split(/\s+/u).map((part) => part.replace('{sessionId}', sessionId));
}
