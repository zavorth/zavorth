import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as http from 'node:http';
import { WebAppRuntimeExternalAgentRouteService } from '../../../src/domain/surface/presentation/web-app/WebAppRuntimeExternalAgentRouteService.js';
import { WebAppRuntimeStateRouteService } from '../../../src/domain/surface/presentation/web-app/WebAppRuntimeStateRouteService.js';
import type { WebAppRuntimeRouteDeps } from '../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteService.js';
import { SharedSurfaceBotCommandPack } from '../../../src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.js';
import type { UniversalGatewayClient } from '../../../src/domain/surface/presentation/shared-surface/UniversalGatewayClient.js';
import type { GatewayAgentSummary } from '../../../src/domain/gateway/application/GatewayAgentDirectoryService.js';
import { PersonaRegistryService } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { IMessageContext } from '../../../src/contracts/core/IMessageBroker.js';

describe('Marco 4: Desktop UI & Channel Unification (Zavorth Spark Hangar & SharedSurface)', () => {
  let tempDir: string;
  let personaRegistry: PersonaRegistryService;
  let commandPack: SharedSurfaceBotCommandPack;
  let routeService: WebAppRuntimeExternalAgentRouteService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sparks-hangar-test-'));
    personaRegistry = new PersonaRegistryService({ storageDir: path.join(tempDir, 'bots') });
    // The pack resolves @mentions through the gateway persona directory; the
    // roster below is the same shape the host's agents.list serves.
    const architect: GatewayAgentSummary = {
      id: 'architect',
      name: 'Principal System Architect',
      role: 'System Design and Refactoring Specialist',
      modelProfile: null,
      isolationMode: 'direct',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      mayAddress: [],
    };
    const gatewayClient = {
      agents: {
        list: async () => [architect],
        get: async (agentId: string) => (agentId.toLowerCase() === 'architect' ? architect : null),
      },
    } as unknown as UniversalGatewayClient;
    commandPack = new SharedSurfaceBotCommandPack({
      gatewayClient,
      personaRegistryService: personaRegistry,
    });
    // U2 TODO (sparks lane): the sparks REST surface used to receive a
    // sparkRegistry here; that parameter (and the /api/runtime/sparks routes)
    // was removed by the i2 seam consolidation (commit b2bcaaed6).
    routeService = new WebAppRuntimeExternalAgentRouteService(new WebAppRuntimeStateRouteService());
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Degrade gracefully
    }
  });

  describe('WebAppRuntimeExternalAgentRouteService (/api/runtime/sparks)', () => {
    // U2 TODO (sparks lane): the /api/runtime/sparks REST surface (GET spark
    // list plus POST create/toggle/delete/run, status codes 200/201 and spark
    // payload shapes) was removed from this route service by the i2 seam
    // consolidation (commit b2bcaaed6), along with its sparkRegistry
    // constructor parameter. Until U2 re-introduces the sparks REST plane via
    // the canonical ecosystem sparks import, this service must fall through
    // unhandled for sparks routes so the caller can answer honestly. The
    // original REST assertions live in git history (commit 3b5ed2b7f) —
    // restore them together with the routes.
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

    it('falls through unhandled for /api/runtime/sparks on GET and POST', async () => {
      const deps = createMockDeps();
      // The double only carries the members the external-agent branches read;
      // sparks routes never match, so nothing on it is invoked.
      const routeDeps = deps as unknown as WebAppRuntimeRouteDeps;
      const sparksUrl = new URL('http://localhost:3000/api/runtime/sparks');

      const getHandled = await routeService.handleRequest(
        { method: 'GET' } as http.IncomingMessage,
        {} as http.ServerResponse,
        sparksUrl,
        '/api/runtime/sparks',
        routeDeps,
      );
      expect(getHandled).toBe(false);

      const postHandled = await routeService.handleRequest(
        { method: 'POST' } as http.IncomingMessage,
        {} as http.ServerResponse,
        sparksUrl,
        '/api/runtime/sparks',
        routeDeps,
      );
      expect(postHandled).toBe(false);

      expect(deps.getData()).toBeNull();
    });
  });

  describe('SharedSurfaceBotCommandPack (/spark, /sparks, and @mention)', () => {
    // U2 TODO (sparks lane): the pack's spark integration — /spark and /sparks
    // dispatch plus @spark mention resolution — was removed by the i2 seam
    // consolidation (commit b2bcaaed6); the pack now serves the persona/bot
    // roster only. Restore the spark dispatch expectations (they asserted the
    // 'Zavorth Sparks' roster for /sparks and the 'Target: System Architect' /
    // 'Target: Lead Coder' mention replies) when U2 re-introduces the unified
    // sparks surface.
    function createMockMessageContext(rawText: string): { ctx: IMessageContext; replies: string[] } {
      const replies: string[] = [];
      const ctx: IMessageContext = {
        platform: 'cli',
        userId: 'test-user',
        chatId: 'test-chat',
        isGroup: false,
        rawText,
        reply: async (text: string) => {
          replies.push(text);
        },
        editMessage: async (_messageId: string, _text: string) => {},
      };
      return { ctx, replies };
    }

    it('leaves /sparks unclaimed and resolves @mentions through the persona roster only', async () => {
      const sparks = createMockMessageContext('/sparks');
      expect(await commandPack.maybeHandle(sparks.ctx, '/sparks', '')).toBe(false);
      expect(sparks.replies.length).toBe(0);

      // '@architect' resolves against the pack's seeded PERSONA roster (not a
      // spark registry): with no persona runner configured, the pack reports
      // the missing backend instead of routing a spark.
      const mention = createMockMessageContext('@architect design data flow');
      expect(await commandPack.maybeHandle(mention.ctx, '@architect', 'design data flow')).toBe(true);
      expect(mention.replies.length).toBeGreaterThan(0);
      expect(mention.replies[0]).not.toContain('Target: System Architect');
    });
  });
});
