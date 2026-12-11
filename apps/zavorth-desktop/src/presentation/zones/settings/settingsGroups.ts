/**
 * The six Settings groups, expressed as membership over the panels that
 * already exist.
 *
 * A group is navigation, never a new panel: every member and every alias is an
 * existing `DesktopSettingsTabId`, so a deep link to any old panel still
 * resolves. Aliases are panels that render inside another panel (a provider
 * subview, an advanced section); they map to the member that owns them.
 */

import type { DesktopSettingsTabId } from '@/core/settings/SettingsBus';

export type SettingsGroupId = 'models' | 'connections-group' | 'privacy' | 'advanced';

export interface SettingsGroupDefinition {
  readonly id: SettingsGroupId;
  /** Panels that appear in the group's own sub-navigation. */
  readonly memberIds: readonly DesktopSettingsTabId[];
  /** Deep-link targets that resolve to a member without a section of their own. */
  readonly aliasMemberIds: Readonly<Record<string, DesktopSettingsTabId>>;
  readonly defaultMemberId: DesktopSettingsTabId;
}

export const SETTINGS_GROUPS: readonly SettingsGroupDefinition[] = [
  {
    id: 'models',
    memberIds: ['providers', 'model', 'usage'],
    aliasMemberIds: {
      endpoints: 'providers',
      'local-models': 'providers',
    },
    defaultMemberId: 'providers',
  },
  {
    id: 'connections-group',
    memberIds: ['gateway', 'machines', 'connections', 'voice', 'browser', 'notifications'],
    aliasMemberIds: {},
    defaultMemberId: 'gateway',
  },
  {
    id: 'privacy',
    memberIds: ['safety', 'grants', 'value-hub', 'vault', 'memory', 'sessions'],
    aliasMemberIds: {},
    defaultMemberId: 'safety',
  },
  {
    id: 'advanced',
    memberIds: ['advanced', 'instructions', 'chat', 'workspace', 'artifacts', 'shortcuts', 'haptics'],
    aliasMemberIds: {
      execution: 'advanced',
      'terminal-backend': 'advanced',
      'computer-use': 'advanced',
      toolset: 'advanced',
      plugins: 'advanced',
      pet: 'advanced',
    },
    defaultMemberId: 'advanced',
  },
];

const GROUP_BY_MEMBER = new Map<string, SettingsGroupId>();
for (const group of SETTINGS_GROUPS) {
  for (const memberId of group.memberIds) {
    GROUP_BY_MEMBER.set(memberId, group.id);
  }
  for (const aliasId of Object.keys(group.aliasMemberIds)) {
    GROUP_BY_MEMBER.set(aliasId, group.id);
  }
}

/** The group a panel belongs to, or null for the shared panels. */
export function settingsGroupForTab(tab: string): SettingsGroupId | null {
  return GROUP_BY_MEMBER.get(tab) ?? null;
}

/** The group definition by id. */
export function settingsGroupDefinition(groupId: SettingsGroupId): SettingsGroupDefinition {
  const definition = SETTINGS_GROUPS.find((group) => group.id === groupId);
  if (!definition) {
    throw new Error(`Unknown settings group: ${groupId}`);
  }
  return definition;
}

/**
 * The member a group should render for a tab.
 *
 * A group id, a member id and an alias all resolve here, so the sub-navigation
 * and the visible section never disagree about what is selected.
 */
export function settingsGroupSectionForTab(
  group: SettingsGroupDefinition,
  tab: string | null,
): DesktopSettingsTabId {
  if (tab) {
    if (group.memberIds.includes(tab as DesktopSettingsTabId)) {
      return tab as DesktopSettingsTabId;
    }
    const aliased = group.aliasMemberIds[tab];
    if (aliased) return aliased;
  }
  return group.defaultMemberId;
}
