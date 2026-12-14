#!/usr/bin/env node
/**
 * Parity matrix generator (ADR-058, Fase 0).
 *
 * Enumerates predecessor surfaces (legacy desktop + Cockpit) from the tracked
 * tree, resolves each row's successor in the new desktop / root canonical
 * tree using the mapping classified in docs/migration/cockpit-inventory.md,
 * verifies successor paths exist, and looks for an evidence test by filename.
 * Output is deterministic (sorted rows, no timestamps) so guard tests can
 * detect drift by regenerating and comparing.
 *
 * Usage: node scripts/generate-parity-matrix.mjs [--root DIR] [--out FILE]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
function argValue(flag) {
  const idx = argv.indexOf(flag);
  return idx >= 0 && argv[idx + 1] ? argv[idx + 1] : null;
}
const repoRoot = path.resolve(
  argValue('--root') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
);
const outFile = argValue('--out') || path.join(repoRoot, 'docs/migration/parity-matrix.json');

const SKIP_DIRS = new Set(['node_modules', 'dist', '.next', '.git']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(abs) {
  return path.relative(repoRoot, abs).split(path.sep).join('/');
}

function topEntries(absDir) {
  if (!fs.existsSync(absDir)) return [];
  return fs
    .readdirSync(absDir, { withFileTypes: true })
    .map((e) => ({ name: e.name, isDir: e.isDirectory() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function exists(relPath) {
  return fs.existsSync(path.join(repoRoot, relPath));
}

// Test evidence: filename token search over new-desktop tests + root tests.
const testFiles = [
  ...walk(path.join(repoRoot, 'apps/zavorth-desktop/tests')),
  ...walk(path.join(repoRoot, 'tests')),
]
  .map((f) => rel(f))
  .filter((f) => /\.(test|spec)\.(ts|tsx)$/.test(f))
  .sort();

function findEvidence(tokens) {
  const needles = tokens.map((t) =>
    t.toLowerCase().replace(/\.(tsx|ts|jsx|js)$/, '').replace(/[^a-z0-9]/g, ''),
  );
  for (const file of testFiles) {
    const base = path.basename(file).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (needles.some((n) => n && base.includes(n))) return file;
  }
  return null;
}

/**
 * Legacy surface -> successor mapping, classified in
 * docs/migration/cockpit-inventory.md (Superfícies do Legacy desktop, lines
 * 164-173) and complete-desktop-migration.md. Values: successor path in the
 * new tree (verified at generation time) or null when no successor exists.
 * `partial: true` marks inventory-classified partial mappings.
 */
const LEGACY_SURFACE_SUCCESSORS = {
  codex: 'apps/zavorth-desktop/src/app/codex',
  companion: 'apps/zavorth-desktop/src/app/companion',
  island: 'apps/zavorth-desktop/src/app/island',
  'pet-overlay': 'apps/zavorth-desktop/src/app/pet-overlay',
  'quick-entry': 'apps/zavorth-desktop/src/app/quick-entry',
  starmap: 'apps/zavorth-desktop/src/app/starmap',
  'wake-indicator': 'apps/zavorth-desktop/src/app/wake-indicator',
  agents: 'apps/zavorth-desktop/src/presentation/zones/bots',
  bots: 'apps/zavorth-desktop/src/presentation/zones/bots',
  capabilities: 'apps/zavorth-desktop/src/presentation/zones/capabilities',
  skills: 'apps/zavorth-desktop/src/presentation/zones/capabilities',
  artifacts: 'apps/zavorth-desktop/src/presentation/zones/artifacts',
  profiles: 'apps/zavorth-desktop/src/presentation/zones/profile',
  settings: 'apps/zavorth-desktop/src/presentation/zones/settings',
  cron: 'apps/zavorth-desktop/src/presentation/zones/schedule',
  'session-import': 'apps/zavorth-desktop/src/presentation/zones/session-import',
  studio: 'apps/zavorth-desktop/src/app/codex',
  chat: 'apps/zavorth-desktop/src/presentation/zones/conversations',
  messaging: 'apps/zavorth-desktop/src/presentation/zones/conversations',
  gateway: 'apps/zavorth-desktop/src/core/gateway',
  session: 'apps/zavorth-desktop/src/core/session',
  shell: 'apps/zavorth-desktop/src/presentation/shell',
  'right-sidebar': 'apps/zavorth-desktop/src/presentation/zones/sidebar',
  workbench: 'apps/zavorth-desktop/src/presentation/zones/workspace',
  ide: 'apps/zavorth-desktop/src/presentation/zones/ide',
  'bot-screen': 'apps/zavorth-desktop/src/presentation/zones/workspace',
  hud: 'apps/zavorth-desktop/src/presentation/shell',
  'pet-generate': 'apps/zavorth-desktop/src/presentation/zones/onboarding',
  learning: 'src/domain/memory',
  webhooks: 'apps/zavorth-desktop/src/presentation/zones/schedule',
  overlays: 'apps/zavorth-desktop/src/presentation/shell',
  'command-palette': 'apps/zavorth-desktop/src/presentation/shell/CommandPaletteModal.tsx',
  'command-center': 'apps/zavorth-desktop/src/presentation/zones/command-center/CommandCenterView.tsx',
  'context-menu': 'apps/zavorth-desktop/src/presentation/shell/AppContextMenu.tsx',
  contrib: 'apps/zavorth-desktop/src/presentation/zones/marketplace/McpInstallDeepLinkDialog.tsx',
  hooks: 'apps/zavorth-desktop/src/core',
  'floating-hud.ts': 'apps/zavorth-desktop/src/presentation/shell',
  'master-detail.tsx': 'apps/zavorth-desktop/src/presentation/shell',
  'model-picker-overlay.tsx': 'apps/zavorth-desktop/src/presentation/zones/capabilities',
  'model-visibility-overlay.tsx': 'apps/zavorth-desktop/src/presentation/zones/capabilities',
  'open-session.ts': 'apps/zavorth-desktop/src/core/session',
  'page-search-shell.tsx': 'apps/zavorth-desktop/src/presentation/shell',
  'session-picker-overlay.tsx': 'apps/zavorth-desktop/src/presentation/zones/conversations',
  'session-switcher.tsx': 'apps/zavorth-desktop/src/presentation/zones/conversations',
  'updates-overlay.tsx': 'apps/zavorth-desktop/src/presentation/zones/settings',
  'layout-constants.ts': 'not-applicable',
  'index.tsx': 'not-applicable',
  'routes.ts': 'not-applicable',
  'types.ts': 'not-applicable',
};

