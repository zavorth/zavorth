/**
 * SendGrid client against a loopback API server.
 *
 * Verifies real mail/send calls (message-id provenance), template sends,
 * and the /users/profile health probe.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerSendGrid } from '../../../../../src/domain/ecosystem/infrastructure/connectors/sendgrid-email/sendgrid-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ method: string; url: string; authorization: string | undefined; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['SENDGRID_API_KEY', 'SENDGRID_FROM_EMAIL'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerSendGrid(ctx);
  return handlers;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = req.url ?? '';
      requests.push({
        method: req.method ?? '',
        url,
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      if (req.method === 'POST' && url === '/v3/mail/send') {
        res.writeHead(202, { 'Content-Type': 'application/json', 'x-message-id': 'sg-msg-1' });
        res.end('');
      } else if (req.method === 'GET' && url === '/v3/user/profile') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ username: 'acme' }));
      } else if (req.method === 'POST' && url === '/v3/asm/suppressions/global') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({}));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errors: [{ message: 'not found' }] }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  requests.length = 0;
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.SENDGRID_API_KEY = 'SG.test-key-1';
  process.env.SENDGRID_FROM_EMAIL = 'noreply@zavorth.io';
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('SendGrid wire flow', () => {
  it('sends mail and template mail through the API with message-id provenance', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const sent = await handlers.get('send_email')!({
      payload: { to: 'user@example.com', subject: 'Welcome', text: 'Hello there' },
      metadata: { id: 'act-sg-1' },
    });
    expect(sent.success).toBe(true);
    expect(sent.data.messageId).toBe('sg-msg-1');
    expect(sent.data.statusCode).toBe(202);

    const sendRequest = requests.find((r) => r.url === '/v3/mail/send');
    expect(sendRequest?.authorization).toBe('Bearer SG.test-key-1');
    const sendBody = JSON.parse(sendRequest!.body);
    expect(sendBody.personalizations[0].to[0].email).toBe('user@example.com');
    expect(sendBody.from.email).toBe('noreply@zavorth.io');
    expect(sendBody.content[0].type).toBe('text/plain');

    const templated = await handlers.get('send_template')!({
      payload: { to: 'user@example.com', templateId: 'd-123', dynamicTemplateData: { name: 'Ana' } },
      metadata: { id: 'act-sg-2' },
    });
    expect(templated.success).toBe(true);
    expect(templated.data.messageId).toBe('sg-msg-1');
  });

  it('probes health via /users/profile', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.url === '/v3/user/profile')).toBe(true);
  });
});
