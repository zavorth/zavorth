/**
 * Shared multi-audience workspace profiles.
 *
 * Keeps a single underlying agent runtime while adapting default UI density
 * (simple vs. advanced), tool exposure presets, and starter skills across
 * everyday users, engineers, founders, designers, marketers, researchers,
 * and public policy advisors.
 */

export const WORKSPACE_AUDIENCE_PROFILE_IDS = [
  'everyday',
  'developer',
  'founder',
  'designer',
  'marketer',
  'researcher',
  'politician',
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
    id: 'everyday',
    label: 'Everyday',
    summary: 'Clean assistant workspace for daily writing, voice, schedules, and personal help.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'files', 'voice', 'schedule', 'memory'],
    suggestedSkills: ['action-item-extraction', 'deep-research'],
  },
  {
    id: 'developer',
    label: 'Software Dev',
    summary: 'Full engineering cockpit with IDE, terminal, worktrees, MCP studio, and plugin kernel.',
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
    id: 'founder',
    label: 'Founder / Exec',
    summary: 'Focused operating briefs, parallel delegation, channels, and decision tracking.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'voice', 'schedule', 'delegation', 'memory'],
    suggestedSkills: ['action-item-extraction', 'operational-control'],
  },
  {
    id: 'designer',
    label: 'Designer',
    summary: 'Visual critique, browser inspection, creative assets, and clean distraction-free canvas.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'vision', 'voice', 'memory'],
    suggestedSkills: ['avatar-studio', 'frontend-design'],
  },
  {
    id: 'marketer',
    label: 'Marketer',
    summary: 'Campaign synthesis, web scouting, social channel bridges, and scheduled publishing.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'vision', 'voice', 'schedule', 'memory'],
    suggestedSkills: ['channel-send-operations', 'deep-research'],
  },
  {
    id: 'researcher',
    label: 'Researcher',
    summary: 'Deep synthesis, structured citations, long-term memory recall, and parallel scouts.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'daily-ops',
    copyTone: 'plain',
    enabledToolsets: ['web', 'browser', 'files', 'vision', 'delegation', 'memory'],
    suggestedSkills: ['deep-research', 'action-item-extraction'],
  },
  {
    id: 'politician',
    label: 'Policy / Public Affairs',
    summary: 'Conservative approval posture for speeches, stakeholder briefs, and media monitoring.',
    defaultInterfaceMode: 'simple',
    toolExposurePreset: 'safe',
    copyTone: 'plain',
    enabledToolsets: ['web', 'files', 'voice', 'schedule', 'memory'],
    suggestedSkills: ['action-item-extraction', 'operational-control'],
  },
] as const;

const PROFILE_MAP = new Map<WorkspaceAudienceProfileId, WorkspaceAudienceProfile>(
  WORKSPACE_AUDIENCE_PROFILES.map((profile) => [profile.id, profile]),
);

/** Parses an arbitrary value into a known audience profile identifier, or `null` if unrecognized. */
export function parseWorkspaceAudienceProfileId(
  raw: unknown,
): WorkspaceAudienceProfileId | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase() as WorkspaceAudienceProfileId;
  return PROFILE_MAP.has(normalized) ? normalized : null;
}

/** Resolves a full audience profile contract, defaulting to `'everyday'` when omitted or unknown. */
export function resolveWorkspaceAudienceProfile(
  rawId?: string | null,
): WorkspaceAudienceProfile {
  const parsed = parseWorkspaceAudienceProfileId(rawId);
  if (parsed) {
    return PROFILE_MAP.get(parsed)!;
  }
  return PROFILE_MAP.get('everyday')!;
}

/** Returns `true` when the given toolset key should be enabled by default for an audience profile. */
export function isToolsetRecommendedForAudience(
  profileId: WorkspaceAudienceProfileId,
  toolsetKey: string,
): boolean {
  const profile = PROFILE_MAP.get(profileId);
  if (!profile) return true;
  return profile.enabledToolsets.includes(toolsetKey as WorkspaceToolsetKey);
}
