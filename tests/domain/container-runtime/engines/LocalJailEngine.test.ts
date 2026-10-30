import { describe, it, expect, jest } from '@jest/globals';
import { LocalJailEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/local-jail/LocalJailEngine.js';

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

describe('LocalJailEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new LocalJailEngine();
    expect(engine.name).toBe('local-jail');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.desktop).toBe(false);
    expect(engine.capabilities.rootless).toBe(true);
  });

  it('isAvailable always returns true', async () => {
    const engine = new LocalJailEngine();
    expect(await engine.isAvailable()).toBe(true);
  });

  it('create returns a running jail handle', async () => {
    const engine = new LocalJailEngine('/tmp/test_local_jails');
    const handle = await engine.create({ image: 'local', command: ['node', 'index.js'] });
    expect(handle.engine).toBe('local-jail');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('jail-')).toBe(true);
  });

  it('exec runs a node script and returns result', async () => {
    const engine = new LocalJailEngine('/tmp/test_local_jails2');
    const handle = { id: 'jail-test', engine: 'local-jail', status: 'running', ports: [], urls: [], createdAt: new Date() };
    const result = await engine.exec(handle, { command: 'console.log("hello")' });
    expect(result.stdout).toContain('hello');
    expect(result.exitCode).toBe(0);
  });

  it('remove does not throw', async () => {
    const engine = new LocalJailEngine('/tmp/test_local_jails3');
    const handle = { id: 'jail-test', engine: 'local-jail', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
