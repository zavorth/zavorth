import { loadZavorthYaml } from './zavorthYaml.js';

/**
 * Switches for scoreboard-driven model routing.
 *
 * The performance ledger is always recorded, but reading it to steer model
 * choice is strictly opt-in: every switch ships disabled and can only be
 * enabled by the user (or by the agent on the user's behalf) through the
 * normal configuration surface. No switch is implied by any default.
 */
export interface IntelligenceRoutingPolicySettings {
  readonly tieBreakEnabled: boolean;
  readonly fallbackOrderEnabled: boolean;
  readonly autoSelectEnabled: boolean;
  readonly minSamples: number;
  readonly recencyDays: number;
  readonly securityIssueRateLimit: number;
}

export const INTELLIGENCE_ROUTING_POLICY_DEFAULTS: IntelligenceRoutingPolicySettings = {
  tieBreakEnabled: false,
  fallbackOrderEnabled: false,
  autoSelectEnabled: false,
  minSamples: 20,
  recencyDays: 30,
  securityIssueRateLimit: 0.2,
};

function positiveOrDefault(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function ratioOrDefault(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export function loadIntelligenceRoutingPolicySettings(
  projectRoot?: string,
): IntelligenceRoutingPolicySettings {
  const section = loadZavorthYaml(projectRoot).intelligence?.routingPolicy;
  if (!section) {
    return { ...INTELLIGENCE_ROUTING_POLICY_DEFAULTS };
  }
  return {
    tieBreakEnabled: section.tieBreakEnabled === true,
    fallbackOrderEnabled: section.fallbackOrderEnabled === true,
    autoSelectEnabled: section.autoSelectEnabled === true,
    minSamples: positiveOrDefault(section.minSamples, INTELLIGENCE_ROUTING_POLICY_DEFAULTS.minSamples),
    recencyDays: positiveOrDefault(section.recencyDays, INTELLIGENCE_ROUTING_POLICY_DEFAULTS.recencyDays),
    securityIssueRateLimit: ratioOrDefault(
      section.securityIssueRateLimit,
      INTELLIGENCE_ROUTING_POLICY_DEFAULTS.securityIssueRateLimit,
    ),
  };
}

export function intelligenceRoutingPolicyIsInert(
  settings: IntelligenceRoutingPolicySettings = INTELLIGENCE_ROUTING_POLICY_DEFAULTS,
): boolean {
  return !settings.tieBreakEnabled && !settings.fallbackOrderEnabled && !settings.autoSelectEnabled;
}

export function summarizeIntelligenceRoutingPolicy(
  settings: IntelligenceRoutingPolicySettings = loadIntelligenceRoutingPolicySettings(),
): string {
  if (intelligenceRoutingPolicyIsInert(settings)) {
    return 'Scoreboard model routing is inert: all switches are disabled (ledger keeps recording).';
  }
  const active: string[] = [];
  if (settings.tieBreakEnabled) active.push('tie-break');
  if (settings.fallbackOrderEnabled) active.push('fallback order');
  if (settings.autoSelectEnabled) active.push('auto-select');
  return `Scoreboard model routing active for ${active.join(', ')} ` +
    `(min ${settings.minSamples} samples, last ${settings.recencyDays} days, ` +
    `security issue limit ${(settings.securityIssueRateLimit * 100).toFixed(0)}%).`;
}
