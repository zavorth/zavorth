/**
 * useCanvasRuntimeController — React adapter over the headless
 * `CanvasRuntimeControllerCore`.
 *
 * Returns the flat, externally-injectable control object consumed by the
 * upcoming visual layer (toast, console drawer, motion presets). All state
 * transitions (bridge mirroring, console drawer flags, compile/stream
 * flags, one-click auto-heal) live in the pure core; this hook only mirrors
 * the core state into React and wires its lifecycle to the component.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasRuntimeControllerCore } from '../CanvasRuntimeControllerCore.js';
import type {
  CanvasRuntimeControllerOptions,
  CanvasRuntimeControllerState,
} from '../CanvasRuntimeControllerCore.js';
import type { AutoHealResult } from '../../../../domain/surface/canvas/application/services/RuntimeAutoHealService.js';
import type { CanvasRuntimeError } from '../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

export interface CanvasRuntimeController extends CanvasRuntimeControllerState {
  readonly toggleConsole: () => void;
  readonly clearConsole: () => void;
  readonly dismissError: () => void;
  readonly seedActiveError: (error: CanvasRuntimeError) => void;
  readonly setStreaming: (active: boolean) => void;
  readonly setCompiling: (active: boolean) => void;
  readonly triggerAutoHeal: () => Promise<AutoHealResult>;
}

export function useCanvasRuntimeController(
  options: CanvasRuntimeControllerOptions,
): CanvasRuntimeController {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // The core is stable per bridge instance: resubscribing on every render
  // would tear the bridge subscription apart mid-stream.
  const bridge = options.bridge;
  const core = useMemo(
    () => new CanvasRuntimeControllerCore({
      get bridge() {
        return optionsRef.current.bridge;
      },
      get provider() {
        return optionsRef.current.provider;
      },
      get outputLanguage() {
        return optionsRef.current.outputLanguage;
      },
      get getSourceCode() {
        return optionsRef.current.getSourceCode;
      },
      get getSourceLanguage() {
        return optionsRef.current.getSourceLanguage;
      },
      get codeHealer() {
        return optionsRef.current.codeHealer;
      },
      get applyHealedCode() {
        return optionsRef.current.applyHealedCode;
      },
      get getDocument() {
        return optionsRef.current.getDocument;
      },
      get applyHealedDocument() {
        return optionsRef.current.applyHealedDocument;
      },
      get localeStrings() {
        return optionsRef.current.localeStrings;
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bridge],
  );

  const [state, setState] = useState<CanvasRuntimeControllerState>(core.getState());

  useEffect(() => {
    const detach = core.subscribe(setState);
    const detachBridge = core.start();
    return () => {
      detachBridge();
      detach();
    };
  }, [core]);

  const toggleConsole = useCallback(() => core.toggleConsole(), [core]);
  const clearConsole = useCallback(() => core.clearConsole(), [core]);
  const dismissError = useCallback(() => core.dismissError(), [core]);
  const seedActiveError = useCallback(
    (error: CanvasRuntimeError) => core.seedActiveError(error),
    [core],
  );
  const setStreaming = useCallback(
    (active: boolean) => core.setStreaming(active),
    [core],
  );
  const setCompiling = useCallback(
    (active: boolean) => core.setCompiling(active),
    [core],
  );
  const triggerAutoHeal = useCallback(() => core.triggerAutoHeal(), [core]);

  return useMemo(
    () => ({
      ...state,
      toggleConsole,
      clearConsole,
      dismissError,
      seedActiveError,
      setStreaming,
      setCompiling,
      triggerAutoHeal,
    }),
    [
      state,
      toggleConsole,
      clearConsole,
      dismissError,
      seedActiveError,
      setStreaming,
      setCompiling,
      triggerAutoHeal,
    ],
  );
}
