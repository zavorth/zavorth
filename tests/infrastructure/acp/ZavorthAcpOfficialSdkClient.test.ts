/**
 * Official ACP SDK client speaking JSON-RPC wire format with the server:
 * handshake, prompt turn with session/update notifications, and the
 * session/request_permission round trip for gated tools.
 */
import { PassThrough, Readable, Writable } from 'node:stream';
import * as acp from '@agentclientprotocol/sdk';
import { ZavorthAcpServer } from '../../../src/infrastructure/acp/ZavorthAcpServer.js';

jest.setTimeout(20000);

type PermissionAnswer = 'allow_once' | 'reject_once' | 'cancelled';

interface Probe {
  permissions: unknown[];
  updates: unknown[];
  answer: PermissionAnswer;
}

type UpdateLike = { update?: { sessionUpdate?: string; content?: { text?: string } } };

function collectedText(updates: unknown[]): string {
  return updates
    .map((entry) => entry as UpdateLike)
    .filter((entry) => entry.update?.sessionUpdate === 'agent_message_chunk')
    .map((entry) => entry.update?.content?.text ?? '')
    .join('');
}

function makeClient(probe: Probe): acp.Client {
  return {
    async sessionUpdate(params) {
      probe.updates.push(params);
    },
    async requestPermission(params) {
      probe.permissions.push(params);
      if (probe.answer === 'cancelled') {
        return { outcome: { outcome: 'cancelled' } };
      }
      return { outcome: { outcome: 'selected', optionId: probe.answer } };
    },
    async readTextFile() {
      return { content: '' };
    },
    async writeTextFile() {
      return {};
    },
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

describe('official ACP SDK client', () => {
  const teardowns: Array<() => void> = [];

  afterEach(() => {
    while (teardowns.length > 0) {
      const stop = teardowns.pop();
      try {
        stop?.();
      } catch {
        // Already stopped
      }
    }
  });

  function connect(probe: Probe) {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const server = new ZavorthAcpServer({ stdin, stdout, stderr });
    void server.start();
    const stream = acp.ndJsonStream(Writable.toWeb(stdin), Readable.toWeb(stdout));
    const connection = new acp.ClientSideConnection(() => makeClient(probe), stream);
    teardowns.push(() => {
      server.stop();
      stdin.destroy();
      stdout.destroy();
      stderr.destroy();
    });
    return { server, connection };
  }

  async function handshake(connection: acp.ClientSideConnection): Promise<string> {
    const init = await withTimeout(
      connection.initialize({
        protocolVersion: acp.PROTOCOL_VERSION,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: false } },
      }),
      8000,
      'initialize',
    );
    expect(init.protocolVersion).toBe(acp.PROTOCOL_VERSION);
    expect(init.agentInfo?.name).toBeTruthy();

    const session = await withTimeout(
      connection.newSession({ cwd: process.cwd(), mcpServers: [] }),
      8000,
      'newSession',
    );
    expect(session.sessionId).toBeTruthy();
    return session.sessionId;
  }

  it('completes a prompt turn with session/update notifications', async () => {
    const probe: Probe = { permissions: [], updates: [], answer: 'allow_once' };
    const { connection } = connect(probe);
    const sessionId = await handshake(connection);

    const result = await withTimeout(
      connection.prompt({
        sessionId,
        prompt: [{ type: 'text', text: 'use sdk_probe {"msg":"hello"}' }],
      }),
      8000,
      'prompt',
    );

    expect(result.stopReason).toBe('end_turn');
    const text = collectedText(probe.updates);
    expect(text).toContain('sdk_probe');
    expect(probe.permissions).toHaveLength(0);
  });

  it('relays a gated tool through session/request_permission and runs it on allow', async () => {
    const probe: Probe = { permissions: [], updates: [], answer: 'allow_once' };
    const { connection } = connect(probe);
    const sessionId = await handshake(connection);

    const result = await withTimeout(
      connection.prompt({
        sessionId,
        prompt: [{ type: 'text', text: 'use Write {"path":"sdk-permission-probe.txt"}' }],
      }),
      8000,
      'prompt',
    );

    expect(result.stopReason).toBe('end_turn');
    expect(collectedText(probe.updates)).toContain('Write approval required');
    expect(probe.permissions).toHaveLength(1);

    const permission = probe.permissions[0] as {
      sessionId: string;
      options: Array<{ optionId: string; kind: string; name: string }>;
      toolCall: { title?: string; toolCallId?: string };
    };
    expect(permission.sessionId).toBe(sessionId);
    expect(permission.options.map((option) => option.kind)).toEqual([
      'allow_once',
      'allow_always',
      'reject_once',
    ]);
    expect(String(permission.toolCall.title)).toContain('Write');
  });

  it('does not run a gated tool when the operator rejects', async () => {
    const probe: Probe = { permissions: [], updates: [], answer: 'reject_once' };
    const { connection } = connect(probe);
    const sessionId = await handshake(connection);

    const result = await withTimeout(
      connection.prompt({
        sessionId,
        prompt: [{ type: 'text', text: 'use Write {"path":"sdk-permission-probe.txt"}' }],
      }),
      8000,
      'prompt',
    );

    expect(result.stopReason).toBe('end_turn');
    expect(collectedText(probe.updates)).toContain('was not confirmed by the operator');
    expect(probe.permissions).toHaveLength(1);
  });
});
