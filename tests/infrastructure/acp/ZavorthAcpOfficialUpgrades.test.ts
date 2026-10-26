/**
 * ACP official upgrades: durable approvals, mandatory confirmation relay,
 * in-flight cancellation, and active heartbeat with staleness drop.
 *
 * The approval queue rehydrates from the state file across restarts — a
 * crash never loses a pending approval. Every tool flagged
 * requiresConfirmation relays to the client before running; a denied call
 * never executes. A cancelled session aborts a tool already in flight and
 * records a cancel receipt distinct from a failure. Sessions missing two
 * heartbeats are dropped as stale.
 */

import { PassThrough } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthAcpServer } from '../../../src/infrastructure/acp/ZavorthAcpServer.js';
import { AcpApprovalQueue } from '../../../src/infrastructure/acp/AcpApprovalQueue.js';

type JsonObject = Record<string, unknown>;

function makeHarness(overrides: JsonObject = {}) {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const outputLines: string[] = [];
  stdout.on('data', (chunk: Buffer) => {
    for (const line of chunk.toString('utf-8').split('\n')) {
      const trimmed = line.trim();
      if (trimmed) outputLines.push(trimmed);
    }
  });
  const server = new ZavorthAcpServer({ stdin, stdout, stderr, ...overrides });
  void server.start();
  return { stdin, server, outputLines };
}

function findById(outputLines: string[], id: string | number): JsonObject | null {
  for (const line of [...outputLines].reverse()) {
    try {
      const parsed = JSON.parse(line) as JsonObject;
      if (parsed.id === id) return parsed;
    } catch {
      // Skip non-JSON noise
    }
  }
  return null;
}

function findByMethod(outputLines: string[], method: string): JsonObject | null {
  for (const line of [...outputLines].reverse()) {
    try {
      const parsed = JSON.parse(line) as JsonObject;
      if (parsed.method === method) return parsed;
    } catch {
      // Skip non-JSON noise
    }
  }
  return null;
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for the expected ACP message');
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

function send(stdin: PassThrough, payload: JsonObject): void {
  stdin.write(`${JSON.stringify(payload)}\n`);
}

describe('AcpApprovalQueue persistence', () => {
  it('rehydrates pending and decided approvals across restarts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-queue-'));
    const statePath = path.join(dir, 'acp-approvals.json');
    const first = new AcpApprovalQueue({ statePath });
    const pending = first.request({
      sessionId: 's1',
      type: 'tool_call',
      message: 'Confirm the gated tool',
      metadata: { toolName: 'gated' },
      toolName: 'gated',
    });
    const decided = first.request({
      sessionId: 's1',
      type: 'tool_call',
      message: 'Already decided',
      metadata: {},
    });
    first.decide(decided.id, true);

    const second = new AcpApprovalQueue({ statePath });
    expect(second.byId(pending.id)?.status).toBe('pending');
    expect(second.pendingForSession('s1').map((record) => record.id)).toEqual([pending.id]);
    expect(second.byId(decided.id)?.status).toBe('approved');

    second.decide(pending.id, false);
    const third = new AcpApprovalQueue({ statePath });
    expect(third.byId(pending.id)?.status).toBe('denied');
  });
});

