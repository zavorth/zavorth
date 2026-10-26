import fs from 'node:fs';
import path from 'node:path';
import type { IsolationMode } from './isolationTypes.js';

export type UserIsolationPreference = {
  mode: IsolationMode | null;
  source: 'cli-config' | 'none';
  file: string | null;
};

export type UserExecutionSandboxMode = 'local-copy' | 'container' | 'microvm' | 'auto';

export type UserExecutionSandboxPreference = {
  mode: UserExecutionSandboxMode | null;
  source: 'cli-config' | 'none';
  file: string | null;
};

const VALID_MODES: ReadonlySet<string> = new Set(['copy', 'worktree', 'auto']);

const VALID_EXECUTION_MODES: ReadonlySet<string> = new Set(['auto', 'local-copy', 'local', 'host', 'container', 'docker', 'microvm', 'firecracker']);

const EXECUTION_MODE_ALIASES: Record<string, UserExecutionSandboxMode> = {
  'auto': 'auto',
  'local-copy': 'local-copy',
  'local': 'local-copy',
  'copy': 'local-copy',
  'host': 'local-copy',
  'container': 'container',
  'docker': 'container',
  'microvm': 'microvm',
  'firecracker': 'microvm',
};

function normalizeMode(value: unknown): IsolationMode | null {
  const text = String(value ?? '').trim().toLowerCase();
  return VALID_MODES.has(text) ? text as IsolationMode : null;
}

function normalizeExecutionMode(value: unknown): UserExecutionSandboxMode | null {
  const text = String(value ?? '').trim().toLowerCase();
  return VALID_EXECUTION_MODES.has(text) ? EXECUTION_MODE_ALIASES[text] || null : null;
}

function readJsonSafe(file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function trustField(config: Record<string, unknown> | null, key: string): unknown {
  const trust = config?.trust;
  if (!trust || typeof trust !== 'object' || Array.isArray(trust)) {
    return null;
  }
  return (trust as Record<string, unknown>)[key];
}

function cliConfigFile(projectRoot: string): string {
  return path.join(projectRoot, '.zavorth', 'cli-config.json');
}

/**
 * Resolves the operator-facing isolation preference persisted by
 * `zavorth config set trust.sandboxDefault <copy|worktree|auto>` (or the
 * conversational config.isolation.set action). Missing or invalid values
 * return null so runtime defaults and env remain in charge.
 */
export function resolveUserIsolationPreference(projectRoot: string): UserIsolationPreference {
  const file = cliConfigFile(projectRoot);
  const config = readJsonSafe(file);
  const mode = normalizeMode(trustField(config, 'sandboxDefault'));
  if (!mode) {
    return { mode: null, source: 'none', file: fs.existsSync(file) ? file : null };
  }
  return { mode, source: 'cli-config', file };
}

/**
 * Resolves the operator-facing execution sandbox preference persisted by
 * `zavorth config set trust.executionSandbox <auto|host|container|microvm>`
 * (or the conversational config.isolation.set action). Maps human spellings
 * (host/docker/firecracker) onto canonical modes; invalid values return null.
 */
export function resolveUserExecutionSandboxPreference(projectRoot: string): UserExecutionSandboxPreference {
  const file = cliConfigFile(projectRoot);
  const config = readJsonSafe(file);
  const mode = normalizeExecutionMode(trustField(config, 'executionSandbox'));
  if (!mode) {
    return { mode: null, source: 'none', file: fs.existsSync(file) ? file : null };
  }
  return { mode, source: 'cli-config', file };
}

