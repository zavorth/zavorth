/**
 * CanvasRuntimeControllerCore — headless runtime-feedback state machine for
 * the Studio workspace and the canvas panel.
 *
 * Owns: the current structured runtime error, the console/egress entry
 * stream (mirrored from the telemetry bridge), console drawer flags, the
 * auto-heal state (`isHealing`), and compile/stream flags. Pure TypeScript
 * with an explicit subscribe/notify contract — fully unit-testable under a
 * node environment with no DOM.
 *
 * The React adapter is `useCanvasRuntimeController`. NO visual concerns live
 * here; the externally-injected UX layer (toast, console drawer, motion) is
 * a pure consumer of this contract.
 */

import type {
  CanvasRuntimeTelemetryEntry,
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import {
  requestRuntimeAutoHeal,
  type RuntimeAutoHealInput,
  type AutoHealResult,
} from '../application/services/RuntimeAutoHealService.js';
import type { ICanvasGenerationProviderPort } from '../domain/ICanvasGenerationProviderPort.js';
import type { CanvasDocument } from '../domain/CanvasNodeSchemas.js';
import type { CanvasLocaleStrings } from './localeStrings.js';

/**
 * Structural handle over the telemetry bridge consumed by the controller.
 * `setActiveError` is optional so a controller can be tested with a leaner
 * in-memory fake.
 */
export interface CanvasRuntimeBridgeHandle {
  subscribe: (listener: (entry: CanvasRuntimeTelemetryEntry) => void) => () => void;
  getEntries: () => readonly CanvasRuntimeTelemetryEntry[];
  getActiveError: () => CanvasRuntimeError | null;
  clear: () => void;
  clearActiveError: () => void;
  setActiveError?: (error: CanvasRuntimeError) => void;
}

export interface CanvasRuntimeControllerOptions {
  /** Telemetry bridge to mirror. May be null → controller stays inert. */
  bridge: CanvasRuntimeBridgeHandle | null;
  /** Generation provider used by the auto-heal flow. May be null → heal disabled. */
  provider: ICanvasGenerationProviderPort | null;
  /** Active UI language (BCP-47) passed to the heal prompt verbatim. */
  outputLanguage: string;
  /** Getter for the current editable source (panel mode). */
  getSourceCode?: () => string | undefined;
  /** Getter for the current canvas document (document mode). */
  getDocument?: () => CanvasDocument | undefined;
  /** Sink for a healed document (auto-heal success in document mode). */
  applyHealedDocument?: (document: CanvasDocument) => void;
  /** Resolved locale for the whole runtime-feedback surface. */
  localeStrings: CanvasLocaleStrings;
}

export interface CanvasRuntimeControllerState {
  activeRuntimeError: CanvasRuntimeError | null;
  consoleEntries: readonly CanvasConsoleEntry[];
  isConsoleOpen: boolean;
  isHealing: boolean;
  isStreaming: boolean;
  isCompiling: boolean;
  healAttemptMessage: string | null;
}

const INITIAL_STATE: CanvasRuntimeControllerState = {
  activeRuntimeError: null,
  consoleEntries: [],
  isConsoleOpen: false,
  isHealing: false,
  isStreaming: false,
  isCompiling: false,
  healAttemptMessage: null,
};

type ControllerListener = (state: CanvasRuntimeControllerState) => void;

export class CanvasRuntimeControllerCore {
  private state: CanvasRuntimeControllerState = { ...INITIAL_STATE };
  private readonly listeners = new Set<ControllerListener>();
  private unsubscribeBridge: (() => void) | null = null;

  constructor(private readonly options: CanvasRuntimeControllerOptions) {}

  /** Wire the telemetry bridge subscription. Returns a disposer. */
  public start(): () => void {
    this.stop();
    const bridge = this.options.bridge;
    if (!bridge) return () => undefined;
    this.unsubscribeBridge = bridge.subscribe((entry: CanvasRuntimeTelemetryEntry) => {
      this.mirrorEntry(entry);
    });
    return () => this.stop();
  }

  /** Detach the current bridge subscription (idempotent). */
  public stop(): void {
    if (this.unsubscribeBridge) {
      this.unsubscribeBridge();
      this.unsubscribeBridge = null;
    }
  }

  public isConsoleEntry(entry: CanvasRuntimeTelemetryEntry): entry is CanvasConsoleEntry {
    return 'level' in entry;
  }

  public getState(): Readonly<CanvasRuntimeControllerState> {
    return this.state;
  }

  public subscribe(listener: ControllerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public toggleConsole(): void {
    this.patch({ isConsoleOpen: !this.state.isConsoleOpen });
  }

  public clearConsole(): void {
    this.options.bridge?.clear();
    this.patch({ consoleEntries: [] });
  }

  public dismissError(): void {
    this.options.bridge?.clearActiveError();
    this.patch({ activeRuntimeError: null, healAttemptMessage: null });
  }

  /**
   * Seed a synthetic active error (e.g. diagnostic-node retry) so
   * `triggerAutoHeal` has a target even when the failure did not arrive
   * through the telemetry bridge.
   */
  public seedActiveError(error: CanvasRuntimeError): void {
    this.options.bridge?.setActiveError?.(error);
    this.patch({ activeRuntimeError: error });
  }

  public setStreaming(active: boolean): void {
    if (this.state.isStreaming === active) return;
    this.patch({ isStreaming: active });
  }

  public setCompiling(active: boolean): void {
    if (this.state.isCompiling === active) return;
    this.patch({ isCompiling: active });
  }

  /**
   * One-click auto-heal: packages the active error + console tail + current
   * artifact + outputLanguage, invokes the provider port, applies the healed
   * document on success and clears the active error. Never throws.
   */
  public async triggerAutoHeal(): Promise<AutoHealResult> {
    if (this.state.isHealing) {
      return { status: 'failed', message: 'heal already in progress' };
    }
    const error = this.state.activeRuntimeError;
    if (!error) {
      return { status: 'failed', message: 'no active runtime error' };
    }
    this.patch({ isHealing: true, healAttemptMessage: null });
    try {
      const currentDocument = this.options.getDocument?.();
      const input: RuntimeAutoHealInput = {
        error,
        consoleEntries: this.state.consoleEntries,
        sourceCode: this.options.getSourceCode?.(),
        ...(currentDocument ? { document: currentDocument } : {}),
        outputLanguage: this.options.outputLanguage,
      };
      const result = this.options.provider
        ? await requestRuntimeAutoHeal(this.options.provider, input)
        : { status: 'failed' as const, message: 'no generation provider wired' };
      if (result.status === 'healed' && result.document) {
        this.options.applyHealedDocument?.(result.document);
        this.options.bridge?.clearActiveError();
        this.patch({ isHealing: false, activeRuntimeError: null, healAttemptMessage: null });
      } else {
        this.patch({ isHealing: false, healAttemptMessage: result.message ?? null });
      }
      return result;
    } catch (healError) {
      const message = healError instanceof Error ? healError.message : String(healError);
      this.patch({ isHealing: false, healAttemptMessage: message });
      return { status: 'failed', message };
    }
  }

  private mirrorEntry(entry: CanvasRuntimeTelemetryEntry): void {
    if (this.isConsoleEntry(entry)) {
      this.patch({ consoleEntries: [...this.state.consoleEntries, entry] });
      return;
    }
    // Error-family entries (runtime/unhandledrejection/compile/egress)
    this.patch({ activeRuntimeError: entry });
  }

  private patch(partial: Partial<CanvasRuntimeControllerState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener(this.state);
  }
}
