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
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zv-line/45 bg-zv-sunken/70 p-1 self-start"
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
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition-all duration-150 cursor-pointer',
                isActive
                  ? 'bg-zv-canvas text-zv-primary font-medium shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary',
              ].join(' ')}
            >
              <Icon name={tab.icon} size={13.5} aria-hidden={true} />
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
