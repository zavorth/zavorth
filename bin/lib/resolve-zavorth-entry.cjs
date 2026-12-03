#!/usr/bin/env node
'use strict';

/**
 * Canonical entry-mode resolver for the public `zavorth` bin.
 *
 * The product entry has exactly two modes:
 *   - `agent`: maintainer-only internal runtime (`__agent` argv or env hatch)
 *   - `product`: capabilities + Code TUI
 *
 * `legacy` is intentionally not a public mode anymore: a public `legacy`
 * word must never enter the agent runtime. Only `__agent` and the two
 * documented env flags do.
 */

const AGENT_ARGV = '__agent';
const AGENT_ENV_FLAGS = ['ZAVORTH_LEGACY_CLI', 'ZAVORTH_AGENT_RUNTIME'];

function envFlagEnabled(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Resolve how the public entry should dispatch.
 *
 * @param {readonly string[]} argv process arguments without node/bin
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ mode: 'agent'|'product', reason: string|null }}
 */
function resolveEntryMode(argv, env) {
  const args = Array.isArray(argv) ? argv : [];
  const first = String(args[0] || '').trim().toLowerCase();

  if (first === AGENT_ARGV) {
    return { mode: 'agent', reason: 'argv:__agent' };
  }

  const resolvedEnv = env || process.env;
  for (const flag of AGENT_ENV_FLAGS) {
    if (envFlagEnabled(resolvedEnv[flag])) {
      return { mode: 'agent', reason: `env:${flag}` };
    }
  }

  return { mode: 'product', reason: null };
}

module.exports = { resolveEntryMode };
