import { afterEach, describe, expect, it } from 'vitest';
import {
  canReusePriorSessionFields,
  resolveConversationBackend,
  resolveSessionOwner,
  sessionOwnerBackend,
  sessionOwnersEqual,
  stampSessionOwner,
} from '../src/core/session/sessionOwnerStamp';
import type { SessionOwnerStamp, WorkspaceSession } from '../src/core/session/types';
import { sessionsStore } from '../src/core/session/SessionBus';
import {
  clearConversationSelection,
  selectDirectConversation,
} from '../src/core/conversation/ConversationStore';
import { conversationTargetForSession } from '../src/core/conversation/SessionConversationHistory';

const owner = (connectionId: string, profile = 'default'): SessionOwnerStamp => ({
  connectionId,
  profile,
});

function session(id: string, ownerStamp?: SessionOwnerStamp): WorkspaceSession {
  return {
    id,
    title: id,
    isPinned: false,
    createdAt: 1,
    updatedAt: 1,
    messages: [],
    subagents: [],
    activeTasks: [],
    ...(ownerStamp ? { owner: ownerStamp } : {}),
  };
}

afterEach(() => {
  sessionsStore.set([]);
  clearConversationSelection();
});

describe('session owner identity', () => {
  it('is null without a connected gateway or a named endpoint', () => {
    expect(
      resolveSessionOwner({ connected: false, url: 'wss://gateway.example', profileName: 'work' }),
    ).toBeNull();
    expect(resolveSessionOwner({ connected: true, url: '   ', profileName: 'work' })).toBeNull();
    expect(resolveSessionOwner({ connected: true, url: '', profileName: null })).toBeNull();
  });

  it('normalizes the endpoint and defaults a missing profile', () => {
    expect(
      resolveSessionOwner({
        connected: true,
        url: ' wss://gateway.example:8443/ ',
        profileName: ' work ',
      }),
    ).toEqual({ connectionId: 'wss://gateway.example:8443', profile: 'work' });
    expect(
      resolveSessionOwner({ connected: true, url: 'ws://127.0.0.1:7331', profileName: '  ' }),
    ).toEqual({ connectionId: 'ws://127.0.0.1:7331', profile: 'default' });
  });

  it('compares endpoint and profile, treating an absent owner as the local plane', () => {
    expect(sessionOwnersEqual(undefined, undefined)).toBe(true);
    expect(sessionOwnersEqual(owner('a'), owner('a'))).toBe(true);
    expect(sessionOwnersEqual(owner('a'), owner('a', 'other'))).toBe(false);
    expect(sessionOwnersEqual(owner('a'), owner('b'))).toBe(false);
    expect(sessionOwnersEqual(owner('a'), undefined)).toBe(false);
    expect(sessionOwnersEqual(undefined, owner('a'))).toBe(false);
  });
});

describe('row stamping', () => {
  it('returns the same row when there is no owner', () => {
    const row = { id: 'sess-1', title: 'Local' };
    expect(stampSessionOwner(row, null)).toBe(row);
    expect(stampSessionOwner(row, undefined)).toBe(row);
  });

  it('stamps an unowned row with the serving owner', () => {
    const row = { id: 'sess-1', title: 'Remote' };
    const stamped = stampSessionOwner(row, owner('wss://remote.example:7443', 'work'));
    expect(stamped).not.toBe(row);
    expect(stamped).toEqual({
      id: 'sess-1',
      title: 'Remote',
      owner: { connectionId: 'wss://remote.example:7443', profile: 'work' },
    });
  });

  it('never clobbers an exact owner already on the row', () => {
    const exact = { id: 'sess-1', owner: owner('wss://first.example', 'a') };
    expect(stampSessionOwner(exact, owner('wss://second.example', 'b'))).toBe(exact);
  });
});

describe('owner policy', () => {
  it('maps an owner to the gateway plane and an absent owner to local', () => {
    expect(sessionOwnerBackend(owner('wss://remote.example'))).toBe('gateway');
    expect(sessionOwnerBackend(undefined)).toBe('local');
  });

  it('lets an exact gateway owner win even while the socket is down', () => {
    expect(resolveConversationBackend(owner('wss://remote.example'), false)).toBe('gateway');
    expect(resolveConversationBackend(owner('wss://remote.example'), true)).toBe('gateway');
  });

  it('uses the ambient plane for unlisted or synthetic rows', () => {
    expect(resolveConversationBackend(undefined, true)).toBe('gateway');
    expect(resolveConversationBackend(undefined, false)).toBe('local');
  });

  it('only reuses cached fields for the same plane and exact owner', () => {
    const first = owner('wss://one.example', 'work');
    const sameGatewayOtherProfile = owner('wss://one.example', 'personal');
    const otherGateway = owner('wss://two.example', 'work');

    expect(canReusePriorSessionFields(undefined, undefined)).toBe(true);
    expect(canReusePriorSessionFields(first, first)).toBe(true);
    expect(canReusePriorSessionFields(first, sameGatewayOtherProfile)).toBe(false);
    expect(canReusePriorSessionFields(first, otherGateway)).toBe(false);
    expect(canReusePriorSessionFields(first, undefined)).toBe(false);
    expect(canReusePriorSessionFields(undefined, first)).toBe(false);
  });
});

describe('conversation target from the row owner', () => {
  it('resumes a gateway-owned row on the gateway plane despite a stale local selection', () => {
    sessionsStore.set([session('sess-gw', owner('wss://remote.example:7443', 'work'))]);
    selectDirectConversation({ id: 'sess-gw', backend: 'local' });

    expect(conversationTargetForSession('sess-gw')).toMatchObject({
      id: 'sess-gw',
      sessionId: 'sess-gw',
      kind: 'direct',
      backend: 'gateway',
    });
  });

  it('keeps an unowned row on the local plane', () => {
    sessionsStore.set([session('sess-local')]);
    clearConversationSelection();

    expect(conversationTargetForSession('sess-local').backend).toBe('local');
  });

  it('reuses an exact selection that already names the right plane', () => {
    sessionsStore.set([session('sess-gw', owner('wss://remote.example:7443', 'work'))]);
    const selected = selectDirectConversation({ id: 'sess-gw', backend: 'gateway' });

    expect(conversationTargetForSession('sess-gw')).toBe(selected);
  });
});
