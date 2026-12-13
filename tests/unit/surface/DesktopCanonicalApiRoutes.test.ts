import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type * as http from 'node:http';
import { handleDesktopCanonicalApiRoutes } from '../../../src/domain/surface/presentation/web-app/routes/DesktopCanonicalApiRoutes.js';

function createInvokeHelper(tmpDir: string) {
  return async (method: string, routePath: string, body?: unknown) => {
    let statusCode = 0;
    let payload: unknown = null;
    const req = { method } as http.IncomingMessage;
    const res = {} as http.ServerResponse;
    const handled = await handleDesktopCanonicalApiRoutes(
      req,
      res,
      new URL(`http://127.0.0.1:18789${routePath}`),
      {
        dataDir: tmpDir,
        workspaceRoot: tmpDir,
        readJsonBody: async () => body ?? {},
        writeJson: (_r, data, code = 200) => {
          statusCode = code;
          payload = data;
        },
      },
    );
    return { handled, statusCode, payload: payload as Record<string, unknown> };
  };
}

describe('DesktopCanonicalApiRoutes (all 15 Desktop API endpoints)', () => {
  it('handles kanban, vault policies/hosts, marketplace toggles, analytics, schedule, artifacts, and side-question end-to-end', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wave0-api-'));
    try {
      const invoke = createInvokeHelper(tmpDir);

      // Kanban POST -> GET persistence
      const created = await invoke('POST', '/api/kanban/tasks', {
        title: 'Verify canonical routes',
        priority: 'high',
      });
      expect(created.handled).toBe(true);
      expect(created.statusCode).toBe(201);
      const listKanban = await invoke('GET', '/api/kanban/tasks');
      expect((listKanban.payload.tasks as unknown[]).length).toBe(1);

      // Vault allowed hosts & policies persistence + validation
      const badHosts = await invoke('POST', '/api/vault/allowed-hosts', { hosts: 'not-an-array' });
      expect(badHosts.statusCode).toBe(400);
      const savedHosts = await invoke('POST', '/api/vault/allowed-hosts', { hosts: ['api.github.com'] });
      expect(savedHosts.statusCode).toBe(200);
      const readHosts = await invoke('GET', '/api/vault/allowed-hosts');
      expect(readHosts.payload.hosts).toEqual(['api.github.com']);

      const savedPolicies = await invoke('POST', '/api/vault/agent-policies', {
        policies: { coder: { allowSecrets: false } },
      });
      expect(savedPolicies.statusCode).toBe(200);
      const readPolicies = await invoke('GET', '/api/vault/agent-policies');
      expect(readPolicies.payload.policies).toEqual({ coder: { allowSecrets: false } });

      // Plugin & Skill toggles
      const pToggle = await invoke('POST', '/api/marketplace/plugins/toggle', { id: 'radio', enabled: false });
      expect(pToggle.statusCode).toBe(200);
      const sToggle = await invoke('POST', '/api/marketplace/skills/toggle', { id: 'code-review', enabled: true });
      expect(sToggle.statusCode).toBe(200);

      // Artifacts, Analytics, Billing, Schedule, MCP, Toolsets, Channels, Side-question
      for (const ep of [
        '/api/artifacts/library',
        '/api/marketplace/plugins',
        '/api/mcp/servers',
        '/api/tools/toolsets',
        '/api/channels/overview',
        '/api/v1/analytics/usage-activity',
        '/api/v1/analytics/spend-by-actor',
        '/api/billing',
        '/api/schedule/suggestions',
      ]) {
        const res = await invoke('GET', ep);
        expect(res.handled).toBe(true);
        expect(res.statusCode).toBe(200);
        expect(res.payload.ok).toBe(true);
      }

      const invalidSideQ = await invoke('POST', '/api/chat/side-question', {});
      expect(invalidSideQ.handled).toBe(true);
      expect(invalidSideQ.statusCode).toBe(400);

      const sideQ = await invoke('POST', '/api/chat/side-question', {
        question: 'What is the status of the build?',
        channelName: 'general',
      });
      expect(sideQ.handled).toBe(true);
      expect([200, 503]).toContain(sideQ.statusCode);
      if (sideQ.statusCode === 503) {
        expect(sideQ.payload.ok).toBe(false);
        expect(String(sideQ.payload.error)).toContain('No active LLM provider');
      } else {
        expect(sideQ.payload.ok).toBe(true);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
