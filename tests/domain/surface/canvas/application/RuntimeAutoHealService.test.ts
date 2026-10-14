/**
 * RuntimeAutoHealService tests — L2 auto-heal orchestration: the heal
 * request packages the structured error, the console tail (last 20
 * entries, most recent last), the current source/document and the
 * mandatory outputLanguage; healed results carry the validated document;
 * every failure path resolves with status 'failed' and never throws.
 */

import { describe, expect, it } from '@jest/globals';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import { requestRuntimeAutoHeal } from '../../../../../src/domain/surface/canvas/application/services/RuntimeAutoHealService.js';
import type {
  AutoHealResult,
  RuntimeAutoHealInput,
} from '../../../../../src/domain/surface/canvas/application/services/RuntimeAutoHealService.js';
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

const runtimeFailure: CanvasRuntimeError = {
  kind: 'runtime',
  message: 'boom while rendering the canvas',
  stack: 'TypeError: boom while rendering the canvas\n    at render (preview.js:12:9)',
  timestamp: 1000,
};

const healedDocumentPayload = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-healed',
  title: 'Healed canvas',
  nodes: [{ id: 'healed-card', type: 'card', title: 'Recovered', body: 'The failure was repaired.' }],
};

function buildConsoleEntries(count: number): CanvasConsoleEntry[] {
  const entries: CanvasConsoleEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    entries.push({
      level: index % 2 === 0 ? 'log' : 'warn',
      message: `entry-${String(index).padStart(3, '0')}`,
      timestamp: index,
    });
  }
  return entries;
}

/** In-memory provider capturing every request it receives. */
class CapturingProvider implements ICanvasGenerationProviderPort {
  public readonly requests: CanvasGenerationRequest[] = [];

  public constructor(
    private readonly responder: (request: CanvasGenerationRequest) => unknown = () => healedDocumentPayload,
  ) {}

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    this.requests.push(request);
    return this.responder(request);
  }
}

describe('requestRuntimeAutoHeal — provider call packaging', () => {
  it('packages the structured error, console tail, current document and outputLanguage', async () => {
    const provider = new CapturingProvider(() => healedDocumentPayload);
    const input: RuntimeAutoHealInput = {
      error: runtimeFailure,
      consoleEntries: buildConsoleEntries(25),
      sourceCode: 'function render() { return null; }',
      document: {
        schemaVersion: '1.0.0',
        canvasId: 'canvas-original',
        title: 'Original canvas',
        nodes: [{ id: 'node-1', type: 'card', title: 'Before', body: 'Original body.' }],
      },
      outputLanguage: 'pt-BR',
      nodeId: 'node-42',
    };

    const result = await requestRuntimeAutoHeal(provider, input);

    expect(provider.requests).toHaveLength(1);
    const request = provider.requests[0];
    if (!request) {
      throw new Error('expected the heal request to reach the provider');
    }

    // Structured error facts.
    expect(request.prompt).toContain('- kind: runtime');
    expect(request.prompt).toContain('boom while rendering the canvas');
    expect(request.prompt).toContain('preview.js:12:9');
    expect(request.prompt).toContain('attributed canvas node: node-42');

    // Console tail: last 20 entries only, most recent last.
    expect(request.prompt).toContain('entry-005');
    expect(request.prompt).toContain('entry-024');
    expect(request.prompt).not.toContain('entry-004');
    expect(request.prompt.indexOf('entry-024')).toBeGreaterThan(request.prompt.indexOf('entry-005'));

    // Current source and document.
    expect(request.prompt).toContain('function render() { return null; }');
    expect(request.prompt).toContain('canvas-original');
    expect(request.prompt).toContain('Keep the canvasId unchanged: canvas-original');

    // Mandatory output language.
    expect(request.prompt).toContain('pt-BR');

    // Structured context mirrors the same facts for providers that prefer it.
    expect(request.context?.outputLanguage).toBe('pt-BR');
    expect(request.context?.purpose).toBe('canvas-runtime-auto-heal');

    // The healed result is derived from the provider payload.
    expect(result.status).toBe('healed');
  });
});

describe('requestRuntimeAutoHeal — healed path', () => {
  it('returns the validated document when the provider payload is valid', async () => {
    const provider = new CapturingProvider(() => healedDocumentPayload);

    const result = await requestRuntimeAutoHeal(provider, {
      error: runtimeFailure,
      consoleEntries: buildConsoleEntries(2),
      outputLanguage: 'en-US',
    });

    expect(result.status).toBe('healed');
    expect(result.document?.canvasId).toBe('canvas-healed');
    expect(result.document?.title).toBe('Healed canvas');
    expect(result.document?.nodes).toHaveLength(1);
    expect(result.message).toBeUndefined();
  });

  it('heals from a payload relying on the schemaVersion default', async () => {
    const provider = new CapturingProvider(() => ({
      canvasId: 'canvas-default-version',
      title: 'Versionless payload',
      nodes: [{ id: 'n1', type: 'card', title: 'Ok', body: 'Fine.' }],
    }));

    const result = await requestRuntimeAutoHeal(provider, {
      error: runtimeFailure,
      consoleEntries: [],
      outputLanguage: 'en-US',
    });

    expect(result.status).toBe('healed');
    expect(result.document?.schemaVersion).toBe('1.0.0');
  });
});

describe('requestRuntimeAutoHeal — failed path', () => {
  it('fails without throwing when the provider payload is invalid', async () => {
    const provider = new CapturingProvider(() => ({ nonsense: true }));

    const result: AutoHealResult = await requestRuntimeAutoHeal(provider, {
      error: runtimeFailure,
      consoleEntries: [],
      outputLanguage: 'en-US',
    });

    expect(result.status).toBe('failed');
    expect(result.document).toBeUndefined();
    expect(result.message).toContain('failed canvas document validation');
  });

  it('fails without throwing when the provider throws', async () => {
    const provider = new CapturingProvider(() => {
      throw new Error('transport down');
    });

    const result = await requestRuntimeAutoHeal(provider, {
      error: runtimeFailure,
      consoleEntries: [],
      outputLanguage: 'en-US',
    });

    expect(result.status).toBe('failed');
    expect(result.message).toContain('transport down');
  });

  it('fails without calling the provider when the input is incomplete', async () => {
    const provider = new CapturingProvider();

    const emptyLanguage = await requestRuntimeAutoHeal(provider, {
      error: runtimeFailure,
      consoleEntries: [],
      outputLanguage: '   ',
    });
    expect(emptyLanguage.status).toBe('failed');
    expect(emptyLanguage.message).toContain('outputLanguage');

    const invalidError = await requestRuntimeAutoHeal(provider, {
      error: { kind: 'mystery', message: 'x', timestamp: 1 } as unknown as CanvasRuntimeError,
      consoleEntries: [],
      outputLanguage: 'en-US',
    });
    expect(invalidError.status).toBe('failed');

    expect(provider.requests).toHaveLength(0);
  });
});
