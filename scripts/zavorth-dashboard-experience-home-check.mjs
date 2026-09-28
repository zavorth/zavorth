import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const runner = process.platform === 'win32' ? 'cmd.exe' : 'npx';
const prefix = process.platform === 'win32' ? ['/d', '/s', '/c', 'npx'] : [];

for (const file of [
  'src/contracts/ZavorthControlExperienceHomeContract.ts',
  'src/services/ZavorthControlExperienceHomeService.ts',
  'scripts/zavorth-control-experience-home.ts',
  'tests/services/ZavorthControlExperienceHomeService.test.ts',
  'src/ai-gateway/app/(zavorthControl)/control/controlPageClient.view.tsx',
  'assets/zavorth-control/index.html',
  'assets/zavorth-control/styles/chat.css',
]) {
  if (!existsSync(path.join(root, file))) {
    throw new Error(`missing ${file}`);
  }
}

const output = execFileSync(
  runner,
  [...prefix, 'tsx', 'scripts/zavorth-control-experience-home.ts', '--json'],
  { cwd: root, encoding: 'utf8' },
);
const snapshot = JSON.parse(output);

if (snapshot.surface !== 'zavorthControl-experience-home') {
  throw new Error(`unexpected surface ${snapshot.surface}`);
}
if (snapshot.route !== '/control') {
  throw new Error(`unexpected route ${snapshot.route}`);
}
if (snapshot.safety.zavorthControlCanExecuteTargetAction !== false) {
  throw new Error('zavorthControl home must not execute target actions');
}
if (!Array.isArray(snapshot.simpleNavigation?.areas) || snapshot.simpleNavigation.areas.length !== 5) {
  throw new Error('zavorthControl home must expose the five simple product areas');
}
if (snapshot.gettingStarted?.title !== 'Getting started') {
  throw new Error('zavorthControl home must expose the Getting started panel');
}
if (!snapshot.gettingStarted.steps.some((entry) => entry.id === 'setup-checklist')) {
  throw new Error('zavorthControl home must point first-time users to the setup checklist');
}
if (!snapshot.gettingStarted.steps.some((entry) => entry.command === 'zavorth go')) {
  throw new Error('zavorthControl home must keep go as the daily entrypoint');
}
if (!snapshot.gettingStarted.steps.some((entry) => entry.optional === true)) {
  throw new Error('zavorthControl home must keep an optional step');
}
if (snapshot.permissionPanel?.title !== 'Permissions') {
  throw new Error('zavorthControl home must expose permission polish panel');
}
for (const item of ['permissions', 'auto-approvals', 'extreme-mode', 'revoke', 'receipts']) {
  if (!snapshot.permissionPanel.items.some((entry) => entry.id === item)) {
    throw new Error(`permission panel item missing: ${item}`);
  }
}
for (const area of ['inbox', 'tasks', 'approvals', 'receipts', 'connectors']) {
  if (!snapshot.simpleNavigation.areas.some((entry) => entry.id === area)) {
    throw new Error(`zavorthControl home area missing: ${area}`);
  }
}

// The rendered copy is split between the service snapshot and the static
// assets, so the surface is verified across both sources.
const home = [
  JSON.stringify(snapshot, null, 2),
  readFileSync(path.join(root, 'src/ai-gateway/app/(zavorthControl)/control/controlPageClient.view.tsx'), 'utf8'),
  readFileSync(path.join(root, 'assets/zavorth-control/index.html'), 'utf8'),
  readFileSync(path.join(root, 'assets/zavorth-control/styles/chat.css'), 'utf8'),
].join('\n');
for (const marker of [
  'chat-console-bar',
  'Ask naturally. Zavorth will show risk, ask when needed and leave receipts behind.',
  'Provider',
  'Channel',
  'Zavorth Home',
  'Getting started',
  'Permissions',
  'Receipts',
  'home-profile-grid',
  'home-readiness-strip',
  'Organize my day',
]) {
  if (!home.includes(marker)) {
    throw new Error(`zavorthControl home marker missing: ${marker}`);
  }
}

execFileSync(
  runner,
  [
    ...prefix,
    'jest',
    '--runTestsByPath',
    'tests/services/ZavorthControlExperienceHomeService.test.ts',
    '--runInBand',
  ],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, '--experimental-vm-modules'].filter(Boolean).join(' ') },
  },
);

console.log('[zavorth-control-experience-home-check] ok');
