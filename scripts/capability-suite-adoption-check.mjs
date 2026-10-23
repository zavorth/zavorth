#!/usr/bin/env node
import { spawnSync } from 'child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const nodeRunner = process.env.npm_node_execpath || process.execPath;
const npmCliPath = process.env.npm_execpath || null;
const selectedGate = String(process.argv.find((arg) => arg.startsWith('--gate=') || arg.startsWith('--stage=')) || '')
  .replace('--gate=', '').replace('--stage=', '')
  .trim();

const gateChecks = {
  'website-public': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'website public contract tests',
      'npx',
      [
        'jest',
        'tests/services/WebsitePublicContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['website public gate', 'npm', ['run', 'qa:website-public', '--silent', '--', '--json'], 420_000],
  ],
  'public-demo': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'public demo contract tests',
      'npx',
      [
        'jest',
        'tests/services/PublicDemoContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['public demo gate', 'npm', ['run', 'qa:public-demo', '--silent', '--', '--json'], 420_000],
  ],
  'first-run-onboarding': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'first-run onboarding contract tests',
      'npx',
      [
        'jest',
        'tests/services/FirstRunOnboardingContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['first-run onboarding gate', 'npm', ['run', 'qa:first-run', '--silent', '--', '--json'], 420_000],
  ],
  'external-docs': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'external docs contract tests',
      'npx',
      [
        'jest',
        'tests/services/ExternalDocsContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['external docs gate', 'npm', ['run', 'qa:external-docs', '--silent', '--', '--json'], 420_000],
  ],
  'distribution-policy': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'distribution policy contract tests',
      'npx',
      [
        'jest',
        'tests/domain/governance/infrastructure/policy/DistributionPolicyContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['distribution policy gate', 'npm', ['run', 'qa:distribution-policy', '--silent', '--', '--json'], 420_000],
  ],
  'public-release-bundle': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'release bundle contract tests',
      'npx',
      [
        'jest',
        'tests/domain/governance/infrastructure/release/PublicReleaseBundleContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['release bundle gate', 'npm', ['run', 'qa:release-bundle', '--silent', '--', '--json'], 420_000],
  ],
  'feedback-telemetry': [
    ['runtime check', 'npm', ['run', 'runtime:check', '--silent'], 360_000],
    [
      'feedback telemetry contract tests',
      'npx',
      [
        'jest',
        'tests/services/FeedbackTelemetryContractService.test.ts',
        '--runInBand',
      ],
      240_000,
    ],
    ['feedback loop gate', 'npm', ['run', 'qa:feedback-loop', '--silent', '--', '--json'], 420_000],
  ],
};

const gates = selectedGate ? [selectedGate] : Object.keys(gateChecks);

for (const gate of gates) {
  const checks = gateChecks[gate];
  if (!checks) {
    console.error(`[gate-check] invalid gate or not implemented in this cycle yet: ${gate}`);
    process.exit(1);
  }

  console.log(`\n[gate-check] gate ${gate}`);
  for (const [label, command, args, timeoutMs = 180_000] of checks) {
    console.log(`[gate-check] ${label}`);
    const commandLine = buildSpawnCommand(command, args);
    const result = spawnSync(commandLine.executable, commandLine.args, {
      stdio: 'inherit',
      timeout: timeoutMs,
      // .cmd shims are not executable images; they need a command interpreter.
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        ZAVORTH_PROFILE: process.env.ZAVORTH_PROFILE || 'core',
        ZAVORTH_CAPABILITY_POLICY: process.env.ZAVORTH_CAPABILITY_POLICY || 'ask-on-demand',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    });

    if (result.error) {
      console.error(`[gate-check] failure ao run ${label}: ${result.error.message}`);
      process.exit(1);
    }
    if (typeof result.status === 'number' && result.status !== 0) {
      console.error(`[gate-check] ${label} saiu with code ${result.status}`);
      process.exit(result.status);
    }
    if (result.signal) {
      console.error(`[gate-check] ${label} encerrado por sinal ${result.signal}`);
      process.exit(1);
    }
  }
}

console.log('\n[gate-check] requested gate(s) completed successfully.');

function buildSpawnCommand(command, args) {
  if (process.platform === 'win32') {
    // `npm` and `npx` are .cmd shims, which spawnSync cannot execute directly
    // without a shell. When the check runs outside an npm script there is no
    // npm_execpath in the environment, so fall back to the CLI shipped with the
    // current Node installation before giving up on the command name.
    const cli = npmCliPath || resolveNpmCliPath();
    if (cli) {
      if (command === 'npx' || command === 'npx.cmd') {
        return {
          executable: nodeRunner,
          args: [cli, 'exec', '--', ...args],
        };
      }
      if (command === 'npm' || command === 'npm.cmd') {
        return {
          executable: nodeRunner,
          args: [cli, ...args],
        };
      }
    }
    if (command === 'npm' || command === 'npm.cmd' || command === 'npx' || command === 'npx.cmd') {
      return { executable: `${command}.cmd`, args };
    }
  }
  return { executable: command, args };
}

function resolveNpmCliPath() {
  const candidate = path.join(
    path.dirname(path.dirname(process.execPath)),
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );
  return existsSync(candidate) ? candidate : null;
}
