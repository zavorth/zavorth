import {
  RISK_RULE_CATALOG_VERSION,
  isBlockedDesktopPressKeyToken,
  isBlockedDesktopWindowTitle,
  matchAndroidRisks,
  matchBrowserHostRisks,
  matchDesktopRisks,
  type AndroidRiskMatch,
  type BrowserRiskMatch,
  type DesktopRiskMatch,
} from './RiskRuleCatalog.js';

/**
 * Unified risk policy engine — Phase 2 of the single policy motor.
 *
 * Every control surface (desktop, browser, Android, tools) asks this engine
 * what posture applies for a sensitive category instead of holding its own
 * block list. Postures are data resolved through RiskPolicyPostureService,
 * so the operator can flip them at runtime from any surface.
 */

export const RISK_POLICY_ENGINE_VERSION = 'risk-policy-engine/v1' as const;

export type RiskPolicyPosture = 'blocked' | 'approval' | 'allowed';

export type RiskPolicyCategoryId =
  | 'shell-launcher'
  | 'terminal'
  | 'password-manager'
  | 'file-manager-outside-workspace'
  | 'banking-or-payment'
  | 'seed-phrase-or-wallet'
  | 'mfa-or-auth'
  | 'destructive-or-exfiltration'
  | 'credential-or-mfa-screen'
  | 'wallet-or-seed'
  | 'destructive-adb'
  | 'install-uninstall'
  | 'app-script-execution';

export type RiskPolicyDomain = 'desktop' | 'browser' | 'android';

export type RiskPolicyDecisionAction =
  | 'deny'
  | 'require_owner_approval'
  | 'allow'
  | 'allow_readonly';

export type RiskPolicyRequestOrigin = 'operator' | 'agent' | 'system';

export type RiskPolicyDecision = {
  engineVersion: typeof RISK_POLICY_ENGINE_VERSION;
  catalogVersion: typeof RISK_RULE_CATALOG_VERSION;
  category: RiskPolicyCategoryId;
  domain: RiskPolicyDomain;
  posture: RiskPolicyPosture;
  action: RiskPolicyDecisionAction;
  allowed: boolean;
  reason: string;
  matchedRisks: string[];
  origin: RiskPolicyRequestOrigin;
};

/** Categories whose protection cannot be relaxed by agent-originated requests. */
const CORE_PROTECTED_CATEGORIES = new Set<RiskPolicyCategoryId>([
  'destructive-or-exfiltration',
  'password-manager',
  'seed-phrase-or-wallet',
  'wallet-or-seed',
  'credential-or-mfa-screen',
]);

/** Factory posture: mirrors the pre-engine hard-block behavior exactly. */
export const DEFAULT_POSTURES: Record<RiskPolicyCategoryId, RiskPolicyPosture> = {
  'shell-launcher': 'blocked',
  terminal: 'blocked',
  'password-manager': 'blocked',
  'file-manager-outside-workspace': 'blocked',
  'banking-or-payment': 'blocked',
  'seed-phrase-or-wallet': 'blocked',
  'mfa-or-auth': 'blocked',
  'destructive-or-exfiltration': 'blocked',
  'credential-or-mfa-screen': 'blocked',
  'wallet-or-seed': 'blocked',
  'destructive-adb': 'blocked',
  'install-uninstall': 'blocked',
  'app-script-execution': 'approval',
};

export type RiskPolicyPostureSource = {
  getPosture(category: RiskPolicyCategoryId): RiskPolicyPosture;
};

/** Falls back to factory defaults when no posture source is provided. */
export const DEFAULT_POSTURE_SOURCE: RiskPolicyPostureSource = {
  getPosture: (category) => DEFAULT_POSTURES[category],
};

function actionForPosture(posture: RiskPolicyPosture, mutationRequested: boolean): RiskPolicyDecisionAction {
  if (posture === 'blocked') return 'deny';
  if (posture === 'approval') return 'require_owner_approval';
  return mutationRequested ? 'allow' : 'allow_readonly';
}

function resolvePosture(
  category: RiskPolicyCategoryId,
  origin: RiskPolicyRequestOrigin,
  source: RiskPolicyPostureSource,
): RiskPolicyPosture {
  const posture = source.getPosture(category);
  if (posture === 'blocked') return 'blocked';
  // Agent-originated requests never relax core protected categories.
  if (origin === 'agent' && CORE_PROTECTED_CATEGORIES.has(category)) {
    return 'blocked';
  }
  return posture;
}

function buildDecision(input: {
  category: RiskPolicyCategoryId;
  domain: RiskPolicyDomain;
  posture: RiskPolicyPosture;
  mutationRequested: boolean;
  origin: RiskPolicyRequestOrigin;
  matchedRisks: string[];
  reason: string;
}): RiskPolicyDecision {
  const action = actionForPosture(input.posture, input.mutationRequested);
  return {
    engineVersion: RISK_POLICY_ENGINE_VERSION,
    catalogVersion: RISK_RULE_CATALOG_VERSION,
    category: input.category,
    domain: input.domain,
    posture: input.posture,
    action,
    allowed: action === 'allow' || action === 'allow_readonly',
    reason: input.reason,
    matchedRisks: input.matchedRisks,
    origin: input.origin,
  };
}

