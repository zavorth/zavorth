import { describe, it, expect, jest } from '@jest/globals';
import { RemoteSshEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/remote-ssh/RemoteSshEngine.js';

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

describe('RemoteSshEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new RemoteSshEngine({ host: 'example.com', user: 'root' });
    expect(engine.name).toBe('remote-ssh');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.desktop).toBe(false);
    expect(engine.capabilities.rootless).toBe(true);
  });

  it('isAvailable returns a boolean', async () => {
    const engine = new RemoteSshEngine({ host: 'example.com', user: 'root' });
    const result = await engine.isAvailable();
    expect(typeof result).toBe('boolean');
  });

  it('create throws when SSH is unreachable', async () => {
    const engine = new RemoteSshEngine({ host: 'nonexistent.invalid', user: 'root', port: 22, connectTimeoutMs: 1000 });
    await expect(
      engine.create({ image: 'remote', command: ['echo', 'hi'] }),
    ).rejects.toThrow();
  });

  it('listSessions returns empty initially', () => {
    const engine = new RemoteSshEngine({ host: 'example.com', user: 'root' });
    expect(engine.listSessions()).toHaveLength(0);
  });
});
