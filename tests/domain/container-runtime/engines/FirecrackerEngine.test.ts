import { describe, it, expect, jest } from '@jest/globals';
import { FirecrackerEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/firecracker/FirecrackerEngine.js';

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../../../src/shared/config/index.js', () => ({
  config: {
    firecrackerEnabled: false,
    firecrackerBinPath: '',
    firecrackerKernelPath: '',
  },
}));

describe('FirecrackerEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new FirecrackerEngine();
    expect(engine.name).toBe('firecracker');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.snapshot).toBe(true);
    expect(engine.capabilities.desktop).toBe(false);
    expect(engine.capabilities.rootless).toBe(true);
  });

  it('isAvailable returns false when firecracker is not configured', async () => {
    const engine = new FirecrackerEngine();
    expect(await engine.isAvailable()).toBe(false);
  });

  it('create returns a running microVM handle', async () => {
    const engine = new FirecrackerEngine('/tmp/test_firecracker_vms');
    const handle = await engine.create({
      image: 'my-vm-image',
      command: ['/init'],
      env: { FOO: 'bar' },
    });
    expect(handle.engine).toBe('firecracker');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('firecracker-')).toBe(true);
  });

  it('remove does not throw', async () => {
    const engine = new FirecrackerEngine('/tmp/test_firecracker_vms2');
    const handle = { id: 'firecracker-test', engine: 'firecracker', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
