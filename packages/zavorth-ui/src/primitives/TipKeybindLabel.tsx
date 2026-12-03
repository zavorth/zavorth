import { useEffect, useState, type ReactElement } from 'react';
import { comboTokens, defaultActionRegistry } from '@zavorth/core';
import { KbdGroup } from './Kbd';

export interface TipKeybindLabelProps {
  readonly actionId: string;
  readonly comboIndex?: number | undefined;
}

/**
 * Dynamic keyboard shortcut badge resolving directly from the ActionRegistry.
 */
export function TipKeybindLabel({
  actionId,
  comboIndex = 0,
}: TipKeybindLabelProps): ReactElement | null {
  const [, setVersion] = useState(0);

  useEffect(() => {
    return defaultActionRegistry.subscribe(() => {
      setVersion((v) => v + 1);
    });
  }, []);

  const action = defaultActionRegistry.resolve(actionId);
  const combo = action?.activeCombos[comboIndex];
  if (!combo) {
    return null;
  }

  const tokens = comboTokens(combo);
  return <KbdGroup keys={tokens} />;
}
