import { loadZavorthYaml } from './zavorthYaml.js';

/**
 * Switches for the decision causality timeline.
 *
 * Recording decisions with their premises is plain memory capture: it writes
 * to the knowledge graph and changes no behaviour, so it ships enabled.
 * Invalidation notices reach the user only when explicitly enabled.
 */
export interface CausalitySettings {
  readonly recordEnabled: boolean;
  readonly notifyEnabled: boolean;
  readonly minRiskLevel: 'low' | 'medium' | 'high';
  readonly noticeTtlHours: number;
  readonly maxNotices: number;
}

export const CAUSALITY_DEFAULTS: CausalitySettings = {
  recordEnabled: true,
  notifyEnabled: false,
  minRiskLevel: 'medium',
  noticeTtlHours: 24,
  maxNotices: 5,
};

const RISK_ORDER: readonly CausalitySettings['minRiskLevel'][] = ['low', 'medium', 'high'];

function pickRisk(value: unknown, fallback: CausalitySettings['minRiskLevel']): CausalitySettings['minRiskLevel'] {
  return typeof value === 'string' && (RISK_ORDER as readonly string[]).includes(value)
    ? value as CausalitySettings['minRiskLevel']
    : fallback;
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export function loadCausalitySettings(projectRoot?: string): CausalitySettings {
  const section = loadZavorthYaml(projectRoot).causality;
  if (!section) {
    return { ...CAUSALITY_DEFAULTS };
  }
  return {
    recordEnabled: section.recordEnabled !== false,
    notifyEnabled: section.notifyEnabled === true,
    minRiskLevel: pickRisk(section.minRiskLevel, CAUSALITY_DEFAULTS.minRiskLevel),
    noticeTtlHours: positiveInt(section.noticeTtlHours, CAUSALITY_DEFAULTS.noticeTtlHours),
    maxNotices: positiveInt(section.maxNotices, CAUSALITY_DEFAULTS.maxNotices),
  };
}

export function causalityIsInert(settings: CausalitySettings = CAUSALITY_DEFAULTS): boolean {
  return !settings.recordEnabled && !settings.notifyEnabled;
}

export function summarizeCausalitySettings(settings: CausalitySettings = loadCausalitySettings()): string {
  const active: string[] = [];
  if (settings.recordEnabled) active.push(`decision recording (risk >= ${settings.minRiskLevel})`);
  if (settings.notifyEnabled) active.push('invalidation notices');
  if (active.length === 0) {
    return 'Decision causality is inert: recording and notices are both disabled.';
  }
  return `Decision causality active for ${active.join(' and ')} ` +
    `(notices live ${settings.noticeTtlHours}h, max ${settings.maxNotices} queued).`;
}
