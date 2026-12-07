/**
 * A group's sub-navigation.
 *
 * The group is a rail entry; its members are the panels that already exist.
 * Selecting a member is the same action a deep link performs, so the location
 * and the visible section never disagree.
 */

import React from 'react';
import { Icon, type SettingsExtraTab } from '@zavorth/ui';

import { settingsGroupSectionForTab, type SettingsGroupDefinition } from './settingsGroups';

export interface SettingsGroupPanelProps {
  readonly group: SettingsGroupDefinition;
  /** Localized group name, used as the sub-navigation's accessible label. */
  readonly label: string;
  /** The raw tab store value: a group, a member or an alias. */
  readonly activeSection: string | null;
  readonly tabs: readonly SettingsExtraTab[];
  readonly onSelectSection: (tabId: string) => void;
}

export const SettingsGroupPanel: React.FC<SettingsGroupPanelProps> = ({
  group,
  label,
  activeSection,
  tabs,
  onSelectSection,
}) => {
  const members = group.memberIds
    .map((id) => tabs.find((tab) => tab.id === id))
    .filter((tab): tab is SettingsExtraTab => tab !== undefined);

  if (members.length === 0) return null;

  const currentId = settingsGroupSectionForTab(group, activeSection);
  const current = members.find((tab) => tab.id === currentId) ?? members[0];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + offset + members.length) % members.length;
    onSelectSection(members[nextIndex].id);
  };

  return (
    <div className="flex flex-col gap-5" data-testid={`settings-group-${group.id}`}>
      <div
        role="tablist"
        aria-label={label}
        className="flex items-center gap-1 border-b border-zv-line/80 overflow-x-auto scrollbar-none pr-8"
      >
        {members.map((tab, index) => {
          const isActive = tab.id === current.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`settings-group-section-${tab.id}`}
              onClick={() => onSelectSection(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={[
                'relative inline-flex items-center gap-1.5 px-3 pb-2.5 pt-1 text-[12.5px] whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                isActive
                  ? 'text-zv-primary font-medium after:content-[""] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-zv-primary'
                  : 'text-zv-muted hover:text-zv-primary',
              ].join(' ')}
            >
              <Icon name={tab.icon} size={14} aria-hidden={true} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div key={current.id} className="min-w-0">
        {current.render()}
      </div>
    </div>
  );
};
