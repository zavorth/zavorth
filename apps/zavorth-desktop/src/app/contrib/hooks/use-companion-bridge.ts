import { useEffect, useRef } from 'react';
import { isAuxiliaryWindow } from '@/store/windows';

export interface CompanionBridgeParams {
  /**
   * The main composer's submit path (`usePromptActions().submitText`) —
   * companion prompts ride the exact same send machinery, activating the
   * central agent orchestrator and reflecting live states across all surfaces.
   */
  readonly submitText: (text: string) => Promise<unknown> | unknown;
}

/**
 * Bridges the Sovereign Floating Companion Surface (`Alt+Space`) into the primary
 * window's execution engine.
 *
 * Primary window only: a secondary session window must not claim the companion
 * capture channel, preventing duplicated turn dispatching.
 */
export function useCompanionBridge({ submitText }: CompanionBridgeParams): void {
  const submitTextRef = useRef(submitText);
  submitTextRef.current = submitText;

  useEffect(() => {
    if (isAuxiliaryWindow()) return;

    const companion = window.zavorthDesktop?.companion;
    if (!companion?.onAction) return;

    const unsubscribe = companion.onAction((payload) => {
      const prompt = payload.prompt?.trim();
      if (!prompt) return;

      void submitTextRef.current(prompt);
    });

    return () => {
      unsubscribe();
    };
  }, []);
}
