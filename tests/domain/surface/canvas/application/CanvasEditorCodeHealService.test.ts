/**
 * CanvasEditorCodeHealService tests — editor-mode (code-aware) auto-heal
 * orchestration: the repair request packages the validated structured
 * error, the console tail (last 20 entries, most recent last), the
 * current source, the artifact language token and the mandatory
 * outputLanguage; healed results carry the repaired code; every failure
 * path resolves with status 'failed' and never throws.
 */

import { describe, expect, it } from '@jest/globals';
import { requestEditorCodeHeal } from '../../../../../src/domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';
import type {
  CanvasCodeRepairOutcome,
  CanvasCodeRepairRequest,
  CanvasEditorCodeHealInput,
  ICanvasCodeRepairPort,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasEditorCodeHealService.js';
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from '../../../../../src/domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

const runtimeFailure: CanvasRuntimeError = {
  kind: 'runtime',
  message: 'boom while running the artifact',
  stack: 'TypeError: boom while running the artifact\n    at render (preview.js:12:9)',
  timestamp: 1000,
};

const validInput: CanvasEditorCodeHealInput = {
  sourceCode: 'function render() { return null; }',
  languageToken: 'typescript',
  error: runtimeFailure,
  consoleEntries: [],
  outputLanguage: 'pt-BR',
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

/** In-memory code repair port capturing every request it receives. */
class CapturingRepairPort implements ICanvasCodeRepairPort {
  public readonly requests: CanvasCodeRepairRequest[] = [];

  public constructor(
    private readonly responder: (
      request: CanvasCodeRepairRequest,
    ) => CanvasCodeRepairOutcome = () => ({ status: 'ready', code: 'function render() { return {}; }' }),
  ) {}

  public async repairCode(request: CanvasCodeRepairRequest): Promise<CanvasCodeRepairOutcome> {
    this.requests.push(request);
    return this.responder(request);
  }
}

describe('requestEditorCodeHeal — healed path', () => {
  it('returns the repaired code when the port resolves ready with code', async () => {
    const port = new CapturingRepairPort(() => ({ status: 'ready', code: 'const healed = 1;' }));

    const result = await requestEditorCodeHeal(port, validInput);

    expect(result.status).toBe('healed');
    expect(result.code).toBe('const healed = 1;');
    expect(result.message).toBeUndefined();
  });

  it('packages the validated error, console tail, source, language token and outputLanguage', async () => {
    const port = new CapturingRepairPort();

    const result = await requestEditorCodeHeal(port, {
      ...validInput,
      consoleEntries: buildConsoleEntries(25),
    });

    expect(port.requests).toHaveLength(1);
    const request = port.requests[0];
    if (!request) {
      throw new Error('expected the repair request to reach the port');
    }

    // Structured request facts.
    expect(request.sourceCode).toBe('function render() { return null; }');
    expect(request.languageToken).toBe('typescript');
    expect(request.outputLanguage).toBe('pt-BR');
    expect(request.error).toEqual(runtimeFailure);

    // Console tail: last 20 entries only, most recent last.
    expect(request.consoleTail).toHaveLength(20);
    expect(request.consoleTail[0]?.message).toBe('entry-005');
    expect(request.consoleTail[19]?.message).toBe('entry-024');
    expect(request.consoleTail.map((entry) => entry.message)).not.toContain('entry-004');

    expect(result.status).toBe('healed');
  });

  it('defaults an empty language token to the neutral fallback', async () => {
    const port = new CapturingRepairPort();

    await requestEditorCodeHeal(port, { ...validInput, languageToken: '   ' });

    const request = port.requests[0];
    if (!request) {
      throw new Error('expected the repair request to reach the port');
    }
    expect(request.languageToken).toBe('plaintext');
  });
});

describe('requestEditorCodeHeal — failed path', () => {
  it('fails with the port message when the port resolves an error outcome', async () => {
    const port = new CapturingRepairPort(() => ({
      status: 'error',
      message: 'repair engine refused the request',
    }));

    const result = await requestEditorCodeHeal(port, validInput);

    expect(result.status).toBe('failed');
    expect(result.code).toBeUndefined();
    expect(result.message).toContain('repair engine refused the request');
  });

  it('fails without throwing when the port throws', async () => {
    const port = new CapturingRepairPort(() => {
      throw new Error('transport down');
    });

    const result = await requestEditorCodeHeal(port, validInput);

    expect(result.status).toBe('failed');
    expect(result.message).toContain('transport down');
  });

  it('fails when the port resolves ready but without usable code', async () => {
    const port = new CapturingRepairPort(() => ({ status: 'ready', code: '   ' }));

    const result = await requestEditorCodeHeal(port, validInput);

    expect(result.status).toBe('failed');
    expect(result.message).toBeDefined();
  });

  it('fails without calling the port when the input is invalid', async () => {
    const port = new CapturingRepairPort();

    const emptySource = await requestEditorCodeHeal(port, { ...validInput, sourceCode: '   ' });
    expect(emptySource.status).toBe('failed');
    expect(emptySource.message).toContain('source code');

    const emptyLanguage = await requestEditorCodeHeal(port, { ...validInput, outputLanguage: '   ' });
    expect(emptyLanguage.status).toBe('failed');
    expect(emptyLanguage.message).toContain('outputLanguage');

    const invalidError = await requestEditorCodeHeal(port, {
      ...validInput,
      error: { kind: 'mystery', message: 'x', timestamp: 1 } as unknown as CanvasRuntimeError,
    });
    expect(invalidError.status).toBe('failed');

    expect(port.requests).toHaveLength(0);
  });
});
