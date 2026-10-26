import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as http from 'node:http';
import { SparkRegistryService } from '../../../src/domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import { WebAppRuntimeExternalAgentRouteService } from '../../../src/domain/surface/presentation/web-app/WebAppRuntimeExternalAgentRouteService.js';
import { SharedSurfaceBotCommandPack } from '../../../src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.js';
import { PersonaRegistryService } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { IMessageContext } from '../../../src/contracts/core/IMessageBroker.js';

describe('Marco 4: Desktop UI & Channel Unification (Zavorth Spark Hangar & SharedSurface)', () => {
  let tempDir: string;
  let sparkRegistry: SparkRegistryService;
  let personaRegistry: PersonaRegistryService;
  let commandPack: SharedSurfaceBotCommandPack;
  let routeService: WebAppRuntimeExternalAgentRouteService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparks-hangar-test-'));
    sparkRegistry = new SparkRegistryService({ storageRoot: tempDir });
    personaRegistry = new PersonaRegistryService({ storageDir: path.join(tempDir, 'bots') });
    commandPack = new SharedSurfaceBotCommandPack({
      personaRegistryService: personaRegistry,
    });
    // Dummy state route service for testing
    routeService = new WebAppRuntimeExternalAgentRouteService({} as any, sparkRegistry);
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Degrade gracefully
    }
  });

  describe('WebAppRuntimeExternalAgentRouteService (/api/runtime/sparks)', () => {
    function createMockDeps() {
      let writtenData: unknown = null;
      let writtenStatus = 200;

      return {
        writeJson: (_res: http.ServerResponse, data: unknown, status = 200) => {
          writtenData = data;
          writtenStatus = status;
        },
        readJsonBody: async () => ({}),
        getData: () => writtenData,
        getStatus: () => writtenStatus,
      };
    }

    it('GET /api/runtime/sparks returns active sparks list', async () => {
      const deps = createMockDeps();
      const req = { method: 'GET' } as http.IncomingMessage;
      const res = {} as http.ServerResponse;
      const url = new URL('http://localhost:3000/api/runtime/sparks');

      const handled = await routeService.handleRequest(req, res, url, '/api/runtime/sparks', deps as any);
      expect(handled).toBe(true);
      expect(deps.getStatus()).toBe(200);

      const data = deps.getData() as { ok: boolean; sparks: Array<{ id: string; name: string }> };
      expect(data.ok).toBe(true);
      expect(data.sparks.length).toBeGreaterThanOrEqual(2);
      expect(data.sparks.some((s) => s.id === 'architect')).toBe(true);
      expect(data.sparks.some((s) => s.id === 'coder')).toBe(true);
    });

    it('POST /api/runtime/sparks creates a new spark in Hangar', async () => {
      const deps = createMockDeps();
      deps.readJsonBody = async () => ({
        action: 'create',
        name: 'qa-sentinel',
        role: 'Autonomous QA Test Engineer',
      });

      const req = { method: 'POST' } as http.IncomingMessage;
      const res = {} as http.ServerResponse;
      const url = new URL('http://localhost:3000/api/runtime/sparks');

      const handled = await routeService.handleRequest(req, res, url, '/api/runtime/sparks', deps as any);
      expect(handled).toBe(true);
      expect(deps.getStatus()).toBe(201);

      const data = deps.getData() as { ok: boolean; spark: { id: string; name: string } };
      expect(data.ok).toBe(true);
      expect(data.spark.id).toBe('qa-sentinel');
    });

    it('POST /api/runtime/sparks toggles swarm status', async () => {
      const deps = createMockDeps();
      deps.readJsonBody = async () => ({
        action: 'toggle',
        id: 'coder',
      });

      const req = { method: 'POST' } as http.IncomingMessage;
      const res = {} as http.ServerResponse;
      const url = new URL('http://localhost:3000/api/runtime/sparks');

      const handled = await routeService.handleRequest(req, res, url, '/api/runtime/sparks', deps as any);
      expect(handled).toBe(true);
      expect(deps.getStatus()).toBe(200);

      const data = deps.getData() as { ok: boolean; spark: { id: string; swarmEnabled: boolean } };
      expect(data.ok).toBe(true);
      expect(data.spark.id).toBe('coder');
    });

    it('POST /api/runtime/sparks targets spark with run action', async () => {
      const deps = createMockDeps();
      deps.readJsonBody = async () => ({
        action: 'run',
        id: 'architect',
        prompt: 'audit memory subsystem',
      });

      const req = { method: 'POST' } as http.IncomingMessage;
      const res = {} as http.ServerResponse;
      const url = new URL('http://localhost:3000/api/runtime/sparks');

      const handled = await routeService.handleRequest(req, res, url, '/api/runtime/sparks', deps as any);
      expect(handled).toBe(true);
      expect(deps.getStatus()).toBe(200);

      const data = deps.getData() as { ok: boolean; target: { id: string; prompt: string } };
      expect(data.ok).toBe(true);
      expect(data.target.id).toBe('architect');
      expect(data.target.prompt).toBe('audit memory subsystem');
    });
  });

  describe('SharedSurfaceBotCommandPack (/spark, /sparks, and @mention)', () => {
    function createMockMessageContext(): { ctx: IMessageContext; replies: string[] } {
      const replies: string[] = [];
      const ctx: IMessageContext = {
        sender: 'test-user',
        reply: async (text: string) => {
          replies.push(text);
        },
      } as any;
      return { ctx, replies };
    }

    it('dispatches /sparks through SharedSurfaceBotCommandPack', async () => {
      const { ctx, replies } = createMockMessageContext();
      const handled = await commandPack.maybeHandle(ctx, '/sparks', '');
      expect(handled).toBe(true);
      expect(replies.length).toBeGreaterThan(0);
      expect(replies[0]).toContain('Zavorth Sparks');
    });

    it('dispatches @architect mention through SharedSurface', async () => {
      const { ctx, replies } = createMockMessageContext();
      const handled = await commandPack.maybeHandle(ctx, '@architect', 'design data flow');
      expect(handled).toBe(true);
      expect(replies.length).toBeGreaterThan(0);
      expect(replies[0]).toContain('Target: System Architect');
      expect(replies[0]).toContain('design data flow');
    });

    it('dispatches @coder: with colon through SharedSurface', async () => {
      const { ctx, replies } = createMockMessageContext();
      const handled = await commandPack.maybeHandle(ctx, '@coder:', 'refactor channel dispatch');
      expect(handled).toBe(true);
      expect(replies.length).toBeGreaterThan(0);
      expect(replies[0]).toContain('Target: Lead Coder');
      expect(replies[0]).toContain('refactor channel dispatch');
    });
  });
});
