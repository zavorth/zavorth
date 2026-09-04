import { createIsolatedTerminalSession } from '../../../apps/zavorth-control-vite-shell/src/components/terminal/isolated-terminal.factory.js';
import type { PtyOutputChunk, PtyTransportPort } from '../../../apps/zavorth-control-vite-shell/src/components/terminal/terminal-session.port.js';
import { appendTranscriptChunk, tailTranscript } from '../../../apps/zavorth-control-vite-shell/src/components/terminal/terminal-transcript.js';

function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for terminal condition.'));
      }
    }, 10);
  });
}

describe('terminal transcript buffer', () => {
  it('joins partial chunks onto the last line', () => {
    let lines: readonly string[] = [];
    lines = appendTranscriptChunk(lines, 'hello ', 100);
    lines = appendTranscriptChunk(lines, 'world\nnext', 100);
    expect(lines).toEqual(['hello world', 'next']);
  });

  it('caps at maxLines', () => {
    let lines: readonly string[] = [];
    for (let index = 0; index < 10; index += 1) lines = appendTranscriptChunk(lines, `l${index}\n`, 5);
    expect(lines.length).toBeLessThanOrEqual(5);
    expect(tailTranscript(lines, 2).length).toBe(2);
    expect(tailTranscript(lines, 0)).toEqual([]);
  });
});

describe('createIsolatedTerminalSession', () => {
  it('polls with its own cursor and isolates instances', async () => {
    const chunks: PtyOutputChunk[] = [
      { seq: 1, data: 'one\n' },
      { seq: 2, data: 'two\n' },
    ];
    const transport: PtyTransportPort = {
      fetchOutput: async (_sessionId: string, afterSeq: number): Promise<readonly PtyOutputChunk[]> =>
        chunks.filter((chunk) => chunk.seq > afterSeq),
      writeInput: async (): Promise<{ accepted: boolean }> => ({ accepted: true }),
    };
    const first = createIsolatedTerminalSession({ sessionId: 'a', transport, pollIntervalMs: 10 });
    const second = createIsolatedTerminalSession({ sessionId: 'b', transport, pollIntervalMs: 10 });
    first.start();
    second.start();
    await waitFor(() => first.readSnapshot().lastSeq === 2 && second.readSnapshot().lastSeq === 2);
    expect(first.readTail(10)).toEqual(['one', 'two', '']);
    expect(second.readSnapshot().status).toBe('live');
    first.stop();
    second.stop();
    expect(first.readSnapshot().status).toBe('closed');
  });

  it('backs off and reports errors without throwing', async () => {
    const transport: PtyTransportPort = {
      fetchOutput: async (): Promise<readonly PtyOutputChunk[]> => {
        throw new Error('backend down');
      },
      writeInput: async (): Promise<{ accepted: boolean }> => ({ accepted: false }),
    };
    const session = createIsolatedTerminalSession({ sessionId: 'x', transport, pollIntervalMs: 10, maxBackoffMs: 20 });
    session.start();
    await waitFor(() => session.readSnapshot().status === 'error');
    expect(session.readSnapshot().error).toBe('backend down');
    await expect(session.write('ls')).resolves.toBe(false);
    session.stop();
  });
});