// Cockpit backend clusters (cockpit-inventory.md lines 149-162): member dirs
// under apps/zavorth-cockpit/src and canonical successors in root src/.
const COCKPIT_CLUSTERS = [
  { id: 'agents-execution', members: ['agents', 'acp', 'system-agent', 'worker', 'process', 'cli', 'commands', 'flows', 'decisions'], successor: 'src/domain/execution', tokens: ['execution', 'agent'] },
  { id: 'gateway-protocol', members: ['gateway', 'infra', 'state', 'config', 'secrets', 'security'], successor: 'src/domain/gateway', tokens: ['gateway'] },
  { id: 'sessions-conversation', members: ['sessions', 'transcripts', 'chat', 'talk', 'auto-reply', 'boards', 'session-cards'], successor: 'src/domain/sessions', tokens: ['session'] },
  { id: 'channels-surfaces', members: ['channels', 'meeting-bot', 'tts', 'voicewake', 'realtime-transcription'], successor: 'src/domain/channels', tokens: ['channel'] },
  { id: 'models-providers', members: ['llm', 'model-catalog', 'model-picker', 'provider-runtime', 'routing'], successor: 'src/domain/providers', tokens: ['provider'] },
  { id: 'mcp-tools-plugins', members: ['mcp', 'tools', 'plugins', 'plugin-sdk', 'plugin-state', 'skills', 'hooks'], successor: 'src/domain/ecosystem', tokens: ['mcp', 'plugin'] },
  { id: 'memory', members: ['memory', 'memory-host-sdk', 'snapshot'], successor: 'src/domain/memory', tokens: ['memory'] },
  { id: 'scheduling', members: ['cron', 'daemon', 'poll'], successor: 'src/domain/execution', tokens: ['schedule', 'cron'] },
  { id: 'ui-tui', members: ['tui', 'canvas', 'wizard', 'status', 'pairing'], successor: 'apps/zavorth-desktop/src/presentation/zones/studio', tokens: ['studio', 'canvas'] },
  { id: 'media', members: ['media', 'media-generation', 'media-understanding', 'image-generation', 'music-generation', 'video-generation'], successor: 'src/domain/ecosystem', tokens: ['media'] },
  { id: 'web-nodehost', members: ['web', 'web-fetch', 'web-search', 'node-host', 'proxy-capture'], successor: 'src/domain/nodes', tokens: ['web', 'node'] },
  { id: 'infra-gov', members: ['audit', 'logging', 'bootstrap', 'context-engine', 'compat', 'docker-healthcheck', 'entry', 'global-state', 'interactive', 'link-understanding', 'projects', 'runtime-artifacts', 'scripts', 'shared', 'storage', 'templates', 'trajectory', 'utils'], successor: 'src/domain/observability', tokens: ['observability', 'audit'] },
];

/**
 * Deep-audit §5.1 expansion. These groups were previously invisible to the
 * matrix: the legacy electron tree outside the three named clusters, the flat
 * lib/store/components modules, and the cockpit SPA internals. Member lists are
 * derived from the tracked predecessor tree at generation time; `partial` is
 * the honest state until a group has its own evidence test.
 */
