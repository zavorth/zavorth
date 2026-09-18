/**
 * Zavorth Desktop design guard (Fases 0-6).
 * Structural, no-browser checks for Zavorth-native UI contracts:
 * - no fake hidden buttons (display:none) in the renderer
 * - touched composer surfaces wire the real provider/model/effort actions
 * - model picker stays an anchored compact popover, never fullscreen
 * - touched surfaces use the shared icon module and i18n keys
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walkTsx(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walkTsx(full, out);
    } else if (/\.(tsx?|mjs|cjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

function read(rel) {
  const full = resolve(root, rel);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
}

function fail(msg) {
  console.error(`FAIL  ${msg}`);
  process.exitCode = 1;
}

function ok(msg) {
  console.log(`OK    ${msg}`);
}

const composerBar = read('src/composer/DesktopCommandBar.tsx');
const modelPicker = read('src/components/ModelPickerDialog.tsx');
const icons = read('src/icons.ts');
const plane = read('src/i18n/desktopPlane.ts');

if (composerBar == null) fail('missing src/composer/DesktopCommandBar.tsx');
else ok('file src/composer/DesktopCommandBar.tsx');
if (modelPicker == null) fail('missing src/components/ModelPickerDialog.tsx');
else ok('file src/components/ModelPickerDialog.tsx');
if (icons == null) fail('missing src/icons.ts');
if (plane == null) fail('missing src/i18n/desktopPlane.ts');

if (composerBar && /<button[^>]*display:\s*'none'/.test(composerBar)) {
  fail('DesktopCommandBar: hidden display:none button (fake UI) is forbidden');
} else {
  ok('no hidden display:none buttons in DesktopCommandBar');
}

if (modelPicker) {
  if (modelPicker.includes("from '@tabler/icons-react'")) {
    fail('ModelPickerDialog: import icons from ../icons instead of @tabler/icons-react');
  } else {
    ok('ModelPickerDialog uses the shared Zavorth icon module');
  }
  for (const marker of [
    'onProviderSetup',
    'zvd-provider-add',
    'zvd-model-popover',
    "t('modelPicker.",
    'filterModelOptions',
  ]) {
    if (!modelPicker.includes(marker)) fail(`ModelPickerDialog: missing ${marker}`);
    else ok(`ModelPickerDialog has ${marker}`);
  }
  for (const literal of [
    'Buscar modelo...',
    'No model found.',
    '#18181a',
    '#27272a',
    'transition: all',
    'position: fixed',
    'zvd-model-dialog',
  ]) {
    if (modelPicker.includes(literal)) fail(`ModelPickerDialog: legacy literal still present: ${literal}`);
  }
  ok('ModelPickerDialog has no legacy hardcoded literals');
}

const effortSlider = read('src/composer/EffortSlider.tsx');
const composerAttachments = read('src/composer/ComposerAttachments.tsx');
const attachmentRefs = read('src/composer/attachmentRefs.ts');
const pickerLogic = read('src/composer/modelPickerLogic.ts');
const popoverCss = read('src/composer/composer-popovers.css');
const mainEntry = read('src/main.tsx');

if (effortSlider == null) fail('missing src/composer/EffortSlider.tsx');
else ok('file src/composer/EffortSlider.tsx');
if (composerAttachments == null) fail('missing src/composer/ComposerAttachments.tsx');
else ok('file src/composer/ComposerAttachments.tsx');

if (effortSlider) {
  for (const marker of ['zvd-effort-popover', 'zvd-effort-slider', 'role="radio"', "t('effort.", 'onSelect']) {
    if (!effortSlider.includes(marker)) fail(`EffortSlider: missing ${marker}`);
    else ok(`EffortSlider has ${marker}`);
  }
  if (effortSlider.includes("from '@tabler/icons-react'")) {
    fail('EffortSlider: import icons from ../icons instead of @tabler/icons-react');
  }
}

if (composerAttachments && attachmentRefs) {
  for (const marker of ['zvd-composer-attachment', 'removeAttachmentRef', "t('composer.attachments."]) {
    if (!composerAttachments.includes(marker)) fail(`ComposerAttachments: missing ${marker}`);
    else ok(`ComposerAttachments has ${marker}`);
  }
} else {
  fail('ComposerAttachments must render chips over the real attachment refs');
}

if (pickerLogic) {
  for (const marker of ['filterModelOptions', 'groupModelOptionsByFamily', 'EFFORT_ORDER', 'effortValueAt']) {
    if (!pickerLogic.includes(marker)) fail(`modelPickerLogic: missing ${marker}`);
    else ok(`modelPickerLogic has ${marker}`);
  }
} else {
  fail('missing src/composer/modelPickerLogic.ts');
}

if (popoverCss && mainEntry) {
  for (const marker of [
    '.zvd-model-popover',
    '.zvd-effort-popover',
    '.zvd-composer-attachment',
    'prefers-reduced-motion',
  ]) {
    if (!popoverCss.includes(marker)) fail(`composer-popovers.css: missing ${marker}`);
    else ok(`composer-popovers.css has ${marker}`);
  }
  if (!mainEntry.includes('composer/composer-popovers.css')) {
    fail('main.tsx: composer-popovers.css must load after composer-v2.css');
  } else {
    ok('main.tsx loads composer-popovers.css');
  }
} else {
  fail('composer popover stylesheet or main entry missing');
}

if (composerBar) {
  if (!composerBar.includes("from '../icons'")) {
    fail('DesktopCommandBar: import icons from ../icons');
  } else {
    ok('DesktopCommandBar uses the shared Zavorth icon module');
  }
  if (!composerBar.includes('onProviderSetup={props.onProviderSetup}')) {
    fail('DesktopCommandBar: ModelPickerDialog must receive onProviderSetup');
  } else {
    ok('DesktopCommandBar wires the real provider action');
  }
}

if (icons && !icons.includes('Server')) {
  fail('icons.ts: missing Server export used by the model dialog provider action');
} else {
  ok('icons.ts exports the Server icon');
}

if (plane) {
  for (const key of [
    'modelPicker.search',
    'modelPicker.empty',
    'modelPicker.results',
    'modelPicker.addProvider',
    'modelPicker.addProviderDetail',
    'effort.title',
    'effort.aria',
    'effort.low',
    'effort.medium',
    'effort.high',
    'effort.ultra',
    'effort.lowHint',
    'effort.mediumHint',
    'effort.highHint',
    'effort.ultraHint',
    'composer.attachments.label',
    'composer.attachments.imageName',
    'composer.attachments.remove',
    'review.more',
    'thread.turn.untitled',
  ]) {
    if (!plane.includes(key)) fail(`desktopPlane: missing i18n key ${key}`);
  }
  ok('desktopPlane has picker/effort/attachment keys (EN source + PT; other locales hydrate at runtime)');
}

if (composerBar) {
  for (const marker of ['EffortSlider', 'ComposerAttachments', 'effortOpen', 'insertMentionTrigger']) {
    if (!composerBar.includes(marker)) fail(`DesktopCommandBar: missing ${marker}`);
    else ok(`DesktopCommandBar has ${marker}`);
  }
}

const iconPackage = '@tabler/icons-react';
const legacyIconPackage = 'lucide-react';
const iconModule = read('src/icons.ts') || '';
const directIconImports = walkTsx(join(root, 'src')).filter((file) => {
  if (file.endsWith(`${join('src', 'icons.ts')}`)) return false;
  return readFileSync(file, 'utf8').includes(`from '${iconPackage}'`);
});
if (directIconImports.length > 0) {
  fail(
    `icon package imported outside src/icons.ts:\n- ${directIconImports.map((file) => file.slice(root.length + 1)).join('\n- ')}`,
  );
} else {
  ok('all renderer icons resolve through src/icons.ts');
}

const exportedIcons = new Set();
for (const match of iconModule.matchAll(/export\s+(?:const\s+(\w+)|{([^}]*)})/g)) {
  if (match[1]) exportedIcons.add(match[1]);
  if (match[2]) {
    for (const part of match[2].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (name) exportedIcons.add(name);
    }
  }
}
const missingIconExports = new Set();
for (const file of walkTsx(join(root, 'src'))) {
  const body = readFileSync(file, 'utf8');
  for (const match of body.matchAll(/from\s+'(\.\.\/(?:\.\.\/)?icons)'/g)) {
    void match;
    const importBlock = body.match(/import\s*{([^}]*)}\s*from\s+'\.\.\/(?:\.\.\/)?icons'/);
    if (!importBlock) continue;
    for (const part of importBlock[1].split(',')) {
      const clause = part.trim();
      if (!clause) continue;
      const localName = clause
        .split(/\s+as\s+/)
        .pop()
        .trim();
      if (/^Icon[A-Z]/.test(localName) && !exportedIcons.has(localName)) {
        missingIconExports.add(`${localName} (used in ${file.slice(root.length + 1)})`);
      }
    }
  }
}
if (missingIconExports.size > 0) {
  fail(`icons used but not exported by src/icons.ts:\n- ${[...missingIconExports].join('\n- ')}`);
} else {
  ok('every Icon* import resolves through src/icons.ts exports');
}

const packageMocks = walkTsx(join(root, 'tests')).filter((file) => {
  return readFileSync(file, 'utf8').includes(`vi.mock('${iconPackage}'`);
});
if (packageMocks.length > 0) {
  fail(
    `tests must mock ../src/icons, never the icon package:\n- ${packageMocks.map((file) => file.slice(root.length + 1)).join('\n- ')}`,
  );
} else {
  ok('tests mock the Zavorth icon module, never the icon package');
}

const legacyIconUsers = walkTsx(join(root, 'src')).filter((file) => {
  return readFileSync(file, 'utf8').includes(`from '${legacyIconPackage}'`);
});
if (legacyIconUsers.length > 0) {
  fail(
    `second icon set imported (use src/icons.ts only):\n- ${legacyIconUsers.map((file) => file.slice(root.length + 1)).join('\n- ')}`,
  );
} else {
  ok('no legacy icon package in the renderer');
}

const DIACRITICS = /[ãõçÃÕÇâêîôûàèìòùäëïöüñÁÉÍÓÚÂÊÎÔÛÀÈÌÒÙÄËÏÖÜÑ]/;
const diacriticHits = [];
for (const file of walkTsx(join(root, 'src'))) {
  if (!file.endsWith('.tsx') || file.includes(`${join('src', 'i18n')}${sep}`)) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('import ')) return;
    if (DIACRITICS.test(line)) diacriticHits.push(`${file.slice(root.length + 1)}:${index + 1}`);
  });
}
if (diacriticHits.length > 0) {
  fail(
    `hardcoded non-English text outside src/i18n (use locales keys):\n- ${diacriticHits.slice(0, 20).join('\n- ')}${diacriticHits.length > 20 ? `\n- …and ${diacriticHits.length - 20} more` : ''}`,
  );
} else {
  ok('no hardcoded non-English literals outside src/i18n');
}

const facade = read('src/i18n.ts') || '';
if (facade.includes("|| 'en'") || facade.includes("?? lookupDesktopPlaneString('en'")) {
  fail('src/i18n.ts: English must only resolve as last resort, never as primary/default');
} else {
  ok('locales chain keeps English as last resort only');
}

if (composerBar) {
  const badgeAt = composerBar.indexOf('zvd-composer-permission-badge');
  const badgeSlice = badgeAt >= 0 ? composerBar.slice(badgeAt, badgeAt + 500) : '';
  if (badgeSlice.includes('title=')) {
    fail('DesktopCommandBar: labeled permission badge must not carry a native title tooltip');
  } else {
    ok('DesktopCommandBar: labeled controls avoid redundant native tooltips');
  }
}

const sidebar = read('src/navigation/DesktopSidebar.tsx');
const shell = read('src/shell/DesktopShell.tsx');

if (sidebar == null) {
  fail('missing src/navigation/DesktopSidebar.tsx');
} else {
  ok('file src/navigation/DesktopSidebar.tsx');
  for (const marker of ['{primaryItems.map(renderNavButton)}', 'aria-label={count ?', 'Icon: Receipt']) {
    if (!sidebar.includes(marker)) fail(`DesktopSidebar: missing ${marker}`);
    else ok(`DesktopSidebar has ${marker}`);
  }
  const moreAt = sidebar.indexOf('zvd-sidebar-more-items');
  const moreSlice = moreAt >= 0 ? sidebar.slice(moreAt, moreAt + 600) : '';
  if (moreSlice.includes('primaryItems')) {
    fail('DesktopSidebar: primary destinations must not hide inside More');
  } else {
    ok('DesktopSidebar: More holds secondary destinations only');
  }
}

if (shell == null) {
  fail('missing src/shell/DesktopShell.tsx');
} else {
  ok('file src/shell/DesktopShell.tsx');
  if (!shell.includes('const openSettings = useCallback')) {
    fail('DesktopShell: missing single openSettings entry');
  } else {
    ok('DesktopShell has a single settings entry');
  }
  for (const file of [
    [shell, 'DesktopShell'],
    [sidebar || '', 'DesktopSidebar'],
  ]) {
    if (/\?\.\(\)\s*\?\?/.test(file[0])) {
      fail(`${file[1]}: void-call ?? fallback double-dispatch is forbidden (use explicit if/else)`);
    }
  }
  ok('no void-call ?? fallback double-dispatch in shell/sidebar');
}

const threadView = read('src/thread/ThreadView.tsx');
const activityStrip = read('src/thread/InlineActivityStrip.tsx');
const turnLogic = read('src/thread/messageTurns.ts');
const toolStatus = read('src/thread/toolStatus.ts');

if (threadView == null || activityStrip == null || turnLogic == null || toolStatus == null) {
  fail('missing thread turn surfaces (ThreadView/InlineActivityStrip/messageTurns/toolStatus)');
} else {
  ok('file thread turn surfaces');
  for (const marker of ['groupMessagesIntoTurns', 'resolveToolStatus', 'zvd-turn__header', 'toggleTurn']) {
    if (!threadView.includes(marker)) fail(`ThreadView: missing ${marker}`);
    else ok(`ThreadView has ${marker}`);
  }
  if (threadView.includes('status="success"')) {
    fail('ThreadView: hardcoded tool status is forbidden (derive via resolveToolStatus)');
  } else {
    ok('ThreadView derives tool outcomes instead of hardcoding success');
  }
  if (!activityStrip.includes("t('review.more')")) {
    fail('InlineActivityStrip: extra approvals must link to Review');
  } else {
    ok('InlineActivityStrip links approval overflow to Review');
  }
  if (!mainEntry.includes('thread/thread-turns.css')) {
    fail('main.tsx: thread-turns.css must load with the thread');
  } else {
    ok('main.tsx loads thread-turns.css');
  }
}

const layerTokens = read('src/styles/design-system.css') || '';
for (const token of ['--zvd-z-backdrop', '--zvd-z-modal', '--zvd-z-popover', '--zvd-z-toast', '--zvd-z-boot']) {
  if (!layerTokens.includes(token)) fail(`design-system.css: missing layer token ${token}`);
}
ok('stacking ladder tokens present (backdrop/modal/popover/toast/boot)');

const inFlowLayers = new Set([1, 2, 4, 5, 10, 15, 20, 24, 30, 40, 80, 99, 100]);
const layerViolations = [];
for (const file of walkTsx(join(root, 'src'))) {
  if (!/\.(css|tsx)$/.test(file)) continue;
  const body = readFileSync(file, 'utf8');
  for (const match of body.matchAll(/z-index\s*:\s*([^;!\s}]+)/g)) {
    const raw = match[1].trim();
    if (raw.startsWith('var(')) continue;
    const numeric = Number(raw);
    if (!Number.isFinite(numeric) || !inFlowLayers.has(numeric)) {
      layerViolations.push(`${file.slice(root.length + 1)}: z-index ${raw}`);
    }
  }
}
if (layerViolations.length > 0) {
  fail(`overlay z-index must use --zvd-z-* tokens:\n- ${layerViolations.join('\n- ')}`);
} else {
  ok('every overlay z-index resolves through --zvd-z-* tokens');
}

const shellNotice = read('src/shell/shellNotice.ts');
const shellNoticeCss = read('src/shell/shell-notice.css');
const scrollButton = read('src/thread/ScrollToBottomButton.tsx');
const motion = read('src/thread/motion.ts');
const threadTurnsCss = read('src/thread/thread-turns.css') || '';

if (shellNotice == null) {
  fail('missing src/shell/shellNotice.ts');
} else {
  ok('file src/shell/shellNotice.ts');
  for (const marker of ['resolveShellNotice', 'SHELL_NOTICE_AUTO_DISMISS_MS']) {
    if (!shellNotice.includes(marker)) fail(`shellNotice: missing ${marker}`);
    else ok(`shellNotice has ${marker}`);
  }
}

if (shell) {
  for (const marker of ['shellNoticeKind', 'zvd-shell-notice', 'role="status"', "t('notice.dismiss')"]) {
    if (!shell.includes(marker)) fail(`DesktopShell: missing ${marker}`);
    else ok(`DesktopShell has ${marker}`);
  }
  if (shell.includes('showRuntimeSetup') && !shell.includes('shellNoticeKind')) {
    fail('DesktopShell: runtime setup state must render through the notice channel');
  } else {
    ok('DesktopShell routes setup/notice state through one channel');
  }
}

if (shellNoticeCss == null || !shellNoticeCss.includes('.zvd-shell-notice')) {
  fail('missing src/shell/shell-notice.css (.zvd-shell-notice)');
} else {
  ok('file src/shell/shell-notice.css');
}
if (!mainEntry.includes('shell/shell-notice.css')) {
  fail('main.tsx: shell-notice.css must load with the shell');
} else {
  ok('main.tsx loads shell-notice.css');
}

if (motion == null || !motion.includes('calmScrollBehavior')) {
  fail('missing src/thread/motion.ts (calmScrollBehavior)');
} else {
  ok('file src/thread/motion.ts');
}
for (const file of [
  [threadView || '', 'ThreadView'],
  [scrollButton || '', 'ScrollToBottomButton'],
]) {
  if (!file[0].includes('calmScrollBehavior')) {
    fail(`${file[1]}: scrolling must honor reduced motion via calmScrollBehavior`);
  } else {
    ok(`${file[1]} honors reduced motion`);
  }
}
if (!threadTurnsCss.includes('scroll-behavior: auto')) {
  fail('thread-turns.css: thread must calm forced smooth scrolling under reduced motion');
} else {
  ok('thread-turns.css calms smooth scrolling under reduced motion');
}
for (const key of ["'notice.dismiss'"]) {
  const occurrences = (plane || '').split(key).length - 1;
  if (occurrences < 2) fail(`desktopPlane.ts: missing EN+PT parity for ${key}`);
  else ok(`desktopPlane.ts has EN+PT parity for ${key}`);
}

// Fase 4 side-effect lock: footer/action buttons must keep stable data-panel
// hooks so navigation (and the visual harness) never loses a destination.
for (const hook of ['data-panel="settings"', 'data-panel="automations"']) {
  if (!sidebar.includes(hook)) fail(`DesktopSidebar: missing stable hook ${hook}`);
  else ok(`DesktopSidebar keeps stable hook ${hook}`);
}

// Visual gate determinism lock: captures must pin geometry, DPI, and locale
// so baselines match on every machine instead of just one.
const harness = read('scripts/lib/desktop-e2e-harness.mjs') || '';
for (const marker of ['HARNESS_CONTENT_SIZE', '--force-device-scale-factor=1', 'setContentSize', "LC_ALL"]) {
  if (!harness.includes(marker)) fail(`desktop-e2e-harness: missing determinism marker ${marker}`);
  else ok(`desktop-e2e-harness pins ${marker}`);
}
const xtermLight = read('src/lib/xtermLight.ts') || '';
if (!xtermLight.includes('writeln')) {
  fail('xtermLight: Terminal stub must implement writeln (PtyTerminalPanel calls it)');
} else {
  ok('xtermLight stub covers the Terminal surface PtyTerminalPanel uses');
}

if (process.exitCode) {
  console.error('Desktop design guard failed.');
} else {
  console.log('Desktop design guard passed.');
}
