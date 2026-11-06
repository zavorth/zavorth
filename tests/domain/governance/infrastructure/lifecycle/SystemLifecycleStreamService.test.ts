import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import {
  attachSystemLifecycleStream,
  readRecentLifecycleJournalEvents,
} from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleStreamService.js';
import { type LifecycleActivityEvent } from '../../../../../src/domain/surface/application/contracts/DesktopLifecycleActivityContract.js';

describe('SystemLifecycleStreamService', () => {
  let tmp: string;
  let journalPath: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-lifecycle-stream-'));
    journalPath = path.join(tmp, 'system-lifecycle.jsonl');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const writeJournal = (entries: Array<Record<string, unknown>>): void => {
    fs.writeFileSync(
      journalPath,
      entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n',
      'utf8',
    );
  };

  it('reads the most recent valid journal events up to the requested limit', () => {
    writeJournal([
      { recordedAt: '2026-09-26T00:00:01.000Z', event: 'subsystem:registered', payload: { subsystemId: 'a' } },
      { recordedAt: '2026-09-26T00:00:02.000Z', event: 'config:proposed', payload: { proposalId: 'p1' } },
      '{corrupted-json',
      { recordedAt: '2026-09-26T00:00:03.000Z', event: 'config:applied', payload: { proposalId: 'p1' } },
    ]);

    const events = readRecentLifecycleJournalEvents(journalPath, 2);

    expect(events).toEqual([
      { event: 'config:proposed', payload: { proposalId: 'p1' }, occurredAt: '2026-09-26T00:00:02.000Z' },
      { event: 'config:applied', payload: { proposalId: 'p1' }, occurredAt: '2026-09-26T00:00:03.000Z' },
    ]);
  });

  it('returns an empty list when the journal is missing or unreadable', () => {
    expect(readRecentLifecycleJournalEvents(path.join(tmp, 'missing.jsonl'))).toEqual([]);
  });

  it('forwards live canonical bus events to the stream subscriber and stops after dispose', async () => {
    const bus = new SystemLifecycleBus();
    const received: LifecycleActivityEvent[] = [];
    const dispose = attachSystemLifecycleStream((event) => received.push(event), bus);

    await bus.publish('config:applied', {
      proposalId: 'prop-live',
      subsystemId: 'llm-routes',
      appliedAt: '2026-09-26T00:00:00.000Z',
    });
    expect(received).toHaveLength(1);
    expect(received[0].event).toBe('config:applied');
    expect(received[0].payload).toEqual({
      proposalId: 'prop-live',
      subsystemId: 'llm-routes',
      appliedAt: '2026-09-26T00:00:00.000Z',
    });
    expect(typeof received[0].occurredAt).toBe('string');

    dispose();
    await bus.publish('grant:revoked', { namespace: 'config:routes' });
    expect(received).toHaveLength(1);
  });
});
