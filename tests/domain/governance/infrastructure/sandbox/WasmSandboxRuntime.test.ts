import { config } from '../../../../../src/shared/config/index';
import { WasmSandboxRuntime } from '../../../../../src/domain/governance/infrastructure/sandbox/WasmSandboxRuntime';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


const ADD_WASM_BASE64 = 'AGFzbQEAAAABBwFgAn9/AX8DAgEABwcBA2FkZAAACgkBBwAgACABags=';

describe('WasmSandboxRuntime', () => {
  const originalEnabled = config.wasmSandboxEnabled;
  const originalMaxBytes = config.wasmSandboxMaxBytes;

  afterEach(() => {
    (asPartial(config)).wasmSandboxEnabled = originalEnabled;
    (asPartial(config)).wasmSandboxMaxBytes = originalMaxBytes;
  });

  it('executes a precompiled wasm module export in a worker', async () => {
    (asPartial(config)).wasmSandboxEnabled = true;
    const runtime = new WasmSandboxRuntime();

    const result = await runtime.execute({
      moduleBase64: ADD_WASM_BASE64,
      exportName: 'add',
      args: [2, 3],
      timeoutMs: 5000,
    });

    expect(result).toEqual(
      expect.objectContaining({
        securityLevel: 'wasm',
        runtime: 'WasmSandboxRuntime',
        exitCode: 0,
        selectedExport: 'add',
        returnValue: '5',
      }),
    );
    expect(result.stdout).toContain('5');
  });

  it('fails safely when the requested export does not exist', async () => {
    (asPartial(config)).wasmSandboxEnabled = true;
    const runtime = new WasmSandboxRuntime();

    const result = await runtime.execute({
      moduleBase64: ADD_WASM_BASE64,
      exportName: 'missing',
      args: [2, 3],
      timeoutMs: 5000,
    });

    expect(result.exitCode).toBe(-1);
    expect(result.stderr).toContain('Wasm export');
  });
});
