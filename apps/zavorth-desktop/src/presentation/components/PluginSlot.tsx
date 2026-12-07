import React from 'react';
import { useStore } from '@nanostores/react';
import { $pluginSlots, type ZavorthPluginSlotName } from '@/core/plugins/PluginSlotRegistry';

export interface PluginSlotProps {
  readonly name: ZavorthPluginSlotName;
}

export const PluginSlot: React.FC<PluginSlotProps> = ({ name }) => {
  const slots = useStore($pluginSlots);
  const matching = slots.filter((entry) => entry.slot === name);
  if (matching.length === 0) return null;
  return (
    <>
      {matching.map((entry) => (
        <React.Fragment key={entry.id}>{entry.render()}</React.Fragment>
      ))}
    </>
  );
};