/** Resolve the effective posture applied to a matched catalog rule. */
export function decideRiskPolicy(input: {
  category: RiskPolicyCategoryId;
  domain: RiskPolicyDomain;
  matchedRisks: string[];
  reason: string;
  mutationRequested: boolean;
  origin?: RiskPolicyRequestOrigin;
  postureSource?: RiskPolicyPostureSource;
}): RiskPolicyDecision {
  const origin: RiskPolicyRequestOrigin = input.origin || 'operator';
  const posture = resolvePosture(input.category, origin, input.postureSource || DEFAULT_POSTURE_SOURCE);
  return buildDecision({
    category: input.category,
    domain: input.domain,
    posture,
    mutationRequested: input.mutationRequested,
    origin,
    matchedRisks: input.matchedRisks,
    reason: input.reason,
  });
}

/** Map desktop catalog matches onto decisions, highest-severity first. */
export function decideDesktopRiskPolicy(input: {
  match: DesktopRiskMatch;
  mutationRequested: boolean;
  origin?: RiskPolicyRequestOrigin;
  postureSource?: RiskPolicyPostureSource;
}): RiskPolicyDecision | null {
  if (!input.match.matched) return null;
  const first = input.match.risks[0] as RiskPolicyCategoryId | undefined;
  if (!first) return null;
  return decideRiskPolicy({
    category: first,
    domain: 'desktop',
    matchedRisks: input.match.risks,
    reason: input.match.reason || 'Sensitive desktop target matched the unified risk catalog.',
    mutationRequested: input.mutationRequested,
    origin: input.origin,
    postureSource: input.postureSource,
  });
}

/** Map Android catalog matches onto decisions, highest-severity first. */
export function decideAndroidRiskPolicy(input: {
  match: AndroidRiskMatch;
  mutationRequested: boolean;
  origin?: RiskPolicyRequestOrigin;
  postureSource?: RiskPolicyPostureSource;
}): RiskPolicyDecision | null {
  if (!input.match.matched) return null;
  const first = input.match.risks[0] as RiskPolicyCategoryId | undefined;
  if (!first) return null;
  return decideRiskPolicy({
    category: first,
    domain: 'android',
    matchedRisks: input.match.risks,
    reason: input.match.reason || 'Sensitive Android target matched the unified risk catalog.',
    mutationRequested: input.mutationRequested,
    origin: input.origin,
    postureSource: input.postureSource,
  });
}

/** Map a browser host risk match onto a decision. */
export function decideBrowserRiskPolicy(input: {
  match: BrowserRiskMatch;
  hostname: string;
  mutationRequested: boolean;
  origin?: RiskPolicyRequestOrigin;
  postureSource?: RiskPolicyPostureSource;
}): RiskPolicyDecision {
  const posture = resolvePosture(
    'banking-or-payment',
    input.origin || 'operator',
    input.postureSource || DEFAULT_POSTURE_SOURCE,
  );
  return buildDecision({
    category: 'banking-or-payment',
    domain: 'browser',
    posture: input.match.sensitive ? posture : 'allowed',
    mutationRequested: input.mutationRequested,
    origin: input.origin || 'operator',
    matchedRisks: input.match.sensitive ? [input.hostname] : [],
    reason: input.match.sensitive
      ? (input.match.reason || `Sensitive site category detected for ${input.hostname}.`)
      : `Public HTTP target allowed: ${input.hostname}.`,
  });
}

/** Desktop automation token guards routed through the engine. */
export function decideDesktopAutomationPolicy(input: {
  windowTitle?: string | null;
  pressKeyPayload?: string | null;
  mutationRequested: boolean;
  origin?: RiskPolicyRequestOrigin;
  postureSource?: RiskPolicyPostureSource;
}): RiskPolicyDecision {
  const normalizedTitle = String(input.windowTitle || '').toLowerCase();
  if (isBlockedDesktopWindowTitle(normalizedTitle)) {
    return decideRiskPolicy({
      category: 'terminal',
      domain: 'desktop',
      matchedRisks: ['terminal'],
      reason: `Sensitive window or console cannot be targeted ("${input.windowTitle}").`,
      mutationRequested: input.mutationRequested,
      origin: input.origin,
      postureSource: input.postureSource,
    });
  }
  const normalizedPayload = String(input.pressKeyPayload || '').replaceAll(' ', '');
  if (isBlockedDesktopPressKeyToken(normalizedPayload)) {
    return decideRiskPolicy({
      category: 'shell-launcher',
      domain: 'desktop',
      matchedRisks: ['shell-launcher'],
      reason: 'Launcher/shell shortcut is not allowed.',
      mutationRequested: input.mutationRequested,
      origin: input.origin,
      postureSource: input.postureSource,
    });
  }
  return buildDecision({
    category: 'terminal',
    domain: 'desktop',
    posture: 'allowed',
    mutationRequested: input.mutationRequested,
    origin: input.origin || 'operator',
    matchedRisks: [],
    reason: 'The desktop automation action passed the central UI safety filter.',
  });
}

/** Convenience re-exports so surfaces can resolve matches and decide in one import. */
export {
  matchAndroidRisks,
  matchBrowserHostRisks,
  matchDesktopRisks,
};
