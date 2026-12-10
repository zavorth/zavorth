/**
 * AWS SES client against a loopback SES Query API server.
 *
 * Verifies SigV4-signed form requests (Action/Version, destination params),
 * XML MessageId provenance, bulk templated sends, identity verification,
 * and the GetAccount health probe.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerSes } from '../../../../../src/domain/ecosystem/infrastructure/connectors/aws-ses-email/aws-ses-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const requests: Array<{ authorization: string | undefined; body: string }> = [];
let server: http.Server;
let baseUrl = '';

const ENV_KEYS = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'SES_FROM_EMAIL'] as const;
const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(config: Record<string, unknown>): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await registerSes(ctx);
  return handlers;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({ authorization: req.headers.authorization, body });
      const params = new URLSearchParams(body);
      const action = params.get('Action');
      res.writeHead(200, { 'Content-Type': 'text/xml' });
      if (action === 'SendEmail') {
        res.end('<SendEmailResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><SendEmailResult><MessageId>ses-msg-1</MessageId></SendEmailResult></SendEmailResponse>');
      } else if (action === 'SendTemplatedEmail') {
        res.end('<SendTemplatedEmailResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><SendTemplatedEmailResult><MessageId>ses-msg-2</MessageId></SendTemplatedEmailResult></SendTemplatedEmailResponse>');
      } else if (action === 'SendBulkTemplatedEmail') {
        res.end('<SendBulkTemplatedEmailResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><SendBulkTemplatedEmailResult><member><Status>Success</Status><MessageId>ses-bulk-1</MessageId></member><member><Status>Success</Status><MessageId>ses-bulk-2</MessageId></member></SendBulkTemplatedEmailResult></SendBulkTemplatedEmailResponse>');
      } else if (action === 'VerifyEmailIdentity') {
        res.end('<VerifyEmailIdentityResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><ResponseMetadata><RequestId>r1</RequestId></ResponseMetadata></VerifyEmailIdentityResponse>');
      } else if (action === 'GetAccount') {
        res.end('<GetAccountResponse xmlns="http://ses.amazonaws.com/doc/2010-12-01/"><GetAccountResult><SendQuota><Max24HourSend>50000</Max24HourSend></SendQuota></GetAccountResult></GetAccountResponse>');
      } else {
        res.end('<ErrorResponse><Error><Code>UnknownAction</Code></Error></ErrorResponse>');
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
  process.env.AWS_ACCESS_KEY_ID = 'AKIDTEST123';
  process.env.AWS_SECRET_ACCESS_KEY = 'testsecretkey';
  process.env.SES_FROM_EMAIL = 'noreply@zavorth.io';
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

describe('AWS SES wire flow', () => {
  it('sends signed email, templated, bulk, and verify calls', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const sent = await handlers.get('send_email')!({
      payload: { to: 'user@example.com', subject: 'Welcome', text: 'Hello there' },
      metadata: { id: 'act-ses-1' },
    });
    expect(sent.success).toBe(true);
    expect(sent.data.messageId).toBe('ses-msg-1');

    const sendRequest = requests[0]!;
    expect(sendRequest.authorization).toContain('AWS4-HMAC-SHA256 Credential=AKIDTEST123/');
    expect(sendRequest.authorization).toContain('SignedHeaders=content-type;host;x-amz-date');
    expect(sendRequest.body).toContain('Action=SendEmail');
    expect(sendRequest.body).toContain('Destination.ToAddresses.member.1=user%40example.com');

    const templated = await handlers.get('send_template')!({
      payload: { to: 'user@example.com', templateName: 'WelcomeEmail', templateData: { name: 'Ana' } },
      metadata: { id: 'act-ses-2' },
    });
    expect(templated.success).toBe(true);
    expect(templated.data.messageId).toBe('ses-msg-2');

    const batch = await handlers.get('send_batch')!({
      payload: {
        templateName: 'WelcomeEmail',
        messages: [
          { to: 'a@example.com', templateData: { name: 'A' } },
          { to: 'b@example.com', templateData: { name: 'B' } },
        ],
      },
      metadata: { id: 'act-ses-3' },
    });
    expect(batch.success).toBe(true);
    expect(batch.data.messageIds).toEqual(['ses-bulk-1', 'ses-bulk-2']);

    const verified = await handlers.get('verify_email')!({
      payload: { email: 'new@example.com' },
      metadata: { id: 'act-ses-4' },
    });
    expect(verified.success).toBe(true);
    expect(verified.data.verified).toBe(true);
  });

  it('probes health via signed GetAccount', async () => {
    const handlers = await captureHandlers({ baseUrl });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(true);
    expect(requests.some((r) => r.body.includes('Action=GetAccount'))).toBe(true);
  });
});
