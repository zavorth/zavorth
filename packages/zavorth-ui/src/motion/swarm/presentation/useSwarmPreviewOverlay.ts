import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { SwarmOverlayEngine } from '../infrastructure/SwarmOverlayEngine';
import type { SwarmAgentDescriptor } from '../domain/SwarmMotionTypes';

export interface UseSwarmPreviewOverlayOptions {
  readonly viewportRef: RefObject<HTMLElement | null>;
  readonly observeTargetRef?: RefObject<HTMLElement | null>;
  readonly agents: readonly SwarmAgentDescriptor[];
  readonly enabled?: boolean;
  readonly reducedMotion?: boolean;
}

/**
 * Connects a real MutationObserver-driven SwarmOverlayEngine to any preview viewport.
 */
export function useSwarmPreviewOverlay({
  viewportRef,
  observeTargetRef,
  agents,
  enabled = true,
  reducedMotion = false,
}: UseSwarmPreviewOverlayOptions): RefObject<SwarmOverlayEngine | null> {
  const engineRef = useRef<SwarmOverlayEngine | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!enabled || !viewport || agents.length === 0) {
      engineRef.current?.destroy();
      engineRef.current = null;
      return;
    }

    const engine = new SwarmOverlayEngine(viewport, {
      agents,
      reducedMotion,
    });
    engineRef.current = engine;

    const target = observeTargetRef?.current ?? viewport;
    const detach = engine.attachMutationObserver(target);

    return () => {
      detach();
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [viewportRef, observeTargetRef, agents, enabled, reducedMotion]);

  return engineRef;
}
