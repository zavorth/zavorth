import type { GatewaySessionGroupCatalogService } from '../../../../src/domain/gateway/application/GatewaySessionGroupCatalogService.js';
import {
  GatewayRoomContentRoutingService,
  type ContentRouterLlm,
} from '../../../../src/domain/gateway/application/GatewayRoomContentRoutingService.js';
import { handleRoomSend } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketRoom.js';

/**
 * The deterministic rule lives in GatewayRoomRoutingService and only reads
 * session ids; the member profiles are consumed by the content router, which
 * asks the model to pick the best-suited member. These tests cover that real
 * seam: profile-aware prompt, honest null on failure, and the deterministic
 * leader fallback when the model cannot decide.
 */

const members = [
  {
    sessionId: 'session-database',
    name: 'Database Expert',
    role: 'SQL queries, schema migrations and database performance',
  },
  {
    sessionId: 'session-security',
    name: 'Security Auditor',
    role: 'Security reviews, permissions and threat analysis',
  },
] as const;

function fakeLlm(
  reply: string,
  capture?: { systemPrompt?: string; userContent?: string },
): ContentRouterLlm {
  return {
    getPreferredProviderName: () => 'test-model',
    synthesize: async (systemPrompt, userContent) => {
      if (capture) {
        capture.systemPrompt = systemPrompt;
        capture.userContent = userContent;
      }
      return { content: reply };
    },
  };
}

describe('GatewayRoomContentRoutingService', () => {
  it('uses host-owned member profiles and the model choice to select the relevant agent', async () => {
    const capture: { systemPrompt?: string; userContent?: string } = {};
    const router = new GatewayRoomContentRoutingService(fakeLlm('session-database', capture));

    const decision = await router.route('Who can tune our indexing?', members);

    expect(decision).toEqual(expect.objectContaining({
      sessionId: 'session-database',
      source: 'content',
    }));
    expect(capture.systemPrompt).toContain('Database Expert');
    expect(capture.systemPrompt).toContain('SQL queries, schema migrations and database performance');
    expect(capture.systemPrompt).toContain('Security Auditor');
    expect(capture.userContent).toContain('Who can tune our indexing?');
  });

  it('returns null when the model cannot decide, is unavailable or names a non-member', async () => {
    expect(await new GatewayRoomContentRoutingService(fakeLlm('NONE')).route('status', members))
      .toBeNull();

    const failing: ContentRouterLlm = {
      getPreferredProviderName: () => 'test-model',
      synthesize: async () => {
        throw new Error('provider offline');
      },
    };
    expect(await new GatewayRoomContentRoutingService(failing).route('status', members))
      .toBeNull();

    expect(await new GatewayRoomContentRoutingService(fakeLlm('session-ghost')).route('status', members))
      .toBeNull();
    expect(await new GatewayRoomContentRoutingService(fakeLlm('session-database')).route('status', []))
      .toBeNull();
  });

  it('retains the explicit leader fallback when semantic routing is inconclusive', async () => {
    const group = {
      id: 'group-semantic',
      name: 'Semantic Team',
      routing: 'auto' as const,
      sessionIds: ['session-database', 'session-security'],
      leaderSessionId: 'session-security',
      members,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };
    const delivered: string[] = [];

    const outcome = await handleRoomSend({
      params: { groupId: group.id, message: 'Give me a general status update' },
      catalog: {
        find: () => group,
      } as unknown as GatewaySessionGroupCatalogService,
      processChatSend: async (body: Record<string, unknown>) => {
        delivered.push(String(body.sessionId));
        return {};
      },
      contentRouter: { route: async () => null },
    });

    expect(delivered).toEqual(['session-security']);
    expect(outcome.source).toBe('rule');
    expect(outcome.reason).toBe('policy=auto; fallback=leader');
    expect(outcome.recipients).toEqual(['session-security']);
  });
});