const LEGACY_ELECTRON_GROUPS = [
  { id: 'bootstrap', prefixes: ['bootstrap-'], successor: 'apps/zavorth-desktop/electron/updater', tokens: ['bootstrap'] },
  { id: 'connection', prefixes: ['connection-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/ConnectionProfile.ts', tokens: ['connection'] },
  { id: 'desktop', prefixes: ['desktop-'], successor: 'apps/zavorth-desktop/electron/updater', tokens: ['desktop'] },
  { id: 'gateway', prefixes: ['gateway-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway', tokens: ['gateway'] },
  { id: 'hud', prefixes: ['hud-'], successor: 'apps/zavorth-desktop/electron/bridge/HudGameOverlay.ts', tokens: ['hud'] },
  { id: 'oauth', prefixes: ['oauth-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/NativeOAuth.ts', tokens: ['oauth'] },
  { id: 'pool', prefixes: ['pool-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/ProfileBackendManager.ts', tokens: ['pool'] },
  { id: 'profile', prefixes: ['profile-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/DesktopProfileRegistry.ts', tokens: ['profile'] },
  { id: 'remote', prefixes: ['remote-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/RemoteLifecycle.ts', tokens: ['remote'] },
  { id: 'ssh', prefixes: ['ssh-'], successor: 'apps/zavorth-desktop/electron/bridge/gateway/SshConnection.ts', tokens: ['ssh'] },
  { id: 'terminal', prefixes: ['terminal-'], successor: 'apps/zavorth-desktop/electron/bridge/TerminalPtyBridge.ts', tokens: ['terminal'] },
  { id: 'update', prefixes: ['update-'], successor: 'apps/zavorth-desktop/electron/updater', tokens: ['update'] },
  { id: 'voice', prefixes: ['voice-'], successor: 'apps/zavorth-desktop/electron/bridge/VoiceDictationBridge.ts', tokens: ['voice'] },
  { id: 'window', prefixes: ['window'], successor: 'apps/zavorth-desktop/electron/surfaces/SurfaceWindowManager.ts', tokens: ['window'] },
  { id: 'wake', prefixes: ['wake-'], successor: 'apps/zavorth-desktop/electron/surfaces/wake-indicator-window.ts', tokens: ['wake'] },
  { id: 'pet', prefixes: ['pet-'], successor: 'apps/zavorth-desktop/electron/surfaces/pet-overlay-ipc.ts', tokens: ['pet'] },
  { id: 'island', prefixes: ['island-'], successor: 'apps/zavorth-desktop/electron/surfaces/island-window-controller.ts', tokens: ['island'] },
  { id: 'quick-entry', prefixes: ['quick-'], successor: 'apps/zavorth-desktop/electron/surfaces/quick-entry.ts', tokens: ['quick'] },
  { id: 'git', prefixes: ['git-'], successor: 'apps/zavorth-desktop/electron/bridge/WorkspaceGitDiff.ts', tokens: ['git'] },
  { id: 'provider', prefixes: ['provider-'], successor: 'apps/zavorth-desktop/electron/bridge/ProviderRadarBridge.ts', tokens: ['provider'] },
  { id: 'session', prefixes: ['session-'], successor: 'apps/zavorth-desktop/src/core/session', tokens: ['session'] },
  { id: 'plugin', prefixes: ['plugin-'], successor: 'apps/zavorth-desktop/src/presentation/zones/plugins', tokens: ['plugin'] },
  { id: 'browser', prefixes: ['browser-'], successor: 'apps/zavorth-desktop/electron/bridge/BrowserNativeBridge.ts', tokens: ['browser'] },
  { id: 'shell', prefixes: ['shell-'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['shell'] },
  { id: 'chat', prefixes: ['chat-'], successor: 'apps/zavorth-desktop/src/presentation/zones/conversations', tokens: ['chat'] },
  { id: 'workspace', prefixes: ['workspace-'], successor: 'apps/zavorth-desktop/src/presentation/zones/workspace', tokens: ['workspace'] },
  { id: 'app', prefixes: ['app-'], successor: 'apps/zavorth-desktop/electron', tokens: ['app'] },
];

const LEGACY_LIB_GROUPS = [
  { id: 'preview-annotate', prefixes: ['preview-annotate'], successor: 'apps/zavorth-desktop/src/core/workspace/previewOverlayStore.ts', tokens: ['annotate'], note: 'annotation stack in previewOverlayStore (deep audit §2)' },
  { id: 'preview-act', prefixes: ['preview-act'], successor: 'apps/zavorth-desktop/src/core/workspace/previewOverlayStore.ts', tokens: ['preview-act'], note: 'preview actions in previewOverlayStore (deep audit §2)' },
  { id: 'chat-messages', prefixes: ['chat-messages'], successor: 'apps/zavorth-desktop/src/core/conversation', tokens: ['chat-messages'], forcePartial: true, note: 'conversation rendering consolidated; no direct group test' },
  { id: 'keybinds', prefixes: ['keybinds'], successor: 'apps/zavorth-desktop/src/core/keybinds', tokens: ['keybind'], note: 'keybind registry in core/keybinds' },
  { id: 'find-in-page', prefixes: ['find-in-page'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['find-bar', 'scoped-find'], note: 'FindBar in shell; exercised live' },
  { id: 'session-branch-tree', prefixes: ['session-branch-tree'], successor: 'apps/zavorth-desktop/src/core/session', tokens: ['branch-session', 'branchsession'], note: 'branchSession in SessionBus' },
  { id: 'session-search', prefixes: ['session-search'], successor: 'apps/zavorth-desktop/src/presentation/zones/sidebar', tokens: ['session-search'], forcePartial: true, note: 'absorbed by sidebar/palette search; not ported 1:1 (deep audit §2)' },
  { id: 'ghost-streamer', prefixes: ['ghost'], successor: 'apps/zavorth-desktop/src/core/workbench', tokens: ['ghost'], forcePartial: true, note: 'GhostStreamer successor exists; no direct evidence test' },
  { id: 'tour', prefixes: ['tour'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['tour'], forcePartial: true, note: 'onboarding zone absorbs the tour; no direct group test' },
  { id: 'tips', prefixes: ['tips'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['tips'], forcePartial: true, note: 'onboarding zone absorbs tips; no direct group test' },
];

const LEGACY_STORE_GROUPS = [
  { id: 'suggestion-providers', prefixes: ['suggestion-providers'], successor: 'apps/zavorth-desktop/src/core/composer', tokens: ['suggestion'], note: 'composer suggestion engine' },
  { id: 'composer', prefixes: ['composer'], successor: 'apps/zavorth-desktop/src/core/composer', tokens: ['composer'], note: 'composer state consolidated in core/composer' },
  { id: 'session', prefixes: ['session'], successor: 'apps/zavorth-desktop/src/core/session', tokens: ['session'], forcePartial: true, note: 'session stores consolidated; no direct group test' },
  { id: 'approval', prefixes: ['approval', 'confirm'], successor: 'apps/zavorth-desktop/src/core/approval', tokens: ['approval'], forcePartial: true, note: 'approval/confirm stores consolidated; no direct group test' },
  { id: 'free-tier', prefixes: ['free-tier', 'billing'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['free-tier'], forcePartial: true, note: 'setup/sign-in absorbed by onboarding/ValueHub; billing-specific flow not mapped (deep audit §2) — retire with Cockpit unless a consumer emerges' },
  { id: 'background', prefixes: ['background', 'active-work', 'agent-notices', 'ambient'], successor: 'apps/zavorth-desktop/src/core/session', tokens: ['background'], forcePartial: true, note: 'background work stores consolidated; no direct group test' },
  { id: 'notifications', prefixes: ['notifications'], successor: 'apps/zavorth-desktop/src/core/notifications', tokens: ['notification'], note: 'notification store successor' },
];

const LEGACY_COMPONENT_GROUPS = [
  { id: 'assistant-ui', prefixes: ['assistant-ui'], state: 'not-applicable', note: 'library replacement: @zavorth/ui chat stack + conversation zones; not a file-level port (deep audit §2)' },
  { id: 'ui', prefixes: ['ui'], successor: 'packages/zavorth-ui/src', tokens: ['ui'], forcePartial: true, note: 'design-system successor; internal components consolidated, not ported file by file' },
  { id: 'pane-shell', prefixes: ['pane-shell'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['shell'], forcePartial: true, note: 'pane shell consolidated into presentation/shell' },
  { id: 'chat', prefixes: ['chat'], successor: 'apps/zavorth-desktop/src/presentation/zones/conversations', tokens: ['chat'], note: 'conversation zones' },
  { id: 'pet', prefixes: ['pet'], successor: 'apps/zavorth-desktop/src/app/pet-overlay', tokens: ['pet'], note: 'pet overlay surface' },
  { id: 'onboarding-chat', prefixes: ['onboarding-chat'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['onboarding'], forcePartial: true, note: 'onboarding zone absorbs the chat; no direct group test' },
  { id: 'intro-reveal', prefixes: ['intro-reveal'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['intro'], note: 'intro reveal surface' },
  { id: 'tips', prefixes: ['tips'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['tips'], forcePartial: true, note: 'onboarding zone absorbs tips; no direct group test' },
  { id: 'onboarding', prefixes: ['onboarding'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['onboarding'], note: 'onboarding zone' },
  { id: 'free-tier', prefixes: ['free-tier'], successor: 'apps/zavorth-desktop/src/presentation/zones/onboarding', tokens: ['free-tier'], forcePartial: true, note: 'free-tier setup/billing flow absorbed partially by onboarding/ValueHub; retire with Cockpit unless a consumer emerges (deep audit §2)' },
  { id: 'idle-mount', prefixes: ['idle-mount'], state: 'not-applicable', note: 'retired: lazy/Suspense covers deferred mount with no functional gap (deep audit §2)' },
  { id: 'backdrop', prefixes: ['backdrop', 'particles'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['backdrop'], forcePartial: true, note: 'decorative surfaces consolidated into shell' },
  { id: 'extensions', prefixes: ['extensions'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['extension'], forcePartial: true, note: 'component extensions consolidated into shell' },
  { id: 'boot-failure', prefixes: ['boot-failure', 'desktop-install-overlay', 'gateway-connecting-overlay'], successor: 'apps/zavorth-desktop/electron/updater/bootstrap-failure-copy.ts', tokens: ['boot-failure'], note: 'boot failure copy / install overlay consolidated into updater' },
  { id: 'find-bar', prefixes: ['find-bar'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['find-bar'], note: 'FindBar in shell; exercised live' },
  { id: 'pdf-viewer', prefixes: ['pdf-viewer'], successor: 'apps/zavorth-desktop/src/presentation/zones/studio/viewers/StudioPdfViewer.tsx', tokens: ['pdf'], forcePartial: true, note: 'StudioPdfViewer successor exists; no direct evidence test found' },
  { id: 'prompt-overlays', prefixes: ['prompt-overlays'], successor: 'apps/zavorth-desktop/src/presentation/shell', tokens: ['prompt'], forcePartial: true, note: 'prompt overlays consolidated into shell' },
  { id: 'model-picker', prefixes: ['model-picker', 'model-visibility'], successor: 'apps/zavorth-desktop/src/presentation/zones/capabilities', tokens: ['model-picker'], forcePartial: true, note: 'capabilities zone absorbs model pickers; no direct group test' },
  { id: 'session-picker', prefixes: ['session-picker'], successor: 'apps/zavorth-desktop/src/presentation/zones/conversations', tokens: ['session-picker'], forcePartial: true, note: 'conversations zone absorbs the session picker' },
  { id: 'notifications', prefixes: ['notifications'], successor: 'apps/zavorth-desktop/src/core/notifications', tokens: ['notification'], forcePartial: true, note: 'notification surface consolidated into core/notifications' },
];

const COCKPIT_SOURCE_EXTRAS = [
  { id: 'utils', successor: 'src/utils', tokens: ['utils'], forcePartial: true, note: 'canonical utilities in src/utils; cockpit helpers not ported file by file (deep audit §3)' },
  { id: 'types', state: 'not-applicable', note: 'type-only declarations; canonical contracts live in packages/zavorth-core and src/contracts' },
  { id: 'test-harness', prefixes: ['test-fixtures', 'test-helpers', 'test-utils'], state: 'not-applicable', note: 'test-only harness retires with Cockpit at Fase 6' },
];

const rows = [];

function pushRow(row) {
  rows.push({
    id: row.id,
    predecessor: row.predecessor,
    successor: row.successor ?? null,
    state: row.state,
    evidenceTest: row.evidenceTest ?? null,
    note: row.note ?? '',
  });
}

function stateFor(successor, tokens, forcedState) {
  if (forcedState) return forcedState;
  if (!successor || !exists(successor)) return 'missing';
  return findEvidence(tokens) ? 'ported' : 'partial';
}

function isTestEntry(name) {
  return /\.(test|spec)\./.test(name) || name.endsWith('.d.ts');
}

function summarizeMembers(members) {
  return members.length <= 4 ? members.join(', ') : `${members.slice(0, 4).join(', ')}, ...`;
}

function stateForGroup(successorOk, evidence, group) {
  if (!successorOk) return 'missing';
  if (group.forcePartial) return 'partial';
  return evidence ? 'ported' : 'partial';
}

/**
 * Emits one row per functional group and one row for the unassigned remainder.
 * Groups are matched by prefix against the tracked predecessor entries, so the
 * matrix cannot silently drop a new module: it lands in the remainder row.
 */
function pushGroupedRows({ kind, dirRel, entries, groups, remainderSuccessor, remainderNote, assigned = new Set() }) {
  for (const group of groups) {
    const members = entries.filter(
      (name) => !assigned.has(name) && group.prefixes.some((prefix) => name.toLowerCase().startsWith(prefix)),
    );
    for (const name of members) assigned.add(name);
    if (!members.length) continue;

    const predecessor = `${dirRel} (${members.length} entries: ${summarizeMembers(members)})`;
    if (group.state === 'not-applicable') {
      pushRow({
        id: `${kind}:${group.id}`,
        predecessor,
        successor: null,
        state: 'not-applicable',
        note: group.note ?? '',
      });
      continue;
    }

    const successorOk = exists(group.successor);
    const evidence = successorOk ? findEvidence(group.tokens ?? [group.id]) : null;
    pushRow({
      id: `${kind}:${group.id}`,
      predecessor,
      successor: successorOk ? group.successor : null,
      state: stateForGroup(successorOk, evidence, group),
      evidenceTest: evidence,
      note: successorOk ? (group.note ?? '') : 'mapped successor path not found in tree',
    });
  }

  if (!remainderSuccessor) return;
  const remainder = entries.filter((name) => !assigned.has(name));
  if (!remainder.length) return;
  const successorOk = exists(remainderSuccessor);
  pushRow({
    id: `${kind}:remaining`,
    predecessor: `${dirRel} (${remainder.length} remaining entries: ${summarizeMembers(remainder)})`,
    successor: successorOk ? remainderSuccessor : null,
    state: successorOk ? 'partial' : 'missing',
    note: successorOk ? (remainderNote ?? 'consolidated remainder; no per-file audit') : 'mapped successor path not found in tree',
  });
}

// --- Legacy app surfaces ---
const legacyAppDir = path.join(repoRoot, 'apps/zavorth-desktop-legacy/src/app');
for (const entry of topEntries(legacyAppDir)) {
  const name = entry.name;
  if (name.endsWith('.test.ts') || name.endsWith('.test.tsx')) continue;
  const mapped = LEGACY_SURFACE_SUCCESSORS[name];
  const predecessor = `apps/zavorth-desktop-legacy/src/app/${name}`;
  if (mapped === 'not-applicable') {
    pushRow({ id: `legacy:${name}`, predecessor, successor: null, state: 'not-applicable', note: 'plumbing/shared types, not a user surface' });
    continue;
  }
  const successor = mapped ?? null;
  const successorOk = successor ? exists(successor) : false;
  const tokens = [name.replace(/\.(ts|tsx)$/, ''), successorOk ? path.basename(successor) : ''];
  const evidence = successorOk ? findEvidence(tokens) : null;
  let state = 'missing';
  let note = successor ? '' : 'no successor located in inventory mapping';
  if (successor && successorOk) {
    state = evidence ? 'ported' : 'partial';
    if (!evidence) note = 'successor exists; no evidence test found by filename';
  } else if (successor) {
    note = 'mapped successor path not found in tree';
  }
  if (name === 'command-center') {
    note = 'dedicated surface ported (ADR-058 Fase 2); command palette remains the quick-action surface';
  }
  pushRow({ id: `legacy:${name}`, predecessor, successor: successorOk ? successor : null, state, evidenceTest: evidence, note });
}

// --- Legacy electron clusters ---
const legacyElectron = path.join(repoRoot, 'apps/zavorth-desktop-legacy/electron');
const electronNames = topEntries(legacyElectron).map((e) => e.name);
const electronClusters = [
  { id: 'legacy-electron:backend', members: electronNames.filter((n) => n.startsWith('backend-')), successor: 'apps/zavorth-desktop/electron/bridge', tokens: ['backend'] },
  { id: 'legacy-electron:companion', members: electronNames.filter((n) => n.startsWith('companion')), successor: 'apps/zavorth-desktop/electron/surfaces', tokens: ['companion'] },
  { id: 'legacy-electron:wire-protocol', members: electronNames.filter((n) => n.startsWith('wire-protocol')), successor: 'packages/gateway-protocol/src', tokens: ['protocol'] },
];
for (const cluster of electronClusters) {
  if (!cluster.members.length) continue;
  const evidence = findEvidence(cluster.tokens);
  const successorOk = exists(cluster.successor);
  pushRow({
    id: cluster.id,
    predecessor: `apps/zavorth-desktop-legacy/electron (${cluster.members.length} files)`,
    successor: successorOk ? cluster.successor : null,
    state: successorOk ? (evidence ? 'ported' : 'partial') : 'missing',
    evidenceTest: evidence,
    note: successorOk ? '' : 'mapped successor path not found in tree',
  });
}

// --- Legacy electron functional prefixes + flat legacy groups (deep audit §5.1) ---
const electronAssigned = new Set();
for (const cluster of electronClusters) {
  for (const member of cluster.members) {
    if (!isTestEntry(member)) electronAssigned.add(member);
  }
}
pushGroupedRows({
  kind: 'legacy-electron',
  dirRel: 'apps/zavorth-desktop-legacy/electron',
  entries: electronNames.filter((name) => !isTestEntry(name)),
  groups: LEGACY_ELECTRON_GROUPS.map((group) => ({ ...group, forcePartial: true })),
  remainderSuccessor: 'apps/zavorth-desktop/electron/bridge',
  remainderNote: 'remaining electron entries consolidated into bridge; not audited item by item (deep audit §2)',
  assigned: electronAssigned,
});

const legacyTreeEntries = (relDir) =>
  topEntries(path.join(repoRoot, relDir))
    .map((entry) => entry.name)
    .filter((name) => !isTestEntry(name));

pushGroupedRows({
  kind: 'legacy-lib',
  dirRel: 'apps/zavorth-desktop-legacy/src/lib',
  entries: legacyTreeEntries('apps/zavorth-desktop-legacy/src/lib'),
  groups: LEGACY_LIB_GROUPS,
  remainderSuccessor: 'apps/zavorth-desktop/src/core',
  remainderNote: 'flat lib modules consolidated into core; no per-file audit (deep audit §5)',
});

pushGroupedRows({
  kind: 'legacy-store',
  dirRel: 'apps/zavorth-desktop-legacy/src/store',
  entries: legacyTreeEntries('apps/zavorth-desktop-legacy/src/store'),
  groups: LEGACY_STORE_GROUPS,
  remainderSuccessor: 'apps/zavorth-desktop/src/core',
  remainderNote: 'flat store modules consolidated into core; no per-file audit (deep audit §5)',
});

pushGroupedRows({
  kind: 'legacy-components',
  dirRel: 'apps/zavorth-desktop-legacy/src/components',
  entries: legacyTreeEntries('apps/zavorth-desktop-legacy/src/components'),
  groups: LEGACY_COMPONENT_GROUPS,
  remainderSuccessor: 'apps/zavorth-desktop/src/presentation/shell',
  remainderNote: 'flat component modules consolidated into shell; no per-file audit (deep audit §5)',
});

// --- Cockpit backend clusters ---
for (const cluster of COCKPIT_CLUSTERS) {
  const membersPresent = cluster.members.filter((m) => exists(`apps/zavorth-cockpit/src/${m}`));
  if (!membersPresent.length) continue;
  const evidence = findEvidence(cluster.tokens);
  const successorOk = exists(cluster.successor);
  pushRow({
    id: `cockpit-src:${cluster.id}`,
    predecessor: `apps/zavorth-cockpit/src (${membersPresent.join(', ')})`,
    successor: successorOk ? cluster.successor : null,
    state: successorOk ? (evidence ? 'ported' : 'partial') : 'missing',
    evidenceTest: evidence,
    note: successorOk ? 'canonical successor per cockpit-inventory.md' : 'mapped successor path not found in tree',
  });
}

// --- Cockpit source extras omitted from the 12 clusters (deep audit §3) ---
for (const group of COCKPIT_SOURCE_EXTRAS) {
  const members = group.prefixes
    ? group.prefixes.filter((name) => exists(`apps/zavorth-cockpit/src/${name}`))
    : [group.id].filter((name) => exists(`apps/zavorth-cockpit/src/${name}`));
  if (!members.length) continue;
  const predecessor = `apps/zavorth-cockpit/src (${members.join(', ')})`;
  if (group.state === 'not-applicable') {
    pushRow({
      id: `cockpit-src:${group.id}`,
      predecessor,
      successor: null,
      state: 'not-applicable',
      note: group.note ?? '',
    });
    continue;
  }
  const successorOk = exists(group.successor);
  const evidence = successorOk ? findEvidence(group.tokens ?? [group.id]) : null;
  pushRow({
    id: `cockpit-src:${group.id}`,
    predecessor,
    successor: successorOk ? group.successor : null,
    state: stateForGroup(successorOk, evidence, group),
    evidenceTest: evidence,
    note: successorOk ? (group.note ?? '') : 'mapped successor path not found in tree',
  });
}

// --- Cockpit UI pages ---
// Categories A/B/C from cockpit-inventory.md (Classificação Consolidada,
// lines 115-117), updated with verified current successors (templates and
// profile surfaces landed after the inventory date).
const UI_ZONE = (z) => `apps/zavorth-desktop/src/presentation/zones/${z}`;
const COCKPIT_UI_MAP = {
  about: { category: 'C' },
  activity: { category: 'C' },
  agents: { category: 'A', successor: UI_ZONE('bots') },
  'agents-home': { category: 'A', successor: UI_ZONE('bots') },
  approval: { category: 'A', successor: UI_ZONE('settings') },
  approvals: { category: 'A', successor: UI_ZONE('settings') },
  apps: { category: 'C' },
  channels: { category: 'A', successor: UI_ZONE('settings') },
  chat: { category: 'A', successor: UI_ZONE('conversations') },
  'cloud-workers': { category: 'C' },
  codex: { category: 'B', successor: 'apps/zavorth-desktop/src/app/codex' },
  config: { category: 'A', successor: UI_ZONE('settings') },
  connection: { category: 'A', successor: 'apps/zavorth-desktop/src/presentation/shell' },
  cron: { category: 'B', successor: UI_ZONE('schedule') },
  custodian: { category: 'C' },
  dashboards: { category: 'C' },
  debug: { category: 'C' },
  device: { category: 'B', successor: 'src/domain/gateway/zavorth-gateway-control-socket/controlSocketCockpitManage.ts' },
  devices: { category: 'B', successor: 'src/domain/gateway/zavorth-gateway-control-socket/controlSocketCockpitManage.ts' },
  labs: { category: 'C' },
  logs: { category: 'A', successor: 'apps/zavorth-desktop/src/presentation/shell' },
  marketplace: { category: 'A', successor: UI_ZONE('marketplace') },
  meetings: { category: 'B', successor: 'src/domain/meeting' },
  'memory-import': { category: 'C' },
  'model-providers': { category: 'A', successor: UI_ZONE('settings') },
  'model-setup': { category: 'A', successor: UI_ZONE('settings') },
  'new-session': { category: 'A', successor: UI_ZONE('conversations') },
  plugin: { category: 'A', successor: UI_ZONE('plugins') },
  plugins: { category: 'A', successor: UI_ZONE('plugins') },
  portals: { category: 'C' },
  profile: { category: 'A', successor: UI_ZONE('profile') },
  question: { category: 'C' },
  search: { category: 'A', successor: 'apps/zavorth-desktop/src/presentation/shell' },
  secrets: { category: 'B', successor: 'apps/zavorth-desktop/src/core/settings/SecretsVaultClient.ts' },
  sessions: { category: 'A', successor: UI_ZONE('conversations') },
  'skill-workshop': { category: 'A', successor: UI_ZONE('capabilities') },
  skills: { category: 'A', successor: UI_ZONE('capabilities') },
  systems: { category: 'C' },
  templates: { category: 'A', successor: UI_ZONE('marketplace') },
  terminal: { category: 'A', successor: UI_ZONE('workspace') },
  usage: { category: 'A', successor: UI_ZONE('usage') },
  workboard: { category: 'B', successor: UI_ZONE('kanban') },
  worktrees: { category: 'C' },
};
const cockpitPagesDir = path.join(repoRoot, 'apps/zavorth-cockpit/ui/src/pages');
for (const entry of topEntries(cockpitPagesDir)) {
  if (/\.(test|spec)\./.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
  const base = entry.name.replace(/\.(tsx|ts|jsx|js)$/, '');
  const mapped = COCKPIT_UI_MAP[base];
  const predecessor = `apps/zavorth-cockpit/ui/src/pages/${entry.name}`;
  if (mapped?.category === 'C') {
    pushRow({
      id: `cockpit-ui:${base}`,
      predecessor,
      successor: null,
      state: 'not-applicable',
      note: 'retired SOLID SPA surface per inventory category C; removal with Cockpit at Fase 6',
    });
    continue;
  }
  const successor = mapped?.successor ?? null;
  const evidence = findEvidence([base, successor ? path.basename(successor) : '']);
  const successorOk = successor ? exists(successor) : false;
  pushRow({
    id: `cockpit-ui:${base}`,
    predecessor,
    successor: successorOk ? successor : null,
    state: successorOk ? (evidence ? 'ported' : 'partial') : 'missing',
    evidenceTest: evidence,
    note: mapped
      ? `inventory category ${mapped.category}`
      : 'unclassified page — classify in Fase 3 per inventory Part 1',
  });
}

// --- Cockpit ui/src internals (non-pages): explicit retirement rows ---
const cockpitUiSrcDir = path.join(repoRoot, 'apps/zavorth-cockpit/ui/src');
for (const entry of topEntries(cockpitUiSrcDir)) {
  if (!entry.isDir || entry.name === 'node_modules' || entry.name === 'pages') continue;
  const fileCount = walk(path.join(cockpitUiSrcDir, entry.name)).length;
  const internalNote =
    entry.name === 'i18n'
      ? 'cockpit locale internals retire with Cockpit; canonical catalogs live in packages/zavorth-ui'
      : entry.name === 'e2e' || entry.name === 'test-helpers' || entry.name === 'solid-smoke'
        ? 'test-only harness retires with Cockpit at Fase 6'
        : entry.name === 'assets' || entry.name === 'styles'
          ? 'presentation assets retire with Cockpit; canonical tokens/styles live in packages/zavorth-ui'
          : 'SPA internal retires with Cockpit at Fase 6; page-level parity is proven by cockpit-ui:* rows';
  pushRow({
    id: `cockpit-ui-internals:${entry.name}`,
    predecessor: `apps/zavorth-cockpit/ui/src/${entry.name} (${fileCount} files)`,
    successor: null,
    state: 'not-applicable',
    note: internalNote,
  });
}
const cockpitUiRootFiles = topEntries(cockpitUiSrcDir).filter((entry) => !entry.isDir);
if (cockpitUiRootFiles.length > 0) {
  pushRow({
    id: 'cockpit-ui-internals:root-entrypoints',
    predecessor: `apps/zavorth-cockpit/ui/src (${cockpitUiRootFiles.length} top-level files: ${summarizeMembers(cockpitUiRootFiles.map((entry) => entry.name))})`,
    successor: null,
    state: 'not-applicable',
    note: 'SPA bootstrap/routing internals retire with Cockpit at Fase 6; page-level parity is proven by cockpit-ui:* rows',
  });
}

// --- Cockpit extensions/packages (top-level dirs) ---
// Successor mapping from cockpit-inventory.md Part 3 (lines 126-134),
// verified against current paths at generation time.
const CHANNEL_PLUGIN = (n) => `src/domain/channels/infrastructure/plugins/${n}`;
const EXTENSION_SUCCESSORS = {
  discord: CHANNEL_PLUGIN('discord'),
  slack: CHANNEL_PLUGIN('slack'),
  telegram: CHANNEL_PLUGIN('telegram'),
  signal: CHANNEL_PLUGIN('signal'),
  imessage: CHANNEL_PLUGIN('imessage'),
  x: CHANNEL_PLUGIN('x'),
  googlechat: CHANNEL_PLUGIN('simple'),
  'active-memory': 'src/domain/memory',
  knowledge: 'src/domain/memory',
  'memory-wiki': 'src/domain/memory',
  'deep-research': 'src/domain/execution',
  workboard: 'apps/zavorth-desktop/src/presentation/zones/kanban',
};
const PACKAGE_A_SUCCESSORS = {
  'gateway-client': 'packages/gateway-client',
  'gateway-protocol': 'packages/gateway-protocol',
  'normalization-core': 'packages/normalization-core',
  retry: 'packages/retry',
  'session-url-contract': 'packages/session-url-contract',
};
const PACKAGE_C_RETIRED = new Set([
  'acp-core', 'agent-core', 'ai', 'fs-safe', 'llm-core', 'media-core',
  'media-generation-core', 'media-understanding-common', 'memory-host-sdk',
  'markdown-core', 'mermaid-renderer', 'model-catalog-core', 'net-policy',
  'plugin-package-contract', 'plugin-sdk', 'proc-safe', 'sdk', 'terminal-core',
  'libterminal', 'tool-call-repair', 'uirouter', 'workboard-contract',
  'worker-runtime', 'zavorth-id-protocol',
]);
for (const kind of ['extensions', 'packages']) {
  const dir = path.join(repoRoot, `apps/zavorth-cockpit/${kind}`);
  for (const entry of topEntries(dir)) {
    if (!entry.isDir) continue;
    const name = entry.name;
    const predecessor = `apps/zavorth-cockpit/${kind}/${name}`;
    if (kind === 'packages' && PACKAGE_C_RETIRED.has(name)) {
      pushRow({
        id: `cockpit-${kind}:${name}`,
        predecessor,
        successor: null,
        state: 'not-applicable',
        note: 'category C per inventory Part 3: superseded by canonical runtime; removal after sign-off',
      });
      continue;
    }
    const successor =
      (kind === 'extensions' ? EXTENSION_SUCCESSORS[name] : PACKAGE_A_SUCCESSORS[name]) ?? null;
    const evidence = successor ? findEvidence([name]) : null;
    const successorOk = successor ? exists(successor) : false;
    let state = successorOk ? (evidence ? 'ported' : 'partial') : 'missing';
    let note = successor
      ? 'inventory Part 3 successor (verified path)'
      : 'not in inventory Part 3 classification — classify in Fase 3';
    if (kind === 'extensions' && name === 'deep-research') {
      // Fase 3 audit: canonical DeepSearchService covers the search path
      // (research/deepResearch routing pinned by evidence test), but the
      // cockpit contract (source policy, budget caps, findings with quoted
      // evidence, calculations, report pane) has no canonical counterpart.
      state = 'partial';
      note =
        'partial by audit: search path ported (DeepSearchService routing evidence); cockpit research contract/UI not ported — retire with Cockpit at Fase 6 unless a consumer emerges';
    }
    if (kind === 'extensions' && name === 'memory-wiki') {
      note =
        'ported core (MemoryWikiService page operations evidence); plugin machinery residuals (vault generation, compiled cache, import runs, prompt section) retired with the plugin architecture';
    }
    pushRow({
      id: `cockpit-${kind}:${name}`,
      predecessor,
      successor: successorOk ? successor : null,
      state,
      evidenceTest: evidence,
      note,
    });
  }
}

// --- Swift retired row ---
pushRow({
  id: 'cockpit-swift:zavorthkit',
  predecessor: 'apps/zavorth-cockpit/apps/shared/ZavorthKit',
  successor: null,
  state: 'not-applicable',
  evidenceTest: null,
  note: 'retired by operator decision (unused Swift package derived from OpenClawKit); deleted in commit aeefd8a2f, preserved in git history',
});

rows.sort((a, b) => a.id.localeCompare(b.id));

const counts = { ported: 0, partial: 0, missing: 0, 'not-applicable': 0 };
for (const r of rows) counts[r.state] += 1;

const matrix = {
  generatedBy: 'scripts/generate-parity-matrix.mjs',
  sourceDirective: 'docs/migration/complete-desktop-migration.md + docs/migration/cockpit-inventory.md (ADR-058)',
  counts,
  rows,
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(matrix, null, 2)}\n`, 'utf8');
console.log(`parity matrix: ${rows.length} rows -> ${path.relative(repoRoot, outFile)}`);
console.log(`  ported=${counts.ported} partial=${counts.partial} missing=${counts.missing} not-applicable=${counts['not-applicable']}`);
