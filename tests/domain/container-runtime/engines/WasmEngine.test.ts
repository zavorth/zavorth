import { describe, it, expect, jest } from '@jest/globals';
import { WasmEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/wasm/WasmEngine.js';

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

describe('WasmEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new WasmEngine();
    expect(engine.name).toBe('wasm');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.desktop).toBe(false);
    expect(engine.capabilities.rootless).toBe(true);
  });

  it('isAvailable returns true (Wasm always available in Node)', async () => {
    const engine = new WasmEngine();
    expect(await engine.isAvailable()).toBe(true);
  });

  it('create throws when WASM_MODULE_BASE64 is missing', async () => {
    const engine = new WasmEngine();
    await expect(engine.create({ image: 'wasm', env: {} })).rejects.toThrow(/WASM_MODULE_BASE64/);
  });

  it('create returns a running wasm handle when module is provided', async () => {
    const engine = new WasmEngine();
    const handle = await engine.create({
      image: 'wasm',
      env: { WASM_MODULE_BASE64: 'AGFzbQEAAAA=' },
    });
    expect(handle.engine).toBe('wasm');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('wasm-')).toBe(true);
  });

  it('exec returns error when no module provided', async () => {
    const engine = new WasmEngine();
    const handle = { id: 'wasm-test', engine: 'wasm', status: 'running', ports: [], urls: [], createdAt: new Date() };
    const result = await engine.exec(handle, { command: 'x', env: {} });
    expect(result.exitCode).toBe(-1);
    expect(result.stderr).toContain('WASM_MODULE_BASE64');
  });

  it('remove does not throw', async () => {
    const engine = new WasmEngine();
    const handle = { id: 'wasm-test', engine: 'wasm', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
