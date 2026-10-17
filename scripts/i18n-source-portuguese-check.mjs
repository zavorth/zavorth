#!/usr/bin/env node
/**
 * Portuguese-bleed gate: fails when source files under src/, plugins/, bin/,
 * or scripts/ carry real Portuguese text outside its intentional homes
 * (localization catalogs, multilingual NLU token lists, i18n tooling, and
 * product copy that is Portuguese by design, like the PIX "Já Paguei" flow).
 *
 * Em-dash mojibake sequences (double-encoded punctuation) are stripped before
 * matching so corrupted comments never trip the gate.
 *
 * Usage:
 *   node scripts/i18n-source-portuguese-check.mjs
 *   node scripts/i18n-source-portuguese-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wantJson = process.argv.includes('--json');

const PT = /[\u00e3\u00e1\u00e0\u00e2\u00e9\u00ea\u00ed\u00f3\u00f4\u00f5\u00fa\u00e7\u00c3\u00c1\u00c0\u00c2\u00c9\u00ca\u00cd\u00d3\u00d4\u00d5\u00da\u00c7]/;
/** Double-encoded em-dash/arrow/ellipsis clusters saved into some files. */
const MOJIBAKE = /[\u00e2\u00d4][^\x00-\x7F]{1,2}/g;
/** "façade" is legitimate English, not Portuguese bleed. */
const ENGLISH_EXCEPTIONS = /fa[c\u00e7]ade/gi;

const SCAN_ROOTS = ['src', 'plugins', 'bin', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', 'localization', '.next', 'dist', 'out', 'public', 'build', 'coverage', 'vendor', '.turbo', '.slim', '.tmp']);

/**
 * Files whose Portuguese is intentional: locale catalogs, multilingual NLU
 * token lists and examples, i18n tooling, proper-noun citations, and
 * Portuguese-by-design product copy. Everything else must stay English-first
 * (src locale); localized UI copy belongs in the catalogs.
 */
const ALLOWED_PATHS = new Set([
  'src/services/EngineeringIntentService.ts',
  'src/services/voice/VoiceSensitiveActionAuthorizationService.ts',
  'src/services/ZavorthExternalSidecarAdapterService.ts',
  'src/services/design/DesignGenerationService.ts',
  'src/domain/providers/infrastructure/llm/RuntimeFailurePolicy.ts',
  'src/domain/surface/application/agent/AgentSpecialtyClassifierService.ts',
  'src/domain/surface/application/contracts/crdt/CanvasCrdtContract.ts',
  'src/domain/surface/canvas/presentation/canvasLocaleCatalog.ts',
  'src/domain/value-hub/chat/PixMultiSurfaceNegotiator.ts',
  'src/domain/value-hub/chat/ValueHubApprovalIntegrationService.ts',
  'src/domain/value-hub/i18n/ValueHubI18n.ts',
  'src/domain/ecosystem/infrastructure/retrieval/rrf.ts',
  'src/domain/execution/infrastructure/agent/AgentRunAutomaticSkillInvocationService.ts',
  'src/domain/execution/infrastructure/agent/flows/AgentRunToolCallRepair.ts',
  'src/domain/execution/application/services/action/ZavorthAutomationIntentService.ts',
  'src/domain/execution/application/services/TaskResourcePlannerService.ts',
  'src/domain/governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.ts',
  'src/domain/governance/infrastructure/transaction/connectors/pix/PixUserPresenceRailAdapter.ts',
  'src/shared/runtime/capability/packs/office/InboxZeroIntelligenceEngine.ts',
  'src/shared/infrastructure/memory/graphNodeId.ts',
  'src/presentation/cli/LocaleCli.ts',
  'scripts/check-source-ui-strings.mjs',
  'scripts/measure-context-pipeline-tokens.ts',
]);

const ALLOWED_PREFIXES = ['scripts/i18n-'];

function isAllowed(relPath) {
  return ALLOWED_PATHS.has(relPath) || ALLOWED_PREFIXES.some((p) => relPath.startsWith(p));
}

const findings = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(abs);
      continue;
    }
    if (!/\.(ts|tsx|js|cjs|mjs)$/.test(entry.name)) continue;
    const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
    if (isAllowed(rel)) continue;
    const content = fs.readFileSync(abs, 'utf8');
    content.split(/\r?\n/).forEach((line, index) => {
      const cleaned = line.replace(MOJIBAKE, '').replace(ENGLISH_EXCEPTIONS, 'facade');
      if (PT.test(cleaned)) {
        findings.push(`${rel}:${index + 1}: ${line.trim().slice(0, 110)}`);
      }
    });
  }
}

for (const root of SCAN_ROOTS) {
  walk(path.join(ROOT, root));
}

if (wantJson) {
  console.log(JSON.stringify({ ok: findings.length === 0, findings }, null, 2));
} else if (findings.length > 0) {
  console.error(`[i18n-source-pt] FAIL: ${findings.length} line(s) with Portuguese text outside the allowed homes:`);
  for (const finding of findings) {
    console.error(`  ${finding}`);
  }
  console.error('English-first source is the rule; localized copy belongs in the catalogs.');
  process.exit(1);
} else {
  console.log('[i18n-source-pt] OK: no Portuguese text outside the intentional homes.');
}
