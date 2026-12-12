import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { SessionEventLog } from '../../../src/domain/sessions/infrastructure/SessionEventLog.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('SessionEventLog & deriveMessages', () => {
  it('appends versioned JSONL events and deterministically folds them into frozen messages', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-evlog-'));
    tempDirs.push(dir);

    const log = new SessionEventLog(dir);
    log.append('sess-1', { kind: 'turn.user', messageId: 'm1', content: 'Run tests' });
    log.append('sess-1', { kind: 'turn.assistant_delta', messageId: 'm2', delta: 'Running ' });
    log.append('sess-1', {
      kind: 'tool.call',
      messageId: 'm2',
      callId: 'c1',
      toolName: 'run_command',
      status: 'completed',
      summary: '4 passed',
    });
    log.append('sess-1', { kind: 'turn.assistant_complete', messageId: 'm2', content: 'Running complete: 4 passed.' });

    const reloaded = new SessionEventLog(dir);
    const messages = reloaded.deriveConversationMessages('sess-1');
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('user');
    expect(messages[0]?.content).toBe('Run tests');
    expect(messages[1]?.role).toBe('assistant');
    expect(messages[1]?.finalized).toBe(true);
    expect(messages[1]?.content).toBe('Running complete: 4 passed.');
    expect(messages[1]?.toolCalls[0]?.toolName).toBe('run_command');
    expect(Object.isFrozen(messages[1])).toBe(true);
  });
});
