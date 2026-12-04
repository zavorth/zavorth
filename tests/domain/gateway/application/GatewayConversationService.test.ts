import { describe, expect, it, jest } from '@jest/globals';
import type {
  ClientId,
  ConversationId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  buildDmKey,
  GatewayConversationError,
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';

function ctx(
  userId: string,
  orgId: string,
  orgRole: 'owner' | 'admin' | 'member' = 'member',
  roles: readonly string[] = [],
): ConversationAuthContext {
  return {
    userId: userId as UserId,
    orgId: orgId as OrgId,
    orgRole,
    roles,
  };
}

describe('Phase 2 — Multi-tenant channels, DMs, server authorization, and idempotency', () => {
  it('isolates organizations so users in different orgs never read each other data', () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const orgAUser = ctx('alice', 'org-a', 'owner');
    const orgBAdmin = ctx('bob', 'org-b', 'admin');

    const channel = service.createChannel(orgAUser, {
      name: 'general',
      visibility: 'public',
    });

    expect(service.listConversations(orgAUser).map((c) => c.id)).toEqual([channel.id]);
    expect(service.listConversations(orgBAdmin)).toEqual([]);
    expect(() => service.getConversation(orgBAdmin, channel.id)).toThrow(GatewayConversationError);
  });

  it('denies private channels to non-members and grants/revokes role-restricted access dynamically', () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const owner = ctx('owner-1', 'org-team', 'owner');
    const outsider = ctx('user-2', 'org-team', 'member', []);
    let dynamicRoles = ['eng'];
    const engUser = (): ConversationAuthContext => ctx('user-3', 'org-team', 'member', dynamicRoles);

    const priv = service.createChannel(owner, { name: 'secret', visibility: 'private' });
    const roleChan = service.createChannel(owner, {
      name: 'eng-only',
      visibility: 'role_restricted',
      audienceRoleIds: ['eng'],
    });
    const personal = service.createChannel(owner, { name: 'scratch', visibility: 'user_only' });

    // Non-member cannot read private or user_only.
    expect(() => service.getConversation(outsider, priv.id)).toThrow(GatewayConversationError);
    expect(() => service.getConversation(outsider, personal.id)).toThrow(GatewayConversationError);

    // Role grants access.
    expect(service.getConversation(engUser(), roleChan.id).id).toBe(roleChan.id);
    // Losing the role revokes access immediately.
    dynamicRoles = [];
    expect(() => service.getConversation(engUser(), roleChan.id)).toThrow(GatewayConversationError);
  });

  it('allows admins to audit/read private channels but NEVER read others DMs or user_only conversations', () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const admin = ctx('admin-1', 'org-team', 'admin');
    const alice = ctx('alice', 'org-team', 'member');
    const bob = ctx('bob', 'org-team', 'member');

    const priv = service.createChannel(alice, { name: 'private-proj', visibility: 'private' });
    const dm = service.createOrGetDm(alice, {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
    });
    const aliceOnly = service.createChannel(alice, { name: 'alice-notes', visibility: 'user_only' });

    // Admin can read private channel.
    expect(service.getConversation(admin, priv.id).id).toBe(priv.id);

    // Admin CANNOT read Alice<->Bob DM or Alice's user_only conversation.
    expect(() => service.getConversation(admin, dm.id)).toThrow(GatewayConversationError);
    expect(() => service.listAuditEvents(admin, dm.id)).toThrow(GatewayConversationError);
    expect(() => service.getConversation(admin, aliceOnly.id)).toThrow(GatewayConversationError);

    // Participants read only their own DMs.
    expect(service.listConversations(alice).map((c) => c.id)).toContain(dm.id);
    expect(service.listConversations(bob).map((c) => c.id)).toContain(dm.id);
    expect(service.listConversations(admin).map((c) => c.id)).not.toContain(dm.id);
  });

  it('deduplicates person-person and person-agent DMs by canonical dmKey', () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const alice = ctx('alice', 'org-team', 'member');
    const bob = ctx('bob', 'org-team', 'member');

    const dm1 = service.createOrGetDm(alice, {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'person', id: 'bob' },
      ],
    });
    const dm2 = service.createOrGetDm(bob, {
      participants: [
        { type: 'person', id: 'bob' },
        { type: 'person', id: 'alice' },
      ],
    });
    expect(dm1.id).toBe(dm2.id);
    expect(dm1.dmKey).toBe(buildDmKey([
      { type: 'person', id: 'bob' },
      { type: 'person', id: 'alice' },
    ]));

    const agentDm = service.createOrGetDm(alice, {
      participants: [
        { type: 'person', id: 'alice' },
        { type: 'agent', id: 'agent-coder' },
      ],
    });
    expect(agentDm.dmKey).toBe('a:agent-coder|u:alice');
  });

  it('supports polymorphic members, autoReply toggle, and audit trail', () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const owner = ctx('owner-1', 'org-team', 'owner');

    const channel = service.createChannel(owner, {
      name: 'ops',
      visibility: 'public',
      members: [
        { memberType: 'agent', memberId: 'agent-ops', autoReply: true },
      ],
    });
    expect(service.eligibleAutoReplyAgents(owner.orgId, channel.id)).toEqual(['agent-ops']);

    service.updateAgentAutoReply(owner, channel.id, 'agent-ops', false);
    expect(service.eligibleAutoReplyAgents(owner.orgId, channel.id)).toEqual([]);

    const audit = service.listAuditEvents(owner, channel.id);
    expect(audit.map((e) => e.action)).toEqual([
      'conversation.created',
      'conversation.member_updated',
    ]);
  });

  it('deduplicates remote retries, rejects conflicting payloads, rejects forged orgId, and reconciles clientId', async () => {
    const service = new GatewayConversationService({ store: new SqliteGatewayConversationStore(':memory:') });
    const alice = ctx('alice', 'org-a', 'member');
    const channel = service.createChannel(alice, { name: 'general', visibility: 'public' });
    const clientId = 'client-123' as ClientId;

    // Definitely absent before any send.
    expect(service.reconcileSubmission(alice, clientId)).toEqual({ status: 'definitely_absent' });

    // Reject forged orgId from client.
    await expect(
      service.sendMessage(
        alice,
        { conversationId: channel.id, clientId, body: 'hi', claimedOrgId: 'org-other' as OrgId },
        async () => ({ ok: true }),
      ),
    ).rejects.toThrow(GatewayConversationError);

    const deliver = jest.fn(async () => ({ messageId: 'msg-1' }));
    const first = await service.sendMessage(
      alice,
      { conversationId: channel.id, clientId, body: 'hello world' },
      deliver,
    );
    expect(first.replayed).toBe(false);
    expect(deliver).toHaveBeenCalledTimes(1);

    // Retry with identical payload replays original receipt without re-executing deliver.
    const retry = await service.sendMessage(
      alice,
      { conversationId: channel.id, clientId, body: 'hello world' },
      deliver,
    );
    expect(retry.replayed).toBe(true);
    expect(retry.result).toEqual({ messageId: 'msg-1' });
    expect(deliver).toHaveBeenCalledTimes(1);

    // Reconciliation returns found_completed with original result.
    expect(service.reconcileSubmission(alice, clientId)).toEqual({
      status: 'found_completed',
      result: { messageId: 'msg-1' },
    });

    // Different payload with the same clientId fails with conflict.
    await expect(
      service.sendMessage(
        alice,
        { conversationId: channel.id, clientId, body: 'different body' },
        deliver,
      ),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});
