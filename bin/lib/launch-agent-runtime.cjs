'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Launch the internal agent runtime (`dist/src/zavorth-cli.js`).
 *
 * Used by:
 *  - product delegated capabilities (`zavorth chat`, `zavorth memory`, …)
 *  - maintainer hatch (`zavorth __agent …` / ZAVORTH_AGENT_RUNTIME=1)
 *
 * This is part of the product CLI surface under the single public bin `zavorth`.
 * It is not a second PATH product.
 *
 * @param {string[]} userArgs
 * @param {{
 *   projectRoot?: string,
 *   env?: NodeJS.ProcessEnv,
 *   cwd?: string,
 *   exit?: boolean,
 * }} [options]
 * @returns {import('node:child_process').SpawnSyncReturns<Buffer>|void}
 */
function launchAgentRuntime(userArgs, options) {
  const opts = options || {};
  const projectRoot = opts.projectRoot || path.resolve(__dirname, '..', '..');
  const mainJsPath = path.join(projectRoot, 'dist', 'cli', 'main.js');
  const legacyCliPath = path.join(projectRoot, 'dist', 'src', 'zavorth-cli.js');
  // Prefer the public product CLI (dist/src/zavorth-cli.js) — it is the
  // ZAVORTH_PUBLIC_CLI entry with the full builtin command surface
  // (ready, status, providers, doctor, capabilities, ...). The modern
  // dist/cli/main.js bootstrap is the legacy full-runtime entry and
  // does not route those builtin commands.
  const cliPath = fs.existsSync(legacyCliPath) ? legacyCliPath : mainJsPath;
  const cwd = opts.cwd || process.cwd();
  const baseEnv = opts.env || process.env;
  const shouldExit = opts.exit !== false;
  const args = Array.isArray(userArgs) ? userArgs : [];

  if (!fs.existsSync(cliPath)) {
    console.error(
      [
        'Zavorth agent runtime build not found.',
        '',
        'Cause: dist/src/zavorth-cli.js was not found.',
        'Some product commands (chat, memory, workflows, …) need this build.',
        '',
        'From a cloned repo:',
        '  npm install',
        '  npm run build',
        '',
        'Public entry remains: zavorth  (Code TUI + all product commands).',
      ].join('\n'),
    );
    if (shouldExit) process.exit(1);
    return;
  }

  const result = spawnSync(process.execPath, ['-r', path.join(projectRoot, 'scripts', 'register-zavorth-paths.cjs'), cliPath, ...args], {
    cwd,
    env: {
      ...baseEnv,
      ZAVORTH_PUBLIC_CLI: '1',
      ZAVORTH_AGENT_RUNTIME: '1',
      // Delegated commands are user-facing: infrastructure logs (SQLite,
      // provider config, adapter registry) stay in the debug file, not
      // on the terminal. --verbose (or ZAVORTH_DEBUG=1) re-enables them.
      ZAVORTH_QUIET: (baseEnv.ZAVORTH_DEBUG === '1' || args.includes('--verbose')) ? '0' : '1',
      // Compat for older agent code that still reads the previous name
      ZAVORTH_LEGACY_CLI: '1',
    },
    stdio: 'inherit',
    windowsHide: false,
  });

  if (result.error) {
    console.error(
      [
        'Zavorth could not start the agent runtime.',
        `Cause: ${result.error.message}`,
        'Next: run zavorth doctor',
      ].join('\n'),
    );
    if (shouldExit) process.exit(1);
    return result;
  }

  if (shouldExit) {
    process.exit(typeof result.status === 'number' ? result.status : 1);
  }
  return result;
}

/** @deprecated use launchAgentRuntime — kept for require() compatibility */
function launchLegacyCli(userArgs, options) {
  return launchAgentRuntime(userArgs, options);
}

module.exports = {
  launchAgentRuntime,
  launchLegacyCli,
};
