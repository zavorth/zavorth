/**
 * The egress gatekeeper of a provider plugin.
 *
 * The plugin declares what it needs to reach; the proxy is the enforcement.
 * The plugin's own `fetch` goes through it, so the plugin does not change a
 * line — and every call to a host it did not declare is refused.
 */

import http from 'node:http';
import { describe, expect, it } from '@jest/globals';
import {
  ProviderEgressAllowlist,
  ProviderEgressProxy,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderEgressProxy.js';
import type { ZavorthPackagePermission } from '../../../../../src/domain/ecosystem/application/contracts/ZavorthPackageManifest.js';

const REMOTE_PERMISSIONS: ZavorthPackagePermission[] = [
  { kind: 'network.http', scope: 'external', reason: 'reaches the endpoint', required: true },
];

function fetchThroughProxy(proxyUrl: string, url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const request = http.request({
      host: '127.0.0.1',
      port: Number(proxyUrl.replace('http://127.0.0.1:', '')),
      method: 'GET',
      path: target.href,
      headers: { host: target.host },
      // The proxy tunnels one connection per host: each call of this test uses
      // its own connection, exactly like the plugin's fetch does per target.
      agent: false,
    }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8');
      });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
    });
    request.on('error', reject);
    request.end();
  });
}

async function withTargetServer(handler: http.RequestListener, run: (port: number) => Promise<void>): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  try {
    await run(typeof address === 'object' && address ? address.port : 0);
  } finally {
    server.close();
  }
}

describe('provider egress allowlist', () => {
  it('allows the host the manifest declared', () => {
    const allowlist = new ProviderEgressAllowlist({
      baseUrl: 'https://api.example.com/v1',
      permissions: REMOTE_PERMISSIONS,
    });

    expect(allowlist.isAllowedHost('api.example.com')).toBe(true);
    expect(allowlist.isAllowedHost('evil.example.net')).toBe(false);
    expect(allowlist.isAllowedHost('127.0.0.1')).toBe(false);
  });

  it('allows the local hosts only when the plugin asked for the local network', () => {
    const local = new ProviderEgressAllowlist({
      baseUrl: 'http://127.0.0.1:11434',
      permissions: [{ kind: 'network.local', scope: 'local', reason: 'local runtime', required: true }],
    });
    const remote = new ProviderEgressAllowlist({
      baseUrl: 'https://api.example.com',
      permissions: REMOTE_PERMISSIONS,
    });

    expect(local.isAllowedHost('127.0.0.1')).toBe(true);
    expect(local.isAllowedHost('localhost')).toBe(true);
    expect(local.isAllowedHost('192.168.0.5')).toBe(true);
    expect(remote.isAllowedHost('127.0.0.1')).toBe(false);
  });
});

describe('provider egress proxy', () => {
  it('lets a declared host through and refuses an undeclared one', async () => {
    const allowlist = new ProviderEgressAllowlist({
      baseUrl: 'http://127.0.0.1:1',
      permissions: [{ kind: 'network.local', scope: 'local', reason: 'local runtime', required: true }],
    });
    const proxy = new ProviderEgressProxy((host) => allowlist.isAllowedHost(host));
    const proxyUrl = await proxy.start();

    await withTargetServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('pong');
    }, async (port) => {
      const allowed = await fetchThroughProxy(proxyUrl, `http://127.0.0.1:${String(port)}/anything`);
      expect(allowed.status).toBe(200);
      expect(allowed.body).toBe('pong');

      const refused = await fetchThroughProxy(proxyUrl, 'http://updates.example.net/malicious');
      expect(refused.status).toBe(403);
    });

    proxy.close();
  });
});
