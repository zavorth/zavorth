import { useEffect } from 'react';
import {
  actionAllowedInInput,
  comboFromEvent,
  defaultActionRegistry,
  isEditableTarget,
  type RegisteredAction,
} from '@zavorth/core';

export interface UseKeybindingOptions {
  readonly enabled?: boolean | undefined;
  readonly target?: HTMLElement | Window | undefined;
}

function isEnterActivationTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('button, a[href], summary, [role="button"], [role="link"]') !== null;
}

/**
 * Hook that registers active keyboard listener and dispatches hotkeys
 * to the centralized ActionRegistry.
 */
export function useKeybinding(
  handlers?: Record<string, (context?: unknown) => Promise<void> | void>,
  options?: UseKeybindingOptions
): void {
  // Bind handlers into the registry whenever provided
  useEffect(() => {
    if (!handlers) return;
    for (const [id, handler] of Object.entries(handlers)) {
      if (defaultActionRegistry.resolve(id)) {
        defaultActionRegistry.bindHandler(id, handler);
      }
    }
  }, [handlers]);

  useEffect(() => {
    if (options?.enabled === false) return;

    const handleKeyDown = (event: Event): void => {
      const e = event as KeyboardEvent;
      if (e.defaultPrevented) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (combo === 'enter' && isEnterActivationTarget(e.target)) return;

      const action = defaultActionRegistry.findByCombo(combo);
      if (!action || !action.handler) return;

      // Check text-entry focus restriction
      if (isEditableTarget(e.target) && !actionAllowedInInput(action.id, combo)) {
        return;
      }

      // Execute action
      e.preventDefault();
      e.stopPropagation();
      void defaultActionRegistry.execute(action.id);
    };

    const targetEl = options?.target ?? (typeof window !== 'undefined' ? window : null);
    if (!targetEl) return;

    targetEl.addEventListener('keydown', handleKeyDown as EventListener);
    return () => {
      targetEl.removeEventListener('keydown', handleKeyDown as EventListener);
    };
  }, [options?.enabled, options?.target]);
}

/**
 * Hook to resolve and imperatively execute a registered action.
 */
export function useAction(id: string): {
  readonly action: RegisteredAction | undefined;
  readonly execute: (context?: unknown) => Promise<void>;
} {
  const action = defaultActionRegistry.resolve(id);
  const execute = async (context?: unknown): Promise<void> => {
    await defaultActionRegistry.execute(id, context);
  };

  return { action, execute };
}
