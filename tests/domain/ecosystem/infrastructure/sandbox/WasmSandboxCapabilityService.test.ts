import { config } from '../../../../../src/config/index';
import { WasmSandboxCapabilityService } from '../../../../../src/domain/ecosystem/infrastructure/sandbox/WasmSandboxCapabilityService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('WasmSandboxCapabilityService', () => {
  const originalEnabled = config.wasmSandboxEnabled;

  afterEach(() => {
    (asPartial(config)).wasmSandboxEnabled = originalEnabled;
  });

  it('reports the wasm tier as planned when disabled', () => {
    (asPartial(config)).wasmSandboxEnabled = false;
    const service = new WasmSandboxCapabilityService();

    expect(service.getStatus('wasm')).toEqual(
      expect.objectContaining({
        enabled: false,
        canRun: false,
        runtime: 'node-webassembly',
      }),
    );
  });

  it('reports the wasm tier as ready for wasm modules when enabled and available', () => {
    (asPartial(config)).wasmSandboxEnabled = true;
    const service = new WasmSandboxCapabilityService();

    expect(service.getStatus('wasm')).toEqual(
      expect.objectContaining({
        enabled: true,
        available: true,
        canRun: true,
        supportedLanguages: ['wasm'],
      }),
    );
    expect(service.getStatus('javascript')).toEqual(
      expect.objectContaining({
        enabled: true,
        canRun: false,
      }),
    );
  });
});
