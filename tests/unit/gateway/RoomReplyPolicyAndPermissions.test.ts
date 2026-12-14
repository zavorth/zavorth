import { describe, expect, it } from 'vitest';
import type { PermissionOverride } from '@zavorth/gateway-client-core';
import { evaluateChannelPermissionOverride } from '../../../src/domain/gateway/application/RoomReplyPolicyEvaluator';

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

describe('Salas permission overrides', () => {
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
});
