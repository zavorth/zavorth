import fs from 'fs';
import os from 'os';
import path from 'path';
import { PassThrough } from 'stream';

import { ZavorthAcpServer } from '../../src/acp/ZavorthAcpServer.js';

type JsonRecord = Record<string, unknown>;

function createServerPair() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();

  const outputLines: string[] = [];
  stdout.on('data', (chunk: Buffer) => {
    const lines = chunk.toString().split('\n').filter(Boolean);
    outputLines.push(...lines);
  });

  const server = new ZavorthAcpServer({ stdin, stdout, stderr });
  return { server, stdin, stdout, stderr, outputLines };
}

function send(stdin: PassThrough, id: number, method: string, params?: JsonRecord): void {
  stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params } satisfies JsonRecord)}\n`);
}

function findById(outputLines: string[], id: number): JsonRecord | null {
  for (const line of outputLines) {
    try {
      const parsed = JSON.parse(line) as JsonRecord;
      if (parsed.id === id) return parsed;
    } catch {
      continue;
    }
  }
  return null;
}

async function waitFor(
  outputLines: string[],
  predicate: (parsed: JsonRecord) => boolean,
  timeoutMs = 5000,
): Promise<JsonRecord> {
  const startedAt = Date.now();
  for (;;) {
    for (const line of outputLines) {
      try {
        const parsed = JSON.parse(line) as JsonRecord;
        if (predicate(parsed)) return parsed;
      } catch {
        continue;
      }
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Timed out waiting for server output (${outputLines.length} lines)`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe('ZavorthAcpServer approvals (F25.3)', () => {
  it('should answer session/ping with liveness', async () => {
    const { server, stdin, outputLines } = createServerPair();

    server.start();
    send(stdin, 1, 'session/start', { sessionId: 'ping-1' });
    send(stdin, 2, 'session/ping', { sessionId: 'ping-1' });

    const ping = await waitFor(outputLines, (parsed) => parsed.id === 2);
    const result = ping.result as JsonRecord;
    expect(result.pong).toBe(true);
    expect(result.sessionId).toBe('ping-1');
    expect(result.active).toBe(true);
    expect(result.idleMs as number).toBeGreaterThanOrEqual(0);

    server.stop();
    stdin.destroy();
  });

  it('should cancel a session and refuse further work on it', async () => {
    const { server, stdin, outputLines } = createServerPair();

    server.start();
    send(stdin, 1, 'session/start', { sessionId: 'cancel-1' });
    send(stdin, 2, 'session/cancel', { sessionId: 'cancel-1' });
    send(stdin, 3, 'message/send', { sessionId: 'cancel-1', content: 'hello' });

    const cancelled = await waitFor(outputLines, (parsed) => parsed.id === 2);
    expect((cancelled.result as JsonRecord).status).toBe('cancelled');

    const refused = await waitFor(outputLines, (parsed) => parsed.id === 3);
    expect(refused.error).toBeDefined();

    server.stop();
    stdin.destroy();
  });

  it('should replay a pending approval on session/start and decide it once', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-acp-approval-'));
    fs.writeFileSync(path.join(tmpDir, 'big.bin'), Buffer.alloc(6 * 1024 * 1024, 7));
    const { server, stdin, outputLines } = createServerPair();

    try {
      server.start();
      send(stdin, 1, 'session/start', { sessionId: 'replay-1', cwd: tmpDir });
      send(stdin, 2, 'tools/call', { name: 'Read', arguments: { path: 'big.bin' } });

      const approvalRequest = await waitFor(
        outputLines,
        (parsed) => parsed.method === 'client:requestElevatedApproval',
      );
      const approvalParams = approvalRequest.params as JsonRecord;
      expect(typeof approvalParams.approvalId).toBe('string');
      const approvalId = approvalParams.approvalId as string;

      send(stdin, 3, 'session/start', { sessionId: 'replay-1', cwd: tmpDir });
      const restarted = await waitFor(outputLines, (parsed) => parsed.id === 3);
      expect((restarted.result as JsonRecord).replayedApprovals).toEqual([approvalId]);

      const reoffer = await waitFor(
        outputLines,
        (parsed) =>
          parsed.method === 'approval/event' &&
          ((parsed.params as JsonRecord).approvalId as string) === approvalId,
      );
      const reofferParams = reoffer.params as JsonRecord;
      expect(reofferParams.approvalId).toBe(approvalId);
      expect(reofferParams.reoffered).toBe(true);

      stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: approvalRequest.id,
          result: { approved: true },
        })}\n`,
      );

      const callResult = await waitFor(outputLines, (parsed) => parsed.id === 2);
      expect(callResult.error).toBeUndefined();
      const content = (
        (callResult.result as JsonRecord).content as Array<JsonRecord>
      )[0].text as string;
      expect(content.length).toBeGreaterThan(0);
    } finally {
      server.stop();
      stdin.destroy();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
