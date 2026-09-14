import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();

for (const file of [
  'assets/zavorth-control/index.html',
  'assets/zavorth-control/scripts/app.js',
  'assets/zavorth-control/styles/chat.css',
]) {
  if (!existsSync(path.join(root, file))) {
    throw new Error(`missing ${file}`);
  }
}

const app = readFileSync(path.join(root, 'assets/zavorth-control/scripts/app.js'), 'utf8');
const css = readFileSync(path.join(root, 'assets/zavorth-control/styles/chat.css'), 'utf8');

// The Business profile and governed audit flow are rendered dynamically by the
// Vite shell (no longer static markup in index.html). Assert the live wiring in
// the canonical shell sources instead.
const shellSource = [
  'apps/zavorth-control-vite-shell/src/experience-profile-ui.ts',
  'apps/zavorth-control-vite-shell/src/app.ts',
  'apps/zavorth-control-vite-shell/src/guided-flow-cards.ts',
  'apps/zavorth-control-vite-shell/src/local-preview-responses.ts',
].map((file) => readFileSync(path.join(root, file), 'utf8')).join('\n');

for (const marker of [
  "id: 'business'",
  'data-profile=',
  'business-audit',
  'Use Business mode',
  'Run a readiness audit',
  'governed audit preview',
]) {
  if (!shellSource.includes(marker)) {
    throw new Error(`business flow shell wiring marker missing: ${marker}`);
  }
}

for (const marker of [
  'shouldHandleBusinessAuditFlow',
  'renderBusinessAuditFlow',
  'buildBusinessAuditCards',
  'Business audit receipt',
  'Primary approval channel: ZavorthControl inbox.',
  'TTL',
  'Blocked actions',
  'Approver',
  'policy summary, scope, TTL, blocked actions, decision trace',
  'Business approval channel confirmed',
]) {
  if (!app.includes(marker)) {
    throw new Error(`business flow app marker missing: ${marker}`);
  }
}

for (const marker of [
  '.business-flow-grid',
  '.business-flow-card',
  '.business-flow-actions',
  '.business-flow-facts',
  '.business-flow-receipt',
]) {
  if (!css.includes(marker)) {
    throw new Error(`business flow style marker missing: ${marker}`);
  }
}

console.log('[zavorth-business-flow-check] ok');
