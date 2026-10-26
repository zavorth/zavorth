import { afterAll, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CompanionModeService } from '../../../src/domain/channels/companion/application/services/CompanionModeService.js';

const tempRoots: string[] = [];

function makeStorageRoot(): string {
  const storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-convergence-'));
  tempRoots.push(storageRoot);
  return storageRoot;
}

afterAll(() => {
  for (const dir of tempRoots) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompanionModeService convergence (U0)', () => {
  test('a second instance sees transitions made through the first', () => {
    const storageRoot = makeStorageRoot();
    const first = new CompanionModeService({ storageRoot });
    const second = new CompanionModeService({ storageRoot });

    expect(second.snapshot().state).toBe('off');

    first.activate();
    expect(second.snapshot().state).toBe('active');

    second.pause();
    expect(first.snapshot().state).toBe('paused');

    first.exit();
    expect(second.snapshot().state).toBe('off');
  });

  test('transitions are judged against the durable state, never a stale in-memory cache', () => {
    const storageRoot = makeStorageRoot();
    const first = new CompanionModeService({ storageRoot });
    const second = new CompanionModeService({ storageRoot });

    first.activate();

    // `second` was constructed before the activation. Without re-reading the
    // durable file it would still believe the mode is off and pause() would
    // be an illegal transition; converging on the file makes it legal.
    expect(() => second.pause()).not.toThrow();
    expect(first.snapshot().state).toBe('paused');
  });
});
