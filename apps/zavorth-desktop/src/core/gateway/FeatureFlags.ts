import { rendererLogger } from '../logging/rendererLogger.js';
// Feature Flags
// Controls gradual rollout of real gateway functionality.

export type FeatureFlag =
  | 'FEAT_REAL_BOTS'
  | 'FEAT_REAL_SESSIONS'
  | 'FEAT_REAL_CHAT'
  | 'FEAT_REAL_MCP'
  | 'FEAT_REAL_APPROVALS';

const DEFAULT_FLAGS: Record<FeatureFlag, boolean> = {
  FEAT_REAL_BOTS: true,
  FEAT_REAL_SESSIONS: true,
  FEAT_REAL_CHAT: true,
  FEAT_REAL_MCP: true,
  FEAT_REAL_APPROVALS: true,
};

let flags = { ...DEFAULT_FLAGS };

// Initialize from localStorage if available (overrides defaults)
if (typeof window !== 'undefined') {
  try {
    const stored = localStorage.getItem('zavorth:feature-flags');
    if (stored) {
      flags = { ...DEFAULT_FLAGS, ...JSON.parse(stored) };
    }
  } catch (error) { rendererLogger.debug('Ignore parse errors', error); }
}

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  return flags[flag] ?? false;
}

export function setFeatureFlag(flag: FeatureFlag, enabled: boolean): void {
  flags[flag] = enabled;
  if (typeof window !== 'undefined') {
    localStorage.setItem('zavorth:feature-flags', JSON.stringify(flags));
  }
}

export function getAllFeatureFlags(): Record<FeatureFlag, boolean> {
  return { ...flags };
}

export function resetFeatureFlags(): void {
  flags = { ...DEFAULT_FLAGS };
  if (typeof window !== 'undefined') {
    localStorage.removeItem('zavorth:feature-flags');
  }
}

// Debug helpers
export function enableAllFeatures(): void {
  for (const flag of Object.keys(flags) as FeatureFlag[]) {
    setFeatureFlag(flag, true);
  }
}

export function disableAllFeatures(): void {
  for (const flag of Object.keys(flags) as FeatureFlag[]) {
    setFeatureFlag(flag, false);
  }
}