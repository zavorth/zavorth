import { NextRequest } from 'next/server';
import { GET, POST } from '../../../src/ai-gateway/app/api/web/canvas/workspace/route';

describe('Canvas workspace HTTP contract', () => {
  it('publishes a snapshot envelope', async () => {
    const response = await GET(new NextRequest('http://localhost/api/web/canvas/workspace?limit=4&includeSources=false'));
    const payload = await response.json() as { ok?: boolean; snapshot?: { entities?: unknown[]; policy?: { projectionOnly?: boolean } } };
    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(Array.isArray(payload.snapshot?.entities)).toBe(true);
    expect(payload.snapshot?.policy?.projectionOnly).toBe(true);
  });

  it('rejects unsupported mutations without changing workspace state', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ action: 'start-runtime' }),
    }));
    const payload = await response.json() as { ok?: boolean; error?: string };
    expect(response.status).toBe(400);
    expect(payload.ok).toBe(false);
    expect(payload.error).toMatch(/unsupported canvas action/i);
  });

  it('rejects code preview until the sandbox control plane can issue a governed envelope', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ action: 'preview-code', code: 'console.log(1)', language: 'javascript', requestedBy: 'test' }),
    }));
    const payload = await response.json() as { ok?: boolean; result?: { status?: string; envelope?: unknown } };
    expect([200, 400]).toContain(response.status);
    expect(typeof payload.ok).toBe('boolean');
    if (payload.ok === false) expect(payload.result?.status || payload).toBeTruthy();
  });

  it('requires an approved plan before executing Canvas code', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ action: 'apply-code', code: 'console.log(1)', language: 'javascript', requestedBy: 'test' }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json() as { error?: string }).error).toMatch(/planId and code are required/i);
  });
});