describe('ACP confirmation relay and cancellation', () => {
  const buildRegistry = (gated: string[]) => ({
    getTool: (name: string) => ({
      name,
      description: `test tool ${name}`,
      parameters: { type: 'object' as const, properties: {} },
      execute: async () => 'never called directly',
      getDefinition: () => ({ name, description: '', parameters: { type: 'object' as const, properties: {} } }),
    }),
    getAllTools: () => [],
    getToolSecurityDefinition: (name: string) => ({ requiresConfirmation: gated.includes(name) }),
  });

  const buildHarness = () => ({
    evaluateAutoApproval: async () => ({ autoApproved: false }),
    recordDecisionReceipt: async () => ({ receiptId: 'relay-receipt' }),
    concedeGrant: async () => undefined,
  });

  it('refuses to run a requiresConfirmation tool when the client denies', async () => {
    const executed: string[] = [];
    const toolExecutor = {
      executeTool: async (name: string) => {
        executed.push(name);
        return 'done';
      },
    };
    const { stdin, server, outputLines } = makeHarness({
      toolRegistry: buildRegistry(['gated_tool']),
      toolExecutor,
      harness: buildHarness(),
    });
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/new', params: { sessionId: 'relay-session' } });
      send(stdin, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'gated_tool', arguments: {} } });

      await waitFor(() => findByMethod(outputLines, 'client:requestElevatedApproval') !== null);
      const relayRequest = findByMethod(outputLines, 'client:requestElevatedApproval') as { id: string };
      send(stdin, { jsonrpc: '2.0', id: relayRequest.id, result: { approved: false } });

      await waitFor(() => findById(outputLines, 2) !== null);
      const callResponse = findById(outputLines, 2) as { result: { content: Array<{ text: string }> } };
      expect(callResponse.result.content[0].text).toContain('did not run');
      expect(executed).toEqual([]);
      expect(outputLines.some((line) => line.includes('"status":"denied"') || line.includes('"status": "denied"'))).toBe(true);
    } finally {
      server.stop();
      stdin.destroy();
    }
  });

  it('runs a requiresConfirmation tool after the client approves', async () => {
    const executed: string[] = [];
    const toolExecutor = {
      executeTool: async (name: string) => {
        executed.push(name);
        return 'gated tool ran';
      },
    };
    const { stdin, server, outputLines } = makeHarness({
      toolRegistry: buildRegistry(['gated_tool']),
      toolExecutor,
      harness: buildHarness(),
    });
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'approve-session' } });
      send(stdin, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'gated_tool', arguments: {} } });

      await waitFor(() => findByMethod(outputLines, 'client:requestElevatedApproval') !== null);
      const relayRequest = findByMethod(outputLines, 'client:requestElevatedApproval') as { id: string };
      send(stdin, { jsonrpc: '2.0', id: relayRequest.id, result: { approved: true } });

      await waitFor(() => findById(outputLines, 2) !== null);
      const callResponse = findById(outputLines, 2) as { result: { content: Array<{ text: string }> } };
      expect(executed).toEqual(['gated_tool']);
      expect(callResponse.result.content[0].text).toBe('gated tool ran');
    } finally {
      server.stop();
      stdin.destroy();
    }
  });

  it('runs a non-gated tool without any client relay', async () => {
    const executed: string[] = [];
    const toolExecutor = {
      executeTool: async (name: string) => {
        executed.push(name);
        return 'free tool ran';
      },
    };
    const { stdin, server, outputLines } = makeHarness({
      toolRegistry: buildRegistry(['gated_tool']),
      toolExecutor,
      harness: buildHarness(),
    });
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'free-session' } });
      send(stdin, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'free_tool', arguments: {} } });

      await waitFor(() => findById(outputLines, 2) !== null);
      expect(executed).toEqual(['free_tool']);
      expect(findByMethod(outputLines, 'client:requestElevatedApproval')).toBeNull();
    } finally {
      server.stop();
      stdin.destroy();
    }
  });

  it('cancels a tool in flight and records a cancel receipt', async () => {
    const toolExecutor = {
      executeTool: (name: string, _args: unknown, options?: { signal?: AbortSignal }) =>
        new Promise<string>((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('cancelled while in flight', 'AbortError')),
            { once: true },
          );
        }),
    };
    const { stdin, server, outputLines } = makeHarness({
      toolRegistry: buildRegistry([]),
      toolExecutor,
    });
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'cancel-session' } });
      send(stdin, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'slow_tool', arguments: {} } });

      await new Promise((resolve) => setTimeout(resolve, 120));
      send(stdin, { jsonrpc: '2.0', id: 3, method: 'session/cancel', params: { sessionId: 'cancel-session' } });

      await waitFor(() => findById(outputLines, 2) !== null);
      const callResponse = findById(outputLines, 2) as { result: { content: Array<{ text: string }> } };
      expect(callResponse.result.content[0].text).toContain('cancelled');
      expect(outputLines.some((line) => line.includes('"status":"cancelled"') || line.includes('"status": "cancelled"'))).toBe(true);
    } finally {
      server.stop();
      stdin.destroy();
    }
  });

  it('drops a session as stale after two missed heartbeats', async () => {
    const { stdin, server, outputLines } = makeHarness({ heartbeatIntervalMs: 50 });
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'hb-session' } });
      await waitFor(() => outputLines.some((line) => line.includes('"stale"')), 4000);
      expect(outputLines.some((line) => line.includes('"status":"stale"') || line.includes('"status": "stale"'))).toBe(true);
    } finally {
      server.stop();
      stdin.destroy();
    }
  });

  it('serves the official fs/read_text_file method within the session cwd', async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-fs-'));
    fs.writeFileSync(path.join(cwd, 'note.txt'), 'hello official protocol', 'utf-8');
    const { stdin, server, outputLines } = makeHarness({});
    try {
      send(stdin, { jsonrpc: '2.0', id: 1, method: 'session/new', params: { sessionId: 'fs-session', cwd } });
      send(stdin, { jsonrpc: '2.0', id: 2, method: 'fs/read_text_file', params: { sessionId: 'fs-session', path: 'note.txt' } });

      await waitFor(() => findById(outputLines, 2) !== null);
      const readResponse = findById(outputLines, 2) as { result: { content: string } };
      expect(readResponse.result.content).toBe('hello official protocol');

      send(stdin, { jsonrpc: '2.0', id: 3, method: 'fs/read_text_file', params: { sessionId: 'fs-session', path: '../escape.txt' } });
      await waitFor(() => findById(outputLines, 3) !== null);
      const escapeResponse = findById(outputLines, 3) as { error: { message: string } };
      expect(escapeResponse.error.message).toContain('escapes the session cwd');
    } finally {
      server.stop();
      stdin.destroy();
    }
  });
});
