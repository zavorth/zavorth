/**
 * Canonical workspace audience profiles synchronized 1:1 with the core
 * onboarding experience profiles (`personal`, `creator`, `developer`,
 * `business`, `power`). Keeps a single agnostic agent runtime while adapting
 * default UI density (`simple` vs `advanced`), tool exposure presets, and
 * starter capabilities across distinct human workflows.
 */

export const WORKSPACE_AUDIENCE_PROFILE_IDS = [
  'personal',
  'creator',
  'developer',
  'business',
  'power',
] as const;

export type WorkspaceAudienceProfileId = (typeof WORKSPACE_AUDIENCE_PROFILE_IDS)[number];

export type AudienceInterfaceMode = 'simple' | 'advanced';
export type AudienceToolExposurePreset = 'safe' | 'daily-ops' | 'full';
export type AudienceCopyTone = 'plain' | 'technical';
export type WorkspaceToolsetKey =
  | 'web'
  | 'browser'
  | 'terminal'
  | 'files'
  | 'vision'
  | 'voice'
  | 'schedule'
  | 'delegation'
  | 'memory';

export interface WorkspaceAudienceProfile {
  readonly id: WorkspaceAudienceProfileId;
  readonly label: string;
  readonly summary: string;
  readonly defaultInterfaceMode: AudienceInterfaceMode;
  readonly toolExposurePreset: AudienceToolExposurePreset;
  readonly copyTone: AudienceCopyTone;
  readonly enabledToolsets: readonly WorkspaceToolsetKey[];
  readonly suggestedSkills: readonly string[];
}

export const WORKSPACE_AUDIENCE_PROFILES: readonly WorkspaceAudienceProfile[] = [
  {
    id: 'personal',
    label: 'Personal Workspace',
    summary: 'Clean everyday assistant for writing, files, reminders, voice, and daily routines.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'files', 'voice', 'schedule', 'memory'],
    suggestedSkills: ['action-item-extraction', 'deep-research'],
  },
  {
    id: 'creator',
    label: 'Creator Studio',
    summary: 'Visual design, content writing, marketing campaigns, browser scouting, and media creation.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'vision', 'voice', 'schedule', 'memory'],
    suggestedSkills: ['avatar-studio', 'frontend-design', 'deep-research'],
  },
  {
    id: 'developer',
    label: 'Developer Workspace',
    summary: 'Full engineering workspace with IDE, terminal, worktrees, MCP studio, and plugin kernel.',
    defaultInterfaceMode: 'advanced',
    toolExposurePreset: 'full',
    copyTone: 'technical',
    enabledToolsets: [
      'web',
      'browser',
      'terminal',
      'files',
      'vision',
      'voice',
      'schedule',
      'delegation',
      'memory',
    ],
    suggestedSkills: ['code-wiki-generation', 'api-integration-diagnostics'],
  },
  {
    id: 'business',
    label: 'Business Operations',
    summary: 'Governed operations, founder briefs, approvals, receipts, schedules, and team channels.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'voice', 'schedule', 'delegation', 'memory'],
    suggestedSkills: ['action-item-extraction', 'operational-control'],
  },
  {
    id: 'power',
    label: 'Power User',
    summary: 'Deep multi-agent orchestration, research synthesis, channels, and full runtime controls.',
    defaultInterfaceMode: 'advanced',
    toolExposurePreset: 'full',
    copyTone: 'technical',
    enabledToolsets: [
      'web',
      'browser',
      'terminal',
      'files',
      'vision',
      'voice',
      'schedule',
      'delegation',
      'memory',
    ],
    suggestedSkills: ['deep-research', 'operational-control'],
  },
] as const;

const PROFILE_MAP = new Map<WorkspaceAudienceProfileId, WorkspaceAudienceProfile>(
  WORKSPACE_AUDIENCE_PROFILES.map((profile) => [profile.id, profile]),
);

const LEGACY_PROFILE_ALIASES: Readonly<Record<string, WorkspaceAudienceProfileId>> = {
  everyday: 'personal',
  designer: 'creator',
  marketer: 'creator',
  founder: 'business',
  researcher: 'power',
};

/** Parses a canonical profile ID (or legacy migration alias), or returns `null` if unknown. */
export function parseWorkspaceAudienceProfileId(
  raw: unknown,
): WorkspaceAudienceProfileId | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  const alias = LEGACY_PROFILE_ALIASES[normalized];
  if (alias) return alias;
  return PROFILE_MAP.has(normalized as WorkspaceAudienceProfileId)
    ? (normalized as WorkspaceAudienceProfileId)
    : null;
}

/** Resolves a canonical profile contract, defaulting to `'personal'` when omitted or unknown. */
export function resolveWorkspaceAudienceProfile(
  rawId?: string | null,
): WorkspaceAudienceProfile {
  const parsed = parseWorkspaceAudienceProfileId(rawId);
  if (parsed) {
    return PROFILE_MAP.get(parsed)!;
  }
  return PROFILE_MAP.get('personal')!;
}

/** Returns `true` when the given toolset key should be enabled by default for a profile. */
export function isToolsetRecommendedForAudience(
  profileId: WorkspaceAudienceProfileId,
  toolsetKey: string,
): boolean {
  const profile = PROFILE_MAP.get(profileId);
  if (!profile) return true;
  return profile.enabledToolsets.includes(toolsetKey as WorkspaceToolsetKey);
}
