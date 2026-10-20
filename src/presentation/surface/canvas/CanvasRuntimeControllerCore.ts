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
 * The one-click auto-heal supports two modes behind a single trigger: the
 * CODE-AWARE editor path (when `codeHealer` and `getSourceCode` are wired,
 * the current source is repaired through the code repair port and applied
 * via `applyHealedCode`) and the DOCUMENT path (the generation provider
 * regenerates the canvas document). Both paths share the concurrent-heal
 * guard and never throw.
 *
 * The React adapter is `useCanvasRuntimeController`. NO visual concerns live
 * here; the externally-injected UX layer (toast, console drawer, motion) is
 * a pure consumer of this contract.
 */

import type {
  CanvasRuntimeTelemetryEntry,
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import {
  requestRuntimeAutoHeal,
  type RuntimeAutoHealInput,
  type AutoHealResult,
} from '../../../domain/surface/canvas/application/services/RuntimeAutoHealService.js';
import type { ICanvasGenerationProviderPort } from '../../../domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import type { CanvasDocument } from '../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';
import type { CanvasLocaleStrings } from './localeStrings.js';
import type {
  CanvasEditorCodeHealInput,
  CanvasEditorCodeHealResult,
} from '../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';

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
  /** Editor-mode code healer; wired together with getSourceCode it takes precedence over the document path. */
  codeHealer?: (input: CanvasEditorCodeHealInput) => Promise<CanvasEditorCodeHealResult>;
  /** Sink for healed source code (auto-heal success in editor mode). */
  applyHealedCode?: (code: string) => void;
  /** Getter for the artifact language token of the current source (editor mode). */
  getSourceLanguage?: () => string | undefined;
  /** Resolved locale for the whole runtime-feedback surface. */
  localeStrings: CanvasLocaleStrings;
}

/**
 * Outcome of triggerAutoHeal across both heal modes: the document path
 * fills `document`, the code-aware editor path fills `code`. Structurally
 * assignable to AutoHealResult so document-mode consumers keep compiling.
 */
export interface CanvasRuntimeHealOutcome extends AutoHealResult {
  /** Repaired source code (code-aware editor heal success). */
  code?: string;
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
   * One-click auto-heal. Mode selection with an active error present:
   * - CODE-AWARE editor path when a codeHealer and getSourceCode are
   *   wired — repairs the current source through the code repair port
   *   and applies it via applyHealedCode;
   * - DOCUMENT path otherwise — regenerates the canvas document through
   *   the generation provider and applies it via applyHealedDocument.
   * Both paths share the concurrent-heal guard, clear the active error
   * on success and never throw.
   */
  public async triggerAutoHeal(): Promise<CanvasRuntimeHealOutcome> {
    if (this.state.isHealing) {
      return { status: 'failed', message: 'heal already in progress' };
    }
    const error = this.state.activeRuntimeError;
    if (!error) {
      return { status: 'failed', message: 'no active runtime error' };
    }
    this.patch({ isHealing: true, healAttemptMessage: null });
    const codeHealer = this.options.codeHealer;
    if (codeHealer && this.options.getSourceCode) {
      return this.runCodeAwareHeal(codeHealer, error);
    }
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

  /**
   * Code-aware editor heal: packages the structured error, the mirrored
   * console tail, the current source and the artifact language token into
   * a CanvasEditorCodeHealInput, delegates to the injected codeHealer,
   * applies the repaired code on success and clears the active error.
   * Never throws.
   */
  private async runCodeAwareHeal(
    codeHealer: (input: CanvasEditorCodeHealInput) => Promise<CanvasEditorCodeHealResult>,
    error: CanvasRuntimeError,
  ): Promise<CanvasRuntimeHealOutcome> {
    const input: CanvasEditorCodeHealInput = {
      sourceCode: this.options.getSourceCode?.() ?? '',
      languageToken: this.options.getSourceLanguage?.() ?? 'plaintext',
      error,
      consoleEntries: this.state.consoleEntries,
      outputLanguage: this.options.outputLanguage,
    };
    try {
      const healResult = await codeHealer(input);
      const code = typeof healResult.code === 'string' ? healResult.code : '';
      if (healResult.status === 'healed' && code.trim().length > 0) {
        this.options.applyHealedCode?.(code);
        this.options.bridge?.clearActiveError?.();
        this.patch({ isHealing: false, activeRuntimeError: null, healAttemptMessage: null });
        return { status: 'healed', code };
      }
      const message = healResult.message ?? 'editor code heal produced no repaired code';
      this.patch({ isHealing: false, healAttemptMessage: message });
      return { status: 'failed', message };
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
