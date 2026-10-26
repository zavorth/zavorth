import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SystemLifecycleBus,
  type SystemLifecycleEvents,
} from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { attachSystemLifecycleJournal } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleJournal.js';

describe('SystemLifecycleJournal', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-lifecycle-journal-'));
  });

  it('records subscribed lifecycle events to a durable JSONL journal', async () => {
    const bus = new SystemLifecycleBus();
    expect(bus.listenerCount()).toBe(0);

    const handle = attachSystemLifecycleJournal(bus, { directory: tmp });
    expect(bus.listenerCount()).toBeGreaterThan(0);

    await bus.publish('grant:conceded', {
      grantId: 'grant-1',
      namespace: 'config:*',
      scope: 'always',
      grantedBy: 'operator:test',
    } as SystemLifecycleEvents['grant:conceded']);

    const entry = JSON.parse(
      fs.readFileSync(handle.filePath, 'utf8').trim(),
    ) as { event: string; payload: { namespace: string; scope: string } };
    expect(entry.event).toBe('grant:conceded');
    expect(entry.payload.namespace).toBe('config:*');
    expect(entry.payload.scope).toBe('always');

    handle.dispose();
    expect(bus.listenerCount()).toBe(0);

    await bus.publish('grant:revoked', { namespace: 'config:*' } as SystemLifecycleEvents['grant:revoked']);
    const linesAfterDispose = fs.readFileSync(handle.filePath, 'utf8').trim().split('\n');
    expect(linesAfterDispose).toHaveLength(1);
  });
});
