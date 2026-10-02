#!/usr/bin/env node
/**
 * Architecture gate: sensitive-risk rules must resolve exclusively from
 * src/security/RiskRuleCatalog.ts and posture decisions from
 * src/security/RiskPolicyEngine.ts. No control surface may declare its own
 * local risk term list, regex block set, or bypass the engine.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ENGINE_FILES = new Set([
  'src/domain/security/RiskRuleCatalog.ts',
  'src/domain/security/RiskPolicyEngine.ts',
]);

const SURFACES = [
  'src/services/ZavorthComputerControlPlaneService.ts',
  'src/services/ZavorthAndroidAdbBridgeService.ts',
  'src/hardware/ZavorthAndroidAdbBridgeService.ts',
  'src/services/ZavorthNativeBrowserComputerUseService.ts',
  'src/domain/ecosystem/tools/DesktopAutomationTool.ts',
];

const FORBIDDEN_DECLARATIONS = [
  { id: 'local-sensitive-rules', pattern: /const\s+SENSITIVE_RULES\b/, hint: 'move rule data to RiskRuleCatalog' },
  { id: 'local-blocked-terms', pattern: /const\s+BLOCKED_WINDOW_TITLE_TERMS\b/, hint: 'move rule data to RiskRuleCatalog' },
  { id: 'local-press-key-tokens', pattern: /const\s+BLOCKED_PRESS_KEY_TOKENS\b/, hint: 'move rule data to RiskRuleCatalog' },
  { id: 'local-risk-term-array', pattern: /(?:terms|blockedTerms|riskTerms)\s*:\s*\[\s*['"](?:bank|paypal|stripe|metamask|bitwarden)/i, hint: 'surface must not declare its own risk term list' },
];

const REQUIRED_WIRING = [
  { file: 'src/services/ZavorthComputerControlPlaneService.ts', marker: 'decideDesktopRiskPolicy' },
  { file: 'src/hardware/ZavorthAndroidAdbBridgeService.ts', marker: 'decideAndroidRiskPolicy' },
  { file: 'src/services/ZavorthNativeBrowserComputerUseService.ts', marker: 'decideBrowserRiskPolicy' },
  { file: 'src/domain/ecosystem/tools/DesktopAutomationTool.ts', marker: 'decideDesktopAutomationPolicy' },
  { file: 'src/runtime/actions/ZavorthActionHandlersRiskPolicy.ts', marker: 'RiskPolicyPostureService' },
  { file: 'src/runtime/actions/ZavorthActionCatalog.ts', marker: 'policy.risk.set' },
  { file: 'src/services/ZavorthPerceptionInvocationRouter.ts', marker: 'decideRiskPolicy' },
  { file: 'src/services/voice/VoiceSteeringBridge.ts', marker: 'getRiskPolicyPostureService' },
  { file: 'src/services/voice/VoiceMediaStreamDuplex.ts', marker: 'steeringBridge' },
  { file: 'src/bootstrap/bootstrapFoundation.ts', marker: 'bindVoiceSteeringToAgentGateway' },
];

const failures = [];

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

for (const surface of SURFACES) {
  const abs = path.join(ROOT, surface);
  if (!fs.existsSync(abs)) {
    failures.push(`${surface}: file missing — update SURFACES list in scripts/risk-rule-single-source-check.mjs`);
    continue;
  }
  const text = read(surface);
  for (const rule of FORBIDDEN_DECLARATIONS) {
    if (rule.pattern.test(text)) {
      failures.push(`${surface}: forbidden declaration "${rule.id}" (${rule.hint}).`);
    }
  }
}

for (const requirement of REQUIRED_WIRING) {
  if (!fs.existsSync(path.join(ROOT, requirement.file))) {
    failures.push(`${requirement.file}: file missing — update REQUIRED_WIRING in scripts/risk-rule-single-source-check.mjs`);
    continue;
  }
  const text = read(requirement.file);
  if (!text.includes(requirement.marker)) {
    failures.push(`${requirement.file}: missing engine wiring marker "${requirement.marker}".`);
  }
}

const engineExists = [...ENGINE_FILES].every((file) => fs.existsSync(path.join(ROOT, file)));
if (!engineExists) {
  failures.push('src/domain/security/RiskRuleCatalog.ts or RiskPolicyEngine.ts is missing.');
}

if (failures.length > 0) {
  console.error('[risk-rule-single-source] FAIL');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('[risk-rule-single-source] ok — sensitive-risk rules resolve from the unified engine only');
