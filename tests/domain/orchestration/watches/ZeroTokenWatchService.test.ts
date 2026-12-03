import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { ZeroTokenWatchService } from '../../../../src/domain/orchestration/watches/ZeroTokenWatchService.js';

describe('ZeroTokenWatchService', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-zero-watch-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('rejects invalid watch configurations at registration boundary', () => {
    const service = new ZeroTokenWatchService();

    expect(() =>
      service.registerWatch({ id: ' ', kind: 'file', target: 'a.txt', maxWakes: 1 }),
    ).toThrow('non-empty string');

    expect(() =>
      service.registerWatch({ id: 'w1', kind: 'port', target: 'bad', port: 70000, maxWakes: 1 }),
    ).toThrow('valid TCP port');

    expect(() =>
      service.registerWatch({ id: 'w2', kind: 'file', target: 'a.txt', maxWakes: -1 }),
    ).toThrow('non-negative integer');
  });

  it('triggers zero wakes while file content is unchanged and wakes once on change', async () => {
    const targetFile = path.join(tempDir, 'status.txt');
    await fs.writeFile(targetFile, 'steady', 'utf8');

    const wakes: string[] = [];
    const service = new ZeroTokenWatchService({
      onWake: (result) => {
        wakes.push(`${result.watchId}:${result.wakeCount}`);
      },
    });
    service.registerWatch({
      id: 'status-file',
      kind: 'file',
      target: targetFile,
      maxWakes: 5,
    });

    const first = await service.evaluateWatch('status-file', 100);
    expect(first.changed).toBe(false);
    expect(first.wakeAllowed).toBe(false);
    expect(first.suppressedReason).toBe('unchanged');
    expect(first.llmCallsTriggered).toBe(0);

    const second = await service.evaluateWatch('status-file', 200);
    expect(second.changed).toBe(false);
    expect(second.wakeAllowed).toBe(false);
    expect(wakes).toEqual([]);

    await fs.writeFile(targetFile, 'changed-payload', 'utf8');
    const third = await service.evaluateWatch('status-file', 300);
    expect(third.changed).toBe(true);
    expect(third.wakeAllowed).toBe(true);
    expect(third.wakeCount).toBe(1);
    expect(third.llmCallsTriggered).toBe(0);
    expect(wakes).toEqual(['status-file:1']);

    const fourth = await service.evaluateWatch('status-file', 400);
    expect(fourth.changed).toBe(false);
    expect(fourth.wakeAllowed).toBe(false);
  });

  it('detects real TCP loopback port availability changes with zero unchanged wakes', async () => {
    const probeServer = net.createServer();
    await new Promise<void>((resolve) => probeServer.listen(0, '127.0.0.1', resolve));
    const address = probeServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected ephemeral TCP port address.');
    }
    const port = address.port;
    await new Promise<void>((resolve) => probeServer.close(() => resolve()));

    const service = new ZeroTokenWatchService();
    service.registerWatch({
      id: 'local-port',
      kind: 'port',
      target: String(port),
      host: '127.0.0.1',
      port,
      timeoutMs: 500,
      maxWakes: 3,
    });

    await service.initializeBaseline('local-port');
    const closedAgain = await service.evaluateWatch('local-port', 10);
    expect(closedAgain.wakeAllowed).toBe(false);
    expect(closedAgain.suppressedReason).toBe('unchanged');

    const activeServer = net.createServer();
    await new Promise<void>((resolve) => activeServer.listen(port, '127.0.0.1', resolve));
    try {
      const opened = await service.evaluateWatch('local-port', 20);
      expect(opened.changed).toBe(true);
      expect(opened.wakeAllowed).toBe(true);
      expect(opened.detail).toContain(':open');

      const steadyOpen = await service.evaluateWatch('local-port', 30);
      expect(steadyOpen.wakeAllowed).toBe(false);
      expect(steadyOpen.suppressedReason).toBe('unchanged');
    } finally {
      await new Promise<void>((resolve) => activeServer.close(() => resolve()));
    }
  });

  it('detects real command output changes via non-shell child execution', async () => {
    const backingFile = path.join(tempDir, 'cmd-state.txt');
    await fs.writeFile(backingFile, 'v1', 'utf8');

    const service = new ZeroTokenWatchService();
    service.registerWatch({
      id: 'cmd-watch',
      kind: 'command',
      target: process.execPath,
      args: [
        '-e',
        `const fs = require('node:fs'); process.stdout.write(fs.readFileSync(${JSON.stringify(backingFile)}, 'utf8'));`,
      ],
      maxWakes: 4,
    });

    await service.initializeBaseline('cmd-watch');
    const same = await service.evaluateWatch('cmd-watch', 100);
    expect(same.wakeAllowed).toBe(false);
    expect(same.suppressedReason).toBe('unchanged');

    await fs.writeFile(backingFile, 'v2', 'utf8');
    const updated = await service.evaluateWatch('cmd-watch', 200);
    expect(updated.changed).toBe(true);
    expect(updated.wakeAllowed).toBe(true);
    expect(updated.wakeCount).toBe(1);
  });

  it('absorbs rapid bursts with debounce, enforces cooldown, and enforces maxWakes cap', async () => {
    let probeOutput = 'd0';
    let currentTime = 1000;
    const service = new ZeroTokenWatchService({
      now: () => currentTime,
      probes: {
        probeFile: async () => ({ digest: `hash:${probeOutput}`, detail: probeOutput }),
      },
    });

    service.registerWatch({
      id: 'burst-watch',
      kind: 'file',
      target: 'virtual.txt',
      debounceMs: 500,
      cooldownMs: 1000,
      maxWakes: 2,
    });

    await service.initializeBaseline('burst-watch');

    probeOutput = 'd1';
    currentTime = 1100;
    const burst1 = await service.evaluateWatch('burst-watch');
    expect(burst1.wakeAllowed).toBe(false);
    expect(burst1.suppressedReason).toBe('debounce');

    probeOutput = 'd2';
    currentTime = 1300;
    const burst2 = await service.evaluateWatch('burst-watch');
    expect(burst2.wakeAllowed).toBe(false);
    expect(burst2.suppressedReason).toBe('debounce');

    currentTime = 1600;
    const beforeDebounceElapsed = await service.evaluateWatch('burst-watch');
    expect(beforeDebounceElapsed.wakeAllowed).toBe(false);
    expect(beforeDebounceElapsed.suppressedReason).toBe('debounce');

    currentTime = 1800;
    const wake1 = await service.evaluateWatch('burst-watch');
    expect(wake1.wakeAllowed).toBe(true);
    expect(wake1.wakeCount).toBe(1);

    probeOutput = 'd3';
    currentTime = 1900;
    const debounceDuringCooldown = await service.evaluateWatch('burst-watch');
    expect(debounceDuringCooldown.suppressedReason).toBe('debounce');

    currentTime = 2400;
    const stillInCooldown = await service.evaluateWatch('burst-watch');
    expect(stillInCooldown.wakeAllowed).toBe(false);
    expect(stillInCooldown.suppressedReason).toBe('cooldown');

    currentTime = 2850;
    const wake2 = await service.evaluateWatch('burst-watch');
    expect(wake2.wakeAllowed).toBe(true);
    expect(wake2.wakeCount).toBe(2);
    expect(wake2.remainingWakes).toBe(0);

    probeOutput = 'd4';
    currentTime = 5000;
    const capped = await service.evaluateWatch('burst-watch');
    expect(capped.changed).toBe(true);
    expect(capped.wakeAllowed).toBe(false);
    expect(capped.suppressedReason).toBe('max-wakes-reached');
    expect(capped.remainingWakes).toBe(0);
  });

  it('re-baselines at turn end so self-edits do not trigger a wake loop', async () => {
    const editedFile = path.join(tempDir, 'agent-owned.txt');
    await fs.writeFile(editedFile, 'before-turn', 'utf8');

    const service = new ZeroTokenWatchService();
    service.registerWatch({
      id: 'self-edit',
      kind: 'file',
      target: editedFile,
      maxWakes: 5,
    });
    await service.initializeBaseline('self-edit');

    // Simulate agent turn modifying the watched file.
    await fs.writeFile(editedFile, 'edited-during-agent-turn', 'utf8');
    await service.rebaselineAfterTurn('self-edit');

    const afterTurnPoll = await service.evaluateWatch('self-edit');
    expect(afterTurnPoll.changed).toBe(false);
    expect(afterTurnPoll.wakeAllowed).toBe(false);
    expect(afterTurnPoll.suppressedReason).toBe('unchanged');
    expect(afterTurnPoll.wakeCount).toBe(0);
    expect(service.getWatchState('self-edit')?.lastRebaselinedAtMs).not.toBeNull();
  });
});
