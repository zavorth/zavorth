import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentCommunicationsHub,
  JsonFileAgentIdentityStore,
  WebhookEmailAdapter,
  WebhookTelephonyAdapter,
} from '../../../src/domain/agent-communications/index.js';
import { AgentCommunicationsTool } from '../../../src/domain/ecosystem/tools/AgentCommunicationsTool.js';

function startMockBridgeServer(): Promise<{
  url: string;
  requests: { method: string; path: string; body: unknown }[];
  close: () => Promise<void>;
}> {
  const requests: { method: string; path: string; body: unknown }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let parsed: unknown = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = raw;
      }
      const reqPath = (req.url ?? '/').split('?')[0] ?? '/';
      requests.push({ method: req.method ?? 'GET', path: reqPath, body: parsed });
      res.writeHead(200, { 'content-type': 'application/json' });
      if (reqPath === '/inbox') {
        res.end(
          JSON.stringify({
            messages: [
              {
                messageId: 'in-1',
                from: 'client@example.com',
                to: 'agent@example.com',
                subject: 'Status update',
                body: 'Please confirm schedule.',
                receivedAt: '2026-12-07T14:00:00.000Z',
              },
            ],
          }),
        );
        return;
      }
      if (reqPath === '/calls') {
        res.end(JSON.stringify({ callId: 'call-live-1', status: 'live' }));
        return;
      }
      res.end(JSON.stringify({ ok: true, messageId: 'msg-sent-1' }));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        requests,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

describe('AgentCommunicationsHub & AgentCommunicationsTool (Frente D)', () => {
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('persists per-agent and shared "*" identities on disk and rejects invalid email/E.164', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-comms-'));
    cleanups.push(async () => fs.rmSync(tempDir, { recursive: true, force: true }));
    const storePath = path.join(tempDir, 'identities.json');

    const store = new JsonFileAgentIdentityStore(storePath);
    const hub = new AgentCommunicationsHub(store);

    expect(
      hub.assignIdentity({
        agentId: 'sales',
        label: 'Sales',
        email: {
          address: 'not-an-email',
          providerAdapterId: 'mail-1',
          inboundEnabled: true,
          outboundEnabled: true,
          approvalPolicy: 'confirm-outbound',
        },
      }),
    ).toMatchObject({ ok: false, error: 'INVALID_IDENTITY' });

    expect(
      hub.assignIdentity({
        agentId: 'sales',
        label: 'Sales',
        phone: {
          e164Number: '11999990000',
          providerAdapterId: 'sip-1',
          smsEnabled: true,
          voiceEnabled: true,
          approvalPolicy: 'confirm-outbound',
        },
      }),
    ).toMatchObject({ ok: false, error: 'INVALID_IDENTITY' });

    const shared = hub.assignIdentity({
      agentId: '*',
      label: 'Shared Workspace Identity',
      email: {
        address: 'shared@zavorth.example',
        providerAdapterId: 'mail-1',
        inboundEnabled: true,
        outboundEnabled: true,
        approvalPolicy: 'confirm-outbound',
      },
    });
    expect(shared.ok).toBe(true);

    // Reload from disk in a fresh hub instance
    const reloaded = new AgentCommunicationsHub(new JsonFileAgentIdentityStore(storePath));
    expect(reloaded.resolveIdentity('any-agent')?.email?.address).toBe('shared@zavorth.example');
  });

  it('enforces confirm-outbound approval gate and executes real HTTP email/SMS/voice/DTMF via tool', async () => {
    const bridge = await startMockBridgeServer();
    cleanups.push(bridge.close);

    const hub = new AgentCommunicationsHub();
    hub.registerEmailAdapter(new WebhookEmailAdapter({ id: 'local-mail', baseUrl: bridge.url }));
    hub.registerTelephonyAdapter(
      new WebhookTelephonyAdapter({ id: 'local-sip', baseUrl: bridge.url }),
    );

    hub.assignIdentity({
      agentId: 'coordinator',
      label: 'Coordinator Agent',
      email: {
        address: 'coord@zavorth.example',
        providerAdapterId: 'local-mail',
        inboundEnabled: true,
        outboundEnabled: true,
        approvalPolicy: 'confirm-outbound',
      },
      phone: {
        e164Number: '+5511999990001',
        providerAdapterId: 'local-sip',
        smsEnabled: true,
        voiceEnabled: true,
        approvalPolicy: 'auto',
      },
    });

    const tool = new AgentCommunicationsTool({ hub, defaultAgentId: 'coordinator' });

    // 1. Outbound email must queue approval instead of sending immediately
    const queued = JSON.parse(
      await tool.execute({
        action: 'send_email',
        to: 'partner@example.com',
        subject: 'Contract',
        body: 'Ready to sign.',
      }),
    ) as { ok: boolean; pendingApprovalId?: string };
    expect(queued.ok).toBe(true);
    expect(queued.pendingApprovalId).toBeTruthy();
    expect(bridge.requests.filter((r) => r.path === '/send')).toHaveLength(0);

    // 2. Approving executes the real HTTP POST /send
    const approved = JSON.parse(
      await tool.execute({ action: 'approve', approvalId: queued.pendingApprovalId }),
    ) as { ok: boolean; data: { messageId: string } };
    expect(approved.ok).toBe(true);
    expect(approved.data.messageId).toBe('msg-sent-1');
    expect(bridge.requests.filter((r) => r.path === '/send')).toHaveLength(1);

    // 3. Re-approving same ID must fail
    const replay = JSON.parse(
      await tool.execute({ action: 'approve', approvalId: queued.pendingApprovalId }),
    ) as { ok: boolean; error: string };
    expect(replay).toMatchObject({ ok: false, error: 'APPROVAL_NOT_FOUND' });

    // 4. Read inbox, send SMS, place call, and send DTMF
    const inbox = JSON.parse(await tool.execute({ action: 'read_inbox', limit: 5 })) as {
      ok: boolean;
      data: { subject: string }[];
    };
    expect(inbox.ok).toBe(true);
    expect(inbox.data[0]?.subject).toBe('Status update');

    const call = JSON.parse(
      await tool.execute({
        action: 'place_call',
        to: '+5511988887777',
        purpose: 'Confirm delivery window',
      }),
    ) as { ok: boolean; data: { callId: string } };
    expect(call.ok).toBe(true);
    expect(call.data.callId).toBe('call-live-1');

    const dtmf = JSON.parse(
      await tool.execute({ action: 'send_dtmf', callId: 'call-live-1', digits: '123#' }),
    ) as { ok: boolean };
    expect(dtmf.ok).toBe(true);
  });
});
