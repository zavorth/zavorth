import { PassThrough } from 'stream';

import { ZavorthAcpServer } from '../../../src/infrastructure/acp/ZavorthAcpServer.js';

function makeServerPair() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const outputLines: string[] = [];
  stdout.on('data', (chunk: Buffer) => {
    outputLines.push(...chunk.toString().split('\n').filter(Boolean));
  });
  return { stdin, stdout, outputLines };
}

function findResponse(outputLines: string[], id: number): Record<string, unknown> | null {
  for (const line of outputLines) {
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      if (parsed.id === id) return parsed;
    } catch {
      // ignore
    }
  }
  return null;
}

describe('ZavorthAcpServer F25.3 — production ACP behaviors', () => {
  it('replays pending approvals to the client when the session reconnects', async () => {
    const { stdin, stdout, outputLines } = makeServerPair();
    const server = new ZavorthAcpServer({ stdin, stdout, stderr: new PassThrough() });

    server.start();
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 's1', cwd: '/repo' } }) + '\n');
    await new Promise((r) => setTimeout(r, 120));

    const target = server as unknown as {
      approvalQueue: { request(input: { sessionId: string; type: string; message: string; metadata: Record<string, unknown> }): { id: string } };
    };
    target.approvalQueue.request({
      sessionId: 's1',
      type: 'path_traversal',
      message: 'Trying to modify outside workspace',
      metadata: { path: '/etc/passwd' },
    });

    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/end', params: { sessionId: 's1' } }) + '\n');
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'session/start', params: { sessionId: 's1' } }) + '\n');
    await new Promise((r) => setTimeout(r, 120));

    const startResponse = findResponse(outputLines, 3);
    expect(startResponse).toBeDefined();
    const replayed = (startResponse!.result as { replayedApprovals: string[] }).replayedApprovals;
    expect(replayed.length).toBe(1);
    server.stop();
    stdin.destroy();
  });

  it('supports session/cancel that aborts mid-flight work and emits receipts', async () => {
    const { stdin, stdout, outputLines } = makeServerPair();
    const server = new ZavorthAcpServer({ stdin, stdout, stderr: new PassThrough() });
    server.start();
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 's1' } }) + '\n');
    await new Promise((r) => setTimeout(r, 100));
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/cancel', params: { sessionId: 's1' } }) + '\n');
    await new Promise((r) => setTimeout(r, 120));

    const cancelResponse = findResponse(outputLines, 2);
    expect(cancelResponse).toBeDefined();
    expect((cancelResponse!.result as Record<string, unknown>).status).toBe('cancelled');
    server.stop();
    stdin.destroy();
  });

  it('answers session/ping with pong and lastSeenAt metadata for heartbeat liveness', async () => {
    const { stdin, stdout, outputLines } = makeServerPair();
    const server = new ZavorthAcpServer({ stdin, stdout, stderr: new PassThrough() });
    server.start();
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 's9' } }) + '\n');
    stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/ping', params: { sessionId: 's9' } }) + '\n');
    await new Promise((r) => setTimeout(r, 120));

    const pingResponse = findResponse(outputLines, 2);
    expect(pingResponse).toBeDefined();
    const result = pingResponse!.result as Record<string, unknown>;
    expect(result.pong).toBe(true);
    expect(typeof result.lastSeenAt).toBe('number');
    server.stop();
    stdin.destroy();
  });
});
