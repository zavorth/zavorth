import { describe, expect, it } from 'vitest';
import type { PermissionOverride } from '@zavorth/gateway-client-core';
import {
  evaluateChannelPermissionOverride,
  evaluateRoomReplyPolicy,
} from '../../../src/domain/gateway/application/RoomReplyPolicyEvaluator';

function makeOverride(partial: Partial<PermissionOverride>): PermissionOverride {
  return {
    id: 'p1',
    orgId: 'org-1' as PermissionOverride['orgId'],
    scopeType: 'channel',
    scopeId: 'ch-1',
    targetType: 'everyone',
    targetId: 'everyone',
    allow: [],
    deny: [],
    updatedAt: Date.now(),
    ...partial,
  };
}

describe('Wave 3 Salas permission overrides and multi-agent anti-spam policy', () => {
  it('enforces user > role (allow wins) > everyone precedence', () => {
    const overrides: readonly PermissionOverride[] = [
      makeOverride({ targetType: 'everyone', targetId: 'everyone', deny: ['send_messages'] }),
      makeOverride({ targetType: 'role', targetId: 'member', allow: ['send_messages'] }),
      makeOverride({ targetType: 'user', targetId: 'u-muted', deny: ['send_messages'] }),
    ];

    expect(evaluateChannelPermissionOverride(overrides, 'u-muted', ['member'], 'send_messages')).toBe('deny');
    expect(evaluateChannelPermissionOverride(overrides, 'u-normal', ['member'], 'send_messages')).toBe('allow');
    expect(evaluateChannelPermissionOverride(overrides, 'u-guest', ['guest'], 'send_messages')).toBe('deny');
  });

  it('prevents multi-agent spam via pass, social reactions, and busy release_elsewhere', () => {
    expect(
      evaluateRoomReplyPolicy({
        agentId: 'bot-a',
        isAgentBusy: true,
        isDirectlyMentioned: false,
        mentionedAgentIds: ['bot-b'],
        alreadyAnsweredByPeer: false,
        isShortSocialAck: false,
      }).action,
    ).toBe('release_elsewhere');

    expect(
      evaluateRoomReplyPolicy({
        agentId: 'bot-a',
        isAgentBusy: false,
        isDirectlyMentioned: false,
        mentionedAgentIds: [],
        alreadyAnsweredByPeer: false,
        isShortSocialAck: true,
      }).action,
    ).toBe('social_reaction');

    expect(
      evaluateRoomReplyPolicy({
        agentId: 'bot-a',
        isAgentBusy: false,
        isDirectlyMentioned: false,
        mentionedAgentIds: [],
        alreadyAnsweredByPeer: true,
        isShortSocialAck: false,
      }).action,
    ).toBe('pass');

    expect(
      evaluateRoomReplyPolicy({
        agentId: 'bot-a',
        isAgentBusy: false,
        isDirectlyMentioned: true,
        mentionedAgentIds: ['bot-a'],
        alreadyAnsweredByPeer: true,
        isShortSocialAck: false,
      }).action,
    ).toBe('reply');
  });
});
