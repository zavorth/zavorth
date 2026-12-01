import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  LlmReplayDriver,
  ReplayExhaustedError,
  ReplayMismatchError,
} from '../../../../src/domain/observability/replay/LlmReplayDriver.js';
import { SessionSnapshotRecorder } from '../../../../src/domain/observability/replay/SessionSnapshotRecorder.js';
import type { ChatMessage } from '../../../../src/domain/shared/ports/executionPorts.js';

describe('SessionSnapshotRecorder & LlmReplayDriver offline multi-turn CI replay', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-replay-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('scrubs inline credentials, sensitive keys, and AbortSignal before persisting snapshots', () => {
    let tick = 0;
    const recorder = new SessionSnapshotRecorder({
      sessionId: 'ci-replay-sanitize',
      now: () => new Date(1_760_000_000_000 + ++tick * 1000),
      metadata: {
        apiKey: 'secret-root-key-value',
        environmentLabel: 'ci-offline',
      },
    });

    const controller = new AbortController();
    const requestMessages: ChatMessage[] = [
      { role: 'system', content: 'You are a coding assistant.' },
      {
        role: 'user',
        content: 'Read config with Authorization: Bearer top_secret_bearer_token_99887766',
      },
    ];

    recorder.recordTurn({
      requestMessages,
      options: {
        modelName: 'test-model',
        signal: controller.signal,
        temperature: 0,
      },
      response: {
        content: 'Checked.',
        toolCalls: [
          {
            id: 'tc-1',
            name: 'read_config',
            arguments: {
              path: 'settings.json',
              accessToken: 'super_secret_access_token_xyz',
            },
          },
        ],
        finishReason: 'tool_calls',
        tokens: { input: 42, output: 12 },
      },
      metadata: {
        client_secret: 'client-secret-value-abc',
      },
    });

    // Mutate caller structures after recording to verify snapshot isolation.
    requestMessages[1]!.content = 'MUTATED AFTER RECORDING';

    const snapshot = recorder.exportSnapshot();
    const rawJson = recorder.serializePrettySnapshot();

    expect(snapshot.sanitized).toBe(true);
    expect(snapshot.redactionCount).toBeGreaterThanOrEqual(4);
    expect(rawJson).not.toContain('secret-root-key-value');
    expect(rawJson).not.toContain('top_secret_bearer_token_99887766');
    expect(rawJson).not.toContain('super_secret_access_token_xyz');
    expect(rawJson).not.toContain('client-secret-value-abc');
    expect(rawJson).not.toContain('MUTATED AFTER RECORDING');
    expect(rawJson).toContain('[redacted-field]');
    expect(snapshot.turns[0]?.options?.signal).toBeUndefined();
  });

  it('replays multi-turn tool and synthesis conversations deterministically offline and via file', async () => {
    const recorder = new SessionSnapshotRecorder({
      sessionId: 'ci-multi-turn',
      now: () => new Date('2026-11-18T00:00:00.000Z'),
    });

    recorder.recordTurn({
      requestMessages: [
        { role: 'system', content: 'Stable system prefix' },
        { role: 'user', content: 'Inspect package health' },
      ],
      response: {
        content: null,
        toolCalls: [{ id: 'call-1', name: 'run_check', arguments: { target: 'tests' } }],
        finishReason: 'tool_calls',
        tokens: { input: 50, output: 15, cacheRead: 30 },
      },
    });

    recorder.recordTurn({
      requestMessages: [
        { role: 'system', content: 'Stable system prefix' },
        { role: 'user', content: 'Inspect package health' },
        { role: 'assistant', content: 'Running run_check' },
        { role: 'tool', name: 'run_check', toolCallId: 'call-1', content: 'All 12 checks passed.' },
      ],
      response: {
        content: 'Verification complete: all 12 checks passed.',
        toolCalls: [],
        finishReason: 'stop',
        tokens: { input: 90, output: 14, cacheRead: 50 },
      },
    });

    const snapshotFile = path.join(tempDir, 'session-snapshot.json');
    await fs.writeFile(snapshotFile, recorder.serializePrettySnapshot(), 'utf8');

    const driver = await LlmReplayDriver.loadFromFile(snapshotFile, {
      matchMode: 'user-tail',
      streamChunkChars: 12,
    });
    expect(driver.name).toBe('replay-driver');
    expect(driver.remainingTurns).toBe(2);

    const turn1 = await driver.chat([
      { role: 'system', content: 'Stable system prefix' },
      { role: 'user', content: 'Inspect package health' },
    ]);
    expect(turn1.toolCalls).toEqual([
      { id: 'call-1', name: 'run_check', arguments: { target: 'tests' } },
    ]);
    expect(driver.remainingTurns).toBe(1);

    const events: string[] = [];
    let streamedFinal = '';
    for await (const event of driver.streamChat([
      { role: 'system', content: 'Stable system prefix' },
      { role: 'user', content: 'Inspect package health' },
      { role: 'assistant', content: 'Running run_check' },
      { role: 'tool', name: 'run_check', toolCallId: 'call-1', content: 'All 12 checks passed.' },
    ])) {
      events.push(event.type);
      if (event.type === 'done' && event.response) {
        streamedFinal = event.response.content ?? '';
      }
    }

    expect(events[0]).toBe('start');
    expect(events).toContain('delta');
    expect(events[events.length - 1]).toBe('done');
    expect(streamedFinal).toBe('Verification complete: all 12 checks passed.');
    expect(driver.remainingTurns).toBe(0);

    await expect(
      driver.chat([{ role: 'user', content: 'Unrecorded extra turn' }]),
    ).rejects.toThrow(ReplayExhaustedError);

    driver.reset();
    expect(driver.remainingTurns).toBe(2);

    await expect(
      driver.chat([
        { role: 'system', content: 'Stable system prefix' },
        { role: 'user', content: 'Different prompt triggers drift alert' },
      ]),
    ).rejects.toThrow(ReplayMismatchError);
  });

  it('refuses unsanitized snapshot payloads', () => {
    expect(() =>
      SessionSnapshotRecorder.validateSnapshot({
        schemaVersion: 1,
        sessionId: 'unsafe',
        recordedAtIso: '2026-11-18T00:00:00.000Z',
        sanitized: false,
        redactionCount: 0,
        turns: [],
      }),
    ).toThrow('Refusing unsanitized session snapshot');
  });
});
