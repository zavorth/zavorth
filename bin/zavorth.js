#!/usr/bin/env node
'use strict';

/**
 * Sole public product entry: `zavorth` (ZAVORTH_PUBLIC_CLI -> dist/src/zavorth-cli.js).
 *
 *   zavorth                  → Code TUI (if locally resolvable); otherwise actionable guidance
 *   zavorth <capability> …   → product capability layer (native / hybrid / delegated)
 *   zavorth code …           → Code TUI (packages/code; may ensure binary)
 *   zavorth __agent …        → internal agent runtime (maintainer only)
 *
 * Single public bin on PATH. No second coding CLI.
 */

const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const userArgs = process.argv.slice(2);

/**
 * Check for agent runtime hatch (maintainer only)
 * @returns {boolean}
 */
function isAgentHatch() {
  const env = process.env;
  const first = String(userArgs[0] || '').toLowerCase();
  // Maintainer-only internal agent-runtime entry (not advertised).
  if (first === '__agent') return true;
  // Env-based hatch (maintainer only).
  const legacyCli = String(env.ZAVORTH_LEGACY_CLI || '').trim().toLowerCase();
  const agentRuntime = String(env.ZAVORTH_AGENT_RUNTIME || '').trim().toLowerCase();
  if (legacyCli === '1' || legacyCli === 'true' || legacyCli === 'yes') return true;
  if (agentRuntime === '1' || agentRuntime === 'true' || agentRuntime === 'yes') return true;
  return false;
}

const {
  resolveCapability,
  executeCapability,
  printProductHelp,
  printProductVersion,
  tryUnifiedDispatch,
} = require('./lib/zavorth-capabilities.cjs');

/**
 * Offline first-contact: bare invoke, --help/-h/help, --version/-V
 * must never ensure/download Code TUI binaries.
 * @param {string[]} argv
 * @returns {'help'|'version'|null}
 */
function offlineFirstContact(argv) {
  const args = Array.isArray(argv) ? argv : [];
  if (args.length === 0) return null; // Let resolver handle bare invocation
  const first = String(args[0] || '').trim().toLowerCase();
  if (first === '--version' || first === '-v' || first === '-V' || first === 'version') {
    return 'version';
  }
  if (first === '--help' || first === '-h' || first === 'help') return 'help';
  return null;
}

/**
 * Print a single actionable line when Code TUI is not locally resolvable.
 * @param {{ projectRoot: string, env: NodeJS.ProcessEnv }} ctx
 */
function printCodeTuiGuidance(ctx) {
  const { projectRoot, env } = ctx;
  const lines = [
    'Code TUI not found locally.',
    '',
    'To enable it, run one of:',
    '  npm run code:ensure          # downloads prebuilt binary (recommended)',
    '  npm run code:build           # builds from source (requires Bun)',
    '',
    'Or install a full release that includes the Code binary.',
    '',
    'Public entry: zavorth  (Code TUI + product capabilities)',
  ];
  console.log(lines.join('\n'));
}

const firstContact = offlineFirstContact(userArgs);
if (firstContact === 'version') {
  process.exitCode = printProductVersion({ projectRoot, env: process.env });
} else if (firstContact === 'help') {
  // Phase C: help renders through the Unified Command Registry when the
  // canonical catalog is available; legacy offline help stays the fallback.
  void tryUnifiedDispatch('help', userArgs.slice(1), {
    projectRoot,
    env: process.env,
    exit: false,
  })
    .then((code) => {
      if (code === null) {
        printProductHelp({ projectRoot, env: process.env, kind: 'help' });
        return;
      }
      process.exitCode = code;
    })
    .catch(() => {
      printProductHelp({ projectRoot, env: process.env, kind: 'help' });
    });
} else {
  // Agent runtime hatch (maintainer only) - takes priority over capabilities and TUI
  if (isAgentHatch()) {
    const { launchAgentRuntime } = require('./lib/launch-agent-runtime.cjs');
    // Remove __agent prefix if present
    const agentArgs = userArgs[0] === '__agent' ? userArgs.slice(1) : userArgs;
    launchAgentRuntime(agentArgs, { projectRoot, env: process.env });
    return;
  }

  // Check capabilities FIRST (native/hybrid/delegated) before TUI routing
  const cap = resolveCapability(userArgs);
  if (cap.hit) {
    void executeCapability(cap.def, cap.rest, {
      projectRoot,
      env: process.env,
    }).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Capability failed: ${msg}\n`);
      process.exit(1);
    });
  } else {
    // Not a capability → TUI
    const { isCodeTuiResolvable, launchCodeTui } = require('./lib/launch-code-tui.cjs');
    if (isCodeTuiResolvable(projectRoot, process.env)) {
      launchCodeTui(userArgs, { projectRoot, env: process.env });
    } else {
      // Offline-first: single actionable line, not help wall
      printCodeTuiGuidance({ projectRoot, env: process.env });
      process.exitCode = 0;
    }
  }
}