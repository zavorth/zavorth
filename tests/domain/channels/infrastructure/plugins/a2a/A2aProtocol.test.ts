import {
  A2A_RPC_ERRORS,
  a2aMessageSendParamsSchema,
  a2aRpcRequestSchema,
  a2aTaskIdParamsSchema,
  a2aTaskSchema,
  a2aRpcError,
  a2aRpcResult,
  extractA2aMessageText,
} from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/A2aProtocol.js';
import { a2aTokenMatches, extractBearerToken, readA2aEnvironment } from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/a2aEnvironmentConfig.js';

describe('A2aProtocol — the wire contract', () => {
  it('accepts a well-formed message/send request', () => {
    const parsed = a2aRpcRequestSchema.safeParse({
      jsonrpc: '2.0',
      id: 'req-1',
      method: 'message/send',
      params: {
        message: {
          role: 'user',
          messageId: 'm-1',
          parts: [{ kind: 'text', text: 'Summarize the deploy plan.' }],
          metadata: { callerName: 'helper-agent' },
        },
      },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.method).toBe('message/send');
    }
  });

  it('rejects unknown methods fail-closed', () => {
    const parsed = a2aRpcRequestSchema.safeParse({
      jsonrpc: '2.0',
      id: 'req-2',
      method: 'admin/reboot',
      params: {},
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects a message without text parts', () => {
    const parsed = a2aMessageSendParamsSchema.safeParse({
      message: { role: 'user', messageId: 'm-2', parts: [] },
    });
    expect(parsed.success).toBe(false);
  });

  it('extracts the human text from a message', () => {
    const parsed = a2aMessageSendParamsSchema.parse({
      message: {
        role: 'user',
        messageId: 'm-3',
        parts: [
          { kind: 'text', text: 'First line.' },
          { kind: 'text', text: 'Second line.' },
        ],
      },
    });
    expect(extractA2aMessageText(parsed.message)).toBe('First line.\nSecond line.');
  });

  it('validates the full task shape round-trip', () => {
    const task = {
      id: 'task-1',
      contextId: 'ctx-1',
      status: {
        state: 'completed',
        message: {
          role: 'agent',
          messageId: 'm-4',
          parts: [{ kind: 'text', text: 'Done.' }],
        },
        artifacts: [{ parts: [{ kind: 'text', text: 'The result.' }] }],
      },
    };
    expect(a2aTaskSchema.safeParse(task).success).toBe(true);
    expect(a2aTaskIdParamsSchema.safeParse({ id: 'task-1' }).success).toBe(true);
  });

  it('builds correct error and result envelopes', () => {
    expect(a2aRpcError('req-3', A2A_RPC_ERRORS.UNAUTHORIZED, 'nope')).toEqual({
      jsonrpc: '2.0',
      id: 'req-3',
      error: { code: A2A_RPC_ERRORS.UNAUTHORIZED, message: 'nope' },
    });
    expect(a2aRpcResult('req-4', { ok: true })).toEqual({
      jsonrpc: '2.0',
      id: 'req-4',
      result: { ok: true },
    });
  });
});

describe('A2aEnvironmentConfig — the configuration seam', () => {
  it('is unconfigured without the advertised URL and token', () => {
    expect(readA2aEnvironment({} as NodeJS.ProcessEnv)).toBeNull();
    expect(readA2aEnvironment({ A2A_ADVERTISED_URL: 'https://x.example' } as NodeJS.ProcessEnv)).toBeNull();
  });

  it('reads peers from validated JSON', () => {
    const env = readA2aEnvironment({
      A2A_ADVERTISED_URL: 'https://zavorth.example/a2a',
      A2A_INBOUND_TOKEN: 'secret-token',
      A2A_PEERS: JSON.stringify([
        { name: 'helper', url: 'https://helper.example/a2a', tokenEnv: 'A2A_HELPER_TOKEN' },
      ]),
    } as NodeJS.ProcessEnv);
    expect(env).not.toBeNull();
    expect(env?.peers).toHaveLength(1);
    expect(env?.peers[0].name).toBe('helper');
  });

  it('degrades to zero peers on malformed peer JSON', () => {
    const env = readA2aEnvironment({
      A2A_ADVERTISED_URL: 'https://zavorth.example/a2a',
      A2A_INBOUND_TOKEN: 'secret-token',
      A2A_PEERS: 'not-json',
    } as NodeJS.ProcessEnv);
    expect(env?.peers).toEqual([]);
  });

  it('compares bearer tokens without leaking length timing', () => {
    expect(a2aTokenMatches('abc', 'abc')).toBe(true);
    expect(a2aTokenMatches('abc', 'abd')).toBe(false);
    expect(a2aTokenMatches('abc', 'abcd')).toBe(false);
    expect(extractBearerToken('Bearer abc')).toBe('abc');
    expect(extractBearerToken('bearer abc')).toBe('abc');
    expect(extractBearerToken(null)).toBeNull();
  });
});
