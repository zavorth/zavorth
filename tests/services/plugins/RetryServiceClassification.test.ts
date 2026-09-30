import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RetryService } from '../../../src/services/plugins/RetryService.js';

function providerError(statusCode: number, retryAfterMs?: number): Error {
  const error = new Error(`provider request failed with status ${statusCode}`) as Error & {
    statusCode?: number;
    retryAfterMs?: number;
  };
  error.statusCode = statusCode;
  if (retryAfterMs !== undefined) {
    error.retryAfterMs = retryAfterMs;
  }
  return error;
}

describe('RetryService provider-error classification adoption', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-retry-class-'));
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('stops immediately on terminal provider errors such as 401', async () => {
    const service = new RetryService({ storageDir });
    const fn = jest.fn(async () => {
      throw providerError(401);
    });

    await expect(service.executeWithRetry('op', fn)).rejects.toThrow('401');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries persistent provider errors such as 503 until success', async () => {
    const service = new RetryService({ storageDir });
    let calls = 0;
    const fn = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw providerError(503);
      }
      return 'ok';
    });

    await expect(service.executeWithRetry('op', fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('honors Retry-After for rate-limited provider errors instead of the exponential base', async () => {
    const service = new RetryService({ storageDir });
    let calls = 0;
    const fn = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw providerError(429, 10);
      }
      return 'ok';
    });

    const startedAt = Date.now();
    await expect(service.executeWithRetry('op', fn)).resolves.toBe('ok');
    // The default base delay is 1000ms; Retry-After of 10ms must win.
    expect(Date.now() - startedAt).toBeLessThan(500);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('keeps string matching for non-provider errors (ECONNRESET)', async () => {
    const service = new RetryService({ storageDir });
    let calls = 0;
    const fn = jest.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('ECONNRESET: socket hang up');
      }
      return 'ok';
    });

    await expect(service.executeWithRetry('op', fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
