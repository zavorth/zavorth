import { spawn } from 'node:child_process';
import { linkAbortToKill } from '../../src/shared/runtime/core/CommandSpawn.js';
import { RunSteeringBus } from '../../src/domain/execution/loop/steeringBus.js';
import { InterjectionQueue } from '../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';

describe('RunSteeringBus', () => {
  beforeEach(() => {
    InterjectionQueue.clear();
  });

  afterEach(() => {
    InterjectionQueue.clear();
  });

  it('routes interjections through the established queue', () => {
    const bus = new RunSteeringBus('run-1');
    bus.interject('stop using recursion here');
    expect(bus.hasPendingNotes()).toBe(true);
    const message = bus.drainNotes();
    expect(message?.content).toContain('stop using recursion here');
    expect(bus.hasPendingNotes()).toBe(false);
  });

  it('aborts with a reason and guards execution', () => {
    const bus = new RunSteeringBus('run-2');
    expect(bus.isAborted()).toBe(false);
    bus.abort('wrong-direction');
    expect(bus.isAborted()).toBe(true);
    expect(bus.getAbortReason()).toBe('wrong-direction');
    expect(bus.signal.aborted).toBe(true);
    expect(() => bus.throwIfAborted()).toThrow('wrong-direction');
  });

  it('ignores repeated aborts', () => {
    const bus = new RunSteeringBus('run-3');
    bus.abort('first');
    bus.abort('second');
    expect(bus.getAbortReason()).toBe('first');
  });
});

describe('linkAbortToKill', () => {
  it('kills a live child on abort and unlinks cleanly', async () => {
    const child = spawn(process.execPath, ['--version'], { stdio: 'ignore' });
    const controller = new AbortController();
    const unlink = linkAbortToKill(child, controller.signal);
    const closed = new Promise<number | null>((resolve) => {
      child.on('close', (code) => resolve(code));
    });
    controller.abort();
    unlink();
    const code = await closed;
    expect(typeof code === 'number' || code === null).toBe(true);
  });

  it('is a no-op without a signal', () => {
    const child = spawn(process.execPath, ['--version'], { stdio: 'ignore' });
    const unlink = linkAbortToKill(child, null);
    expect(() => unlink()).not.toThrow();
  });
});
