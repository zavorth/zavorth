import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { config } from '../../../../../src/config/index';
import { ZavorthControlService } from '../../../../../src/services/ZavorthControlService';
import {
  createTestLogRepo,
  fetchNoKeepAlive,
} from '../../../../helpers/zavorthControlWebTestUtils';

// Contention budget: these suites build the full ZavorthControlService graph
// (giant fixture + import graph). They take 1-2 minutes each even solo; under
// full-group parallel workers the budget must cover starvation.
jest.setTimeout(600000);

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;




async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

describe('ZavorthControlService hardening', () => {
  const originalZavorthControlRuntimeStateFile = config.zavorthControlRuntimeStateFile;
  const tempDirs: string[] = [];

  afterEach(() => {
    config.zavorthControlRuntimeStateFile = originalZavorthControlRuntimeStateFile;
    jest.restoreAllMocks();
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('presents 0.0.0.0 listeners through a local browser-safe URL', () => {
    const service = new ZavorthControlService(createTestLogRepo());
    (asPartial(service)).host = '0.0.0.0';
    (asPartial(service)).port = 45678;

    expect(service.getUrl()).toBe('http://127.0.0.1:45678');
  });

  it('returns a JSON 500 instead of crashing when route handling throws', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-hardening-'));
    tempDirs.push(root);
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');
    const logRepo = createTestLogRepo();
    const service = new ZavorthControlService(logRepo);
    (asPartial(service)).host = '127.0.0.1';
    (asPartial(service)).port = await getFreePort();
    (asPartial(service)).routeRequest = jest.fn().mockRejectedValue(new Error('forced route failure'));

    await service.start();
    const response = await fetchNoKeepAlive(`${service.getUrl()}/anything`);
    const payload = await response.json();
    await service.stopAsync();

    expect(response.status).toBe(500);
    expect(payload).toEqual({ error: 'Internal Server Error' });
    expect(logRepo.log).toHaveBeenCalledWith(
      'error',
      'ZavorthControlService',
      expect.stringContaining('forced route failure'),
    );
    expect(fs.existsSync(config.zavorthControlRuntimeStateFile)).toBe(false);
  });

  it('keeps stopAsync idempotent when the server was never started', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-stop-'));
    tempDirs.push(root);
    config.zavorthControlRuntimeStateFile = path.join(root, 'zavorthControl-runtime.json');
    const service = new ZavorthControlService(createTestLogRepo());

    await expect(service.stopAsync()).resolves.toBeUndefined();
    await expect(service.stopAsync()).resolves.toBeUndefined();
    expect(fs.existsSync(config.zavorthControlRuntimeStateFile)).toBe(false);
  });
});
