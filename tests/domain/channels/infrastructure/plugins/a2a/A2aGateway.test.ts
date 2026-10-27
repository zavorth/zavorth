import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { A2aGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/A2aGateway.js';
import { A2aPeerClient } from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/A2aPeerClient.js';

/**
 * The A2A channel integration: wire validation, bearer auth, the inbound
 * task flow, the outbound reply completion, and peer initiation — the whole
 * contract, exercised against the real gateway.
 */

const ENV = {
  A2A_ADVERTISED_URL: 'https://zavorth.example/a2a',
  A2A_INBOUND_TOKEN: 'test-inbound-token',
  A2A_PEERS: JSON.stringify([
    { name: 'helper', url: 'https://helper.example/a2a', tokenEnv: 'A2A_HELPER_TOKEN' },
  ]),
  A2A_HELPER_TOKEN: 'helper-outbound-token',
} as unknown as NodeJS.ProcessEnv;

function makeGateway(overrides: Record<string, unknown> = {}): A2aGateway {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-a2a-test-'));
  return new A2aGateway({
    environment: ENV,
    outboxDir: path.join(tmp, 'outbox'),
    statusFile: path.join(tmp, 'status.json'),
    ...overrides,
  } as never);
}

function messageSend(text: string, callerName = 'helper-agent') {
  return {
    jsonrpc: '2.0' as const,
    id: 'req-1',
    method: 'message/send' as const,
    params: {
      message: {
        role: 'user' as const,
        messageId: 'm-1',
        parts: [{ kind: 'text' as const, text }],
        metadata: { callerName, contextId: 'ctx-test' },
      },
    },
  };
}

describe('A2aGateway — the channel', () => {
  it('reports unconfigured without the required environment', async () => {
    const gateway = new A2aGateway({
      environment: {} as NodeJS.ProcessEnv,
      outboxDir: path.join(os.tmpdir(), 'zavorth-a2a-unconfigured'),
      statusFile: path.join(os.tmpdir(), 'zavorth-a2a-unconfigured-status.json'),
    } as never);
    expect(gateway.resolveConfigured()).toBe(false);

    const response = await gateway.handleA2aJsonRpc(messageSend('hello'), 'Bearer anything');
    expect(response.status).toBe(503);
  });

  it('rejects foreign agents without the bearer token', async () => {
    const gateway = makeGateway();
    const noHeader = await gateway.handleA2aJsonRpc(messageSend('hello'), undefined);
    expect(noHeader.status).toBe(401);

    const wrongToken = await gateway.handleA2aJsonRpc(messageSend('hello'), 'Bearer wrong-token');
    expect(wrongToken.status).toBe(401);
  });

  it('accepts a task from an authenticated peer and returns a Task', async () => {
    const gateway = makeGateway();
    const response = await gateway.handleA2aJsonRpc(messageSend('Plan the release.'), 'Bearer test-inbound-token');

    expect(response.status).toBe(200);
    expect(response.body.error).toBeUndefined();
    const task = (response.body as { result: { id: string; status: { state: string } } }).result;
    expect(task.status.state).toBe('submitted');
    expect(gateway.taskStoreSnapshot.size).toBe(1);
  });

  it('rejects malformed JSON-RPC bodies without touching the task machine', async () => {
    const gateway = makeGateway();
    const response = await gateway.handleA2aJsonRpc({ hello: 'world' }, 'Bearer test-inbound-token');
    expect(response.status).toBe(400);
    expect(gateway.taskStoreSnapshot.size).toBe(0);
  });

  it('serves the agent card with the advertised URL and honest capabilities', () => {
    const gateway = makeGateway();
    const card = gateway.resolveAgentCard();
    expect(card?.url).toBe('https://zavorth.example/a2a');
    expect(card?.name).toBe('Zavorth');
    expect(card?.capabilities.streaming).toBe(true);
    expect(card?.preferredTransport).toBe('JSONRPC');
  });

  it('exposes tasks/get, tasks/list, and tasks/cancel', async () => {
    const gateway = makeGateway();
    const send = await gateway.handleA2aJsonRpc(messageSend('Cancel me later.'), 'Bearer test-inbound-token');
    const taskId = (send.body as { result: { id: string } }).result.id;

    const got = await gateway.handleA2aJsonRpc(
      { jsonrpc: '2.0', id: 'r2', method: 'tasks/get', params: { id: taskId } },
      'Bearer test-inbound-token',
    );
    expect((got.body as { result: { id: string } }).result.id).toBe(taskId);

    const listed = await gateway.handleA2aJsonRpc(
      { jsonrpc: '2.0', id: 'r3', method: 'tasks/list', params: {} },
      'Bearer test-inbound-token',
    );
    expect((listed.body as { result: unknown[] }).result).toHaveLength(1);

    const canceled = await gateway.handleA2aJsonRpc(
      { jsonrpc: '2.0', id: 'r4', method: 'tasks/cancel', params: { id: taskId } },
      'Bearer test-inbound-token',
    );
    expect((canceled.body as { result: { status: { state: string } } }).result.status.state).toBe('canceled');

    const unknown = await gateway.handleA2aJsonRpc(
      { jsonrpc: '2.0', id: 'r5', method: 'tasks/get', params: { id: 'ghost' } },
      'Bearer test-inbound-token',
    );
    expect((unknown.body as { error: { code: number } }).error.code).toBe(-32001);
  });

  it('completes an inbound task when the agent replies to it (the outbound law)', async () => {
    const gateway = makeGateway();
    const send = await gateway.handleA2aJsonRpc(messageSend('Do the research.'), 'Bearer test-inbound-token');
    const taskId = (send.body as { result: { id: string } }).result.id;

    const delivery = await gateway.sendMessage({ chatId: taskId, text: 'Research complete: the answer is 42.' });
    expect(delivery.ok).toBe(true);
    expect(delivery.transport).toBe('a2a:task');

    const got = await gateway.handleA2aJsonRpc(
      { jsonrpc: '2.0', id: 'r6', method: 'tasks/get', params: { id: taskId } },
      'Bearer test-inbound-token',
    );
    const task = (got.body as { result: { status: { state: string; artifacts?: Array<{ parts: Array<{ text: string }> }> } } }).result;
    expect(task.status.state).toBe('completed');
    expect(task.status.artifacts?.[0].parts[0].text).toBe('Research complete: the answer is 42.');
  });

  it('initiates a task to a configured peer and tracks it', async () => {
    const peerCalls: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];
    const fakeHttp = {
      postJson: async (url: string, body: unknown, headers: Record<string, string>) => {
        peerCalls.push({ url, body, headers });
        return {
          status: 200,
          json: async () => ({
            jsonrpc: '2.0',
            id: 'peer-req-1',
            result: { id: 'peer-task-9', contextId: 'peer-ctx', status: { state: 'submitted' } },
          }),
        };
      },
    };
    const gateway = makeGateway({ peerClient: new A2aPeerClient(fakeHttp) });

    const delivery = await gateway.sendMessage({ chatId: 'helper', text: 'Help me summarize this.' });
    expect(delivery.ok).toBe(true);
    expect(delivery.transport).toBe('a2a:peer');
    expect(peerCalls).toHaveLength(1);
    expect(peerCalls[0].url).toBe('https://helper.example/a2a');
    expect(peerCalls[0].headers.authorization).toBe('Bearer helper-outbound-token');

    const payload = peerCalls[0].body as { method: string; params: { message: { parts: Array<{ text: string }> } } };
    expect(payload.method).toBe('message/send');
    expect(payload.params.message.parts[0].text).toBe('Help me summarize this.');
  });

  it('reports an honest describe() with the doctor wiring', () => {
    const gateway = makeGateway();
    const description = gateway.describe();
    expect(description.id).toBe('a2a');
    expect(String(description.webhookPath)).toContain('/api/webhooks/a2a');
  });
});
