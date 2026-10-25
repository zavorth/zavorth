/**
 * CanvasRuntimeControllerCore tests — the headless state machine behind the
 * upcoming Studio runtime-feedback UX. jest env is node: the core is pure
 * TS, bridged with a fake telemetry bridge and an in-memory provider.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasRuntimeControllerCore } from '../../../../../src/domain/surface/canvas/presentation/CanvasRuntimeControllerCore.js';
import type {
  CanvasRuntimeTelemetryEntry,
  CanvasRuntimeError,
  CanvasConsoleEntry,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import type { CanvasRuntimeBridgeHandle } from '../../../../../src/domain/surface/canvas/presentation/CanvasRuntimeControllerCore.js';
import type { ICanvasGenerationProviderPort } from '../../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import type {
  CanvasEditorCodeHealInput,
  CanvasEditorCodeHealResult,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';
import { resolveCanvasLocaleFromCatalog } from '../../../../../src/domain/surface/canvas/presentation/canvasLocaleCatalog.js';

const healedDocumentPayload = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-healed',
  title: 'Healed canvas',
  nodes: [{ id: 'healed-card', type: 'card', title: 'Recovered', body: 'Repaired body.' }],
};

class FakeBridge {
  public entries: CanvasRuntimeTelemetryEntry[] = [];
  public activeError: CanvasRuntimeError | null = null;
  public clearCount = 0;
  public clearActiveErrorCount = 0;
  private readonly listeners = new Set<(entry: CanvasRuntimeTelemetryEntry) => void>();

  public emit(entry: CanvasRuntimeTelemetryEntry): void {
    this.entries.push(entry);
    if (!('level' in entry)) this.activeError = entry;
    for (const listener of this.listeners) listener(entry);
  }

  public subscribe(listener: (entry: CanvasRuntimeTelemetryEntry) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getEntries(): readonly CanvasRuntimeTelemetryEntry[] {
    return this.entries;
  }

  public getActiveError(): CanvasRuntimeError | null {
    return this.activeError;
  }

  public clear(): void {
    this.clearCount += 1;
    this.entries = [];
  }

  public clearActiveError(): void {
    this.clearActiveErrorCount += 1;
    this.activeError = null;
  }

  public setActiveError(error: CanvasRuntimeError): void {
    this.activeError = error;
  }
}

class ScriptedProvider implements ICanvasGenerationProviderPort {
  public calls = 0;

  public constructor(
    private readonly responder: () => unknown = () => healedDocumentPayload,
  ) {}

  public async generateCanvasPayload(): Promise<unknown> {
    this.calls += 1;
    return this.responder();
  }
}

const runtimeFailure: CanvasRuntimeError = {
  kind: 'runtime',
  message: 'boom in preview',
  timestamp: 1000,
};

const consoleEntry: CanvasConsoleEntry = {
  level: 'warn',
  message: 'warned in preview',
  timestamp: 900,
};

function createCore(overrides?: Partial<ConstructorParameters<typeof CanvasRuntimeControllerCore>[0]>) {
  const bridge = new FakeBridge();
  const provider = new ScriptedProvider();
  const applied: unknown[] = [];
  const core = new CanvasRuntimeControllerCore({
    bridge: bridge as CanvasRuntimeBridgeHandle,
    provider,
    outputLanguage: 'pt-BR',
    localeStrings: resolveCanvasLocaleFromCatalog('pt-BR'),
    getDocument: () => ({ schemaVersion: '1.0.0', canvasId: 'c', title: 't', nodes: [] }),
    applyHealedDocument: (doc) => applied.push(doc),
    ...overrides,
  });
  return { core, bridge, provider, applied };
}

describe('CanvasRuntimeControllerCore — telemetry mirroring', () => {
  it('mirrors console entries into consoleEntries via the bridge subscription', () => {
    const { core, bridge } = createCore();
    const dispose = core.start();

    bridge.emit(consoleEntry);
    const state = core.getState();
    expect(state.consoleEntries).toHaveLength(1);
    expect(state.consoleEntries[0]).toEqual(consoleEntry);

    dispose();
    bridge.emit({ ...consoleEntry, message: 'after dispose' });
    expect(core.getState().consoleEntries).toHaveLength(1);
  });

  it('mirrors error entries into activeRuntimeError', () => {
    const { core, bridge } = createCore();
    core.start();
    bridge.emit(runtimeFailure);
    expect(core.getState().activeRuntimeError).toEqual(runtimeFailure);
  });

  it('stays inert when no bridge is wired', () => {
    const { core } = createCore({ bridge: null });
    const dispose = core.start();
    expect(core.getState().consoleEntries).toHaveLength(0);
    dispose();
  });
});

describe('CanvasRuntimeControllerCore — console drawer flags', () => {
  it('toggles isConsoleOpen and clears the console buffer through the bridge', () => {
    const { core, bridge } = createCore();
    core.start();
    core.toggleConsole();
    expect(core.getState().isConsoleOpen).toBe(true);
    core.toggleConsole();
    expect(core.getState().isConsoleOpen).toBe(false);

    bridge.emit(consoleEntry);
    core.clearConsole();
    expect(core.getState().consoleEntries).toHaveLength(0);
    expect(bridge.clearCount).toBe(1);
  });

  it('dismissError clears the bridge active error and the local state', () => {
    const { core, bridge } = createCore();
    core.start();
    bridge.emit(runtimeFailure);
    core.dismissError();
    expect(core.getState().activeRuntimeError).toBeNull();
    expect(bridge.clearActiveErrorCount).toBe(1);
  });
});

describe('CanvasRuntimeControllerCore — flags', () => {
  it('notifies once per streaming/compiling transition', () => {
    const { core } = createCore();
    const seen: number[] = [];
    core.subscribe(() => seen.push(Date.now()));

    core.setStreaming(true);
    core.setStreaming(true); // no-op: no duplicate notification
    const afterToggle = seen.length;

    core.setCompiling(true);
    expect(core.getState().isStreaming).toBe(true);
    expect(core.getState().isCompiling).toBe(true);
    expect(seen.length).toBe(afterToggle + 1);
  });
});

describe('CanvasRuntimeControllerCore — auto-heal', () => {
  it('heals the active error through the provider and applies the document', async () => {
    const { core, bridge, provider, applied } = createCore();
    core.start();
    bridge.emit(consoleEntry);
    bridge.emit(runtimeFailure);

    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('healed');
    expect(provider.calls).toBe(1);
    expect(applied).toHaveLength(1);
    expect(core.getState().activeRuntimeError).toBeNull();
    expect(core.getState().isHealing).toBe(false);
    expect(bridge.clearActiveErrorCount).toBe(1);
  });

  it('fails without calling the provider when there is no active error', async () => {
    const { core, provider } = createCore();
    core.start();
    const result = await core.triggerAutoHeal();
    expect(result.status).toBe('failed');
    expect(provider.calls).toBe(0);
  });

  it('fails gracefully when no provider is wired', async () => {
    const { core, bridge } = createCore({ provider: null });
    core.start();
    bridge.emit(runtimeFailure);
    const result = await core.triggerAutoHeal();
    expect(result.status).toBe('failed');
    expect(core.getState().isHealing).toBe(false);
  });

  it('exposes healAttemptMessage and never throws on provider rejection', async () => {
    const poisoned = new ScriptedProvider(() => ({ broken: true }));
    const { core, bridge } = createCore({ provider: poisoned });
    core.subscribe(() => undefined); // keep a listener alive

    core.start();
    bridge.emit(runtimeFailure);
    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('failed');
    expect(core.getState().isHealing).toBe(false);
    expect(core.getState().healAttemptMessage).not.toBeNull();
  });

  it('blocks concurrent heals while one is running', async () => {
    const slow = new ScriptedProvider(() => healedDocumentPayload);
    const { core, bridge } = createCore({ provider: slow });
    core.start();
    bridge.emit(runtimeFailure);

    const inFlight = core.triggerAutoHeal();
    const second = await core.triggerAutoHeal();
    expect(second.status).toBe('failed');
    expect(second.message).toContain('in progress');

    const first = await inFlight;
    expect(first.status).toBe('healed');
  });

  it('seedActiveError mirrors into the bridge and enables a heal without bridge traffic', async () => {
    const { core, bridge, provider, applied } = createCore();
    core.start();

    const seeded: CanvasRuntimeError = {
      kind: 'compile',
      message: 'Unsupported node discarded at document.body[3]',
      source: 'node-42',
      timestamp: Date.now(),
    };
    core.seedActiveError(seeded);

    expect(core.getState().activeRuntimeError).toEqual(seeded);
    expect(bridge.getActiveError()).toEqual(seeded);

    const result = await core.triggerAutoHeal();
    expect(result.status).toBe('healed');
    expect(provider.calls).toBe(1);
    expect(applied).toHaveLength(1);
    expect(core.getState().activeRuntimeError).toBeNull();
  });
});

describe('CanvasRuntimeControllerCore — code-aware heal path', () => {
  const seededEditorFailure: CanvasRuntimeError = {
    kind: 'compile',
    message: 'artifact failed to compile in the preview',
    source: 'artifact',
    timestamp: 2000,
  };

  it('heals through the code healer, applies the repaired code and clears the error', async () => {
    const healerInputs: CanvasEditorCodeHealInput[] = [];
    const appliedCode: string[] = [];
    const codeHealer = async (
      input: CanvasEditorCodeHealInput,
    ): Promise<CanvasEditorCodeHealResult> => {
      healerInputs.push(input);
      return { status: 'healed', code: 'const repaired = true;' };
    };
    const { core, bridge, provider, applied } = createCore({
      codeHealer,
      applyHealedCode: (code) => appliedCode.push(code),
      getSourceCode: () => 'const broken = ;',
      getSourceLanguage: () => 'typescript',
    });
    core.start();
    bridge.emit(consoleEntry);
    core.seedActiveError(seededEditorFailure);

    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('healed');
    expect(result.code).toBe('const repaired = true;');
    expect(appliedCode).toEqual(['const repaired = true;']);
    expect(core.getState().activeRuntimeError).toBeNull();
    expect(core.getState().isHealing).toBe(false);
    expect(bridge.clearActiveErrorCount).toBe(1);

    expect(healerInputs).toHaveLength(1);
    const healerInput = healerInputs[0];
    if (!healerInput) {
      throw new Error('expected the heal input to reach the code healer');
    }
    expect(healerInput.sourceCode).toBe('const broken = ;');
    expect(healerInput.languageToken).toBe('typescript');
    expect(healerInput.outputLanguage).toBe('pt-BR');
    expect(healerInput.error).toEqual(seededEditorFailure);
    expect(healerInput.consoleEntries).toEqual([consoleEntry]);

    // The code-aware path takes precedence: the document flow stays idle.
    expect(provider.calls).toBe(0);
    expect(applied).toHaveLength(0);
  });

  it('records the failure when the code healer resolves failed', async () => {
    const codeHealer = async (): Promise<CanvasEditorCodeHealResult> => ({
      status: 'failed',
      message: 'repair engine offline',
    });
    const { core, bridge } = createCore({
      codeHealer,
      getSourceCode: () => 'const broken = ;',
    });
    core.start();
    bridge.emit(runtimeFailure);

    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('failed');
    expect(result.message).toContain('repair engine offline');
    expect(core.getState().isHealing).toBe(false);
    expect(core.getState().healAttemptMessage).toContain('repair engine offline');
    expect(core.getState().activeRuntimeError).toEqual(runtimeFailure);
    expect(bridge.clearActiveErrorCount).toBe(0);
  });

  it('never throws when the code healer rejects', async () => {
    const codeHealer = async (): Promise<CanvasEditorCodeHealResult> => {
      throw new Error('repair engine exploded');
    };
    const { core, bridge } = createCore({
      codeHealer,
      getSourceCode: () => 'const broken = ;',
    });
    core.start();
    bridge.emit(runtimeFailure);

    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('failed');
    expect(result.message).toContain('repair engine exploded');
    expect(core.getState().isHealing).toBe(false);
    expect(core.getState().healAttemptMessage).toContain('repair engine exploded');
  });

  it('falls back to the document heal path when only getSourceCode is wired', async () => {
    const { core, bridge, provider, applied } = createCore({
      getSourceCode: () => 'const broken = ;',
    });
    core.start();
    bridge.emit(runtimeFailure);

    const result = await core.triggerAutoHeal();

    expect(result.status).toBe('healed');
    expect(result.code).toBeUndefined();
    expect(provider.calls).toBe(1);
    expect(applied).toHaveLength(1);
    expect(bridge.clearActiveErrorCount).toBe(1);
  });
});
