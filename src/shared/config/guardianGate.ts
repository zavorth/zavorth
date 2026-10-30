import { loadZavorthYaml } from './zavorthYaml.js';

/**
 * Switches for the asynchronous architectural guardian.
 *
 * Both behaviours ship disabled: inspecting completed runs and injecting
 * correction guidance into the next turn are strictly opt-in and can only be
 * enabled by the user (or by the agent on the user's behalf).
 */
export interface GuardianSettings {
  readonly inspectEnabled: boolean;
  readonly injectEnabled: boolean;
  readonly scorecardCooldownHours: number;
  readonly findingTtlHours: number;
  readonly maxFindings: number;
}

export const GUARDIAN_DEFAULTS: GuardianSettings = {
  inspectEnabled: false,
  injectEnabled: false,
  scorecardCooldownHours: 6,
  findingTtlHours: 24,
  maxFindings: 5,
};

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function loadGuardianSettings(projectRoot?: string): GuardianSettings {
  const section = loadZavorthYaml(projectRoot).guardian;
  if (!section) {
    return { ...GUARDIAN_DEFAULTS };
  }
  return {
    inspectEnabled: section.inspectEnabled === true,
    injectEnabled: section.injectEnabled === true,
    scorecardCooldownHours: positiveInt(section.scorecardCooldownHours, GUARDIAN_DEFAULTS.scorecardCooldownHours),
    findingTtlHours: positiveInt(section.findingTtlHours, GUARDIAN_DEFAULTS.findingTtlHours),
    maxFindings: positiveInt(section.maxFindings, GUARDIAN_DEFAULTS.maxFindings),
  };
}

export function guardianIsInert(settings: GuardianSettings = GUARDIAN_DEFAULTS): boolean {
  return !settings.inspectEnabled && !settings.injectEnabled;
}

export function summarizeGuardianSettings(settings: GuardianSettings = loadGuardianSettings()): string {
  if (guardianIsInert(settings)) {
    return 'Architectural guardian is inert: inspection and next-turn injection are both disabled.';
  }
  const active: string[] = [];
  if (settings.inspectEnabled) active.push('run inspection');
  if (settings.injectEnabled) active.push('next-turn guidance');
  return `Architectural guardian active for ${active.join(' and ')} ` +
    `(scorecard every ${settings.scorecardCooldownHours}h, findings live ${settings.findingTtlHours}h, ` +
    `max ${settings.maxFindings} queued).`;
}
