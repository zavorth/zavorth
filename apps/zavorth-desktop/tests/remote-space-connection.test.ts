import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  claimRemoteSpaceInvite,
  listStoredRemoteSpaces,
  parseInviteUri,
  removeStoredRemoteSpace,
  toHttpBaseUrl,
  toWsUrl,
} from '../src/core/conversation/RemoteSpaceConnectionService';
import type { OrgId } from '@zavorth/gateway-client-core';

describe('RemoteSpaceConnectionService — URI parsing & real HTTP remote invite claim', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('parses zavorth://pair and zavorth://join URIs with embedded remote endpoints', () => {
    const pair = parseInviteUri(
      'zavorth://pair?code=ABC12345&node=zavorth-peer-1&endpoint=wss%3A%2F%2Falunos.zavorth.example',
    );
    expect(pair).toEqual({
      kind: 'zavorth_peer',
      code: 'ABC12345',
      nodeId: 'zavorth-peer-1',
      endpoint: 'wss://alunos.zavorth.example',
    });

    const join = parseInviteUri(
      'zavorth://join/INV-998877?endpoint=http%3A%2F%2F192.168.0.5%3A18789',
    );
    expect(join).toEqual({
      kind: 'person',
      code: 'INV-998877',
      nodeId: null,
      endpoint: 'http://192.168.0.5:18789',
    });

    expect(toHttpBaseUrl('wss://alunos.zavorth.example/')).toBe('https://alunos.zavorth.example');
    expect(toWsUrl('https://alunos.zavorth.example/')).toBe('wss://alunos.zavorth.example');
  });

  it('claims a remote Space invite over real HTTP and persists the remote Space record', async () => {
    const server = http.createServer(async (req, res) => {
      if (req.method === 'POST' && req.url === '/api/node-mesh/space/invite/accept') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { code?: string; peerLabel?: string };
        if (body.code !== 'PAIR-LIVE-01') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid invite code' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            space: {
              id: 'space-remote-42',
              name: 'Turma Remota',
              createdByUserId: 'teacher-1',
              createdAt: 1700000000000,
              updatedAt: 1700000000000,
            },
            pairingClaim: {
              nodeId: 'zavorth-peer-remote-42',
              sharedSecret: 'secret-xyz-123',
            },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const remoteWs = `ws://127.0.0.1:${port}`;

    try {
      const record = await claimRemoteSpaceInvite({
        endpoint: remoteWs,
        code: 'PAIR-LIVE-01',
        peerLabel: 'Zavorth do Aluno',
      });
      expect(record.space.id).toBe('space-remote-42');
      expect(record.space.name).toBe('Turma Remota');
      expect(record.nodeId).toBe('zavorth-peer-remote-42');
      expect(record.sharedSecret).toBe('secret-xyz-123');
      expect(listStoredRemoteSpaces()).toHaveLength(1);

      removeStoredRemoteSpace('space-remote-42' as OrgId);
      expect(listStoredRemoteSpaces()).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
