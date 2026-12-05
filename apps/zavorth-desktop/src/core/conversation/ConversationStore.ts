import {
  atom,
  computed,
  readonlyType,
  type ReadableAtom,
  type WritableAtom,
} from 'nanostores';
import type {
  ConversationBackend,
  ConversationDeliveryPlane,
  ConversationId,
  ConversationTarget,
  GroupId,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';

export const PERSONAL_ORG_ID = 'org-personal' as OrgId;
export const LOCAL_USER_ID = 'user-local' as UserId;

let pendingLegacyGroupMembers: readonly SessionId[] = [];
const selection = atom<ConversationTarget | null>(null);
export const selectedConversationStore = readonlyType(selection);

export function createDirectConversationTarget(input: {
  readonly id: string;
  readonly backend: ConversationBackend;
  readonly orgId?: OrgId;
}): ConversationTarget {
  const id = requiredId(input.id, 'conversation');
  return {
    id: id as ConversationId,
    orgId: input.orgId ?? PERSONAL_ORG_ID,
    backend: input.backend,
    kind: 'direct',
    sessionId: id as SessionId,
  };
}

export function createRoomConversationTarget(input: {
  readonly id: string;
  readonly memberSessionIds: readonly string[];
  readonly backend?: ConversationBackend;
  readonly orgId?: OrgId;
  readonly deliveryPlane?: ConversationDeliveryPlane;
}): ConversationTarget {
  const id = requiredId(input.id, 'room');
  return {
    id: id as ConversationId,
    orgId: input.orgId ?? PERSONAL_ORG_ID,
    backend: input.backend ?? 'gateway',
    kind: 'channel',
    groupId: id as GroupId,
    memberSessionIds: normalizeSessionIds(input.memberSessionIds),
    ...(input.deliveryPlane ? { deliveryPlane: input.deliveryPlane } : {}),
  };
}

export function selectDirectConversation(input: {
  readonly id: string;
  readonly backend: ConversationBackend;
  readonly orgId?: OrgId;
}): ConversationTarget {
  const target = createDirectConversationTarget(input);
  pendingLegacyGroupMembers = [];
  selection.set(target);
  return target;
}

export function selectRoomConversation(input: {
  readonly id: string;
  readonly memberSessionIds: readonly string[];
  readonly backend?: ConversationBackend;
  readonly orgId?: OrgId;
  readonly deliveryPlane?: ConversationDeliveryPlane;
}): ConversationTarget {
  const target = createRoomConversationTarget(input);
  pendingLegacyGroupMembers = [];
  selection.set(target);
  return target;
}

export function clearConversationSelection(): void {
  pendingLegacyGroupMembers = [];
  selection.set(null);
}

const activeSessionView = computed(selection, (target) => target?.id ?? '');
const chatSessionView = computed(selection, (target) =>
  target?.kind === 'direct' && target.backend === 'gateway' ? target.sessionId : null,
);
const activeGroupView = computed(selection, (target) =>
  target?.kind === 'channel' ? target.groupId : null,
);
const activeGroupMembersView = computed(selection, (target) =>
  target?.kind === 'channel' ? target.memberSessionIds : null,
);

/** Legacy writable views adapt callers to the canonical selection without duplicating it. */
export const activeSessionIdStore = selectionView(activeSessionView, (id: string) => {
  if (!id) {
    clearConversationSelection();
    return;
  }
  if (selection.get()?.id === id) return;
  selectDirectConversation({ id, backend: 'local' });
});

export const chatSessionIdStore = selectionView(chatSessionView, (id: string | null) => {
  const current = selection.get();
  if (id === null) {
    if (current?.kind === 'direct' && current.backend === 'gateway') clearConversationSelection();
    return;
  }
  selectDirectConversation({ id, backend: 'gateway' });
});

export const activeGroupIdStore = selectionView(activeGroupView, (id: string | null) => {
  const current = selection.get();
  if (id === null) {
    pendingLegacyGroupMembers = [];
    if (current?.kind === 'channel') clearConversationSelection();
    return;
  }
  selectRoomConversation({
    id,
    memberSessionIds: current?.kind === 'channel' ? current.memberSessionIds : pendingLegacyGroupMembers,
    orgId: current?.orgId,
    deliveryPlane: current?.kind === 'channel' ? current.deliveryPlane : undefined,
  });
});

export const activeGroupMembersStore = selectionView(
  activeGroupMembersView,
  (memberSessionIds: readonly string[] | null) => {
    const current = selection.get();
    if (memberSessionIds === null) {
      pendingLegacyGroupMembers = [];
      if (current?.kind === 'channel') clearConversationSelection();
      return;
    }
    if (current?.kind !== 'channel') {
      pendingLegacyGroupMembers = normalizeSessionIds(memberSessionIds);
      return;
    }
    selectRoomConversation({
      id: current.id,
      memberSessionIds,
      backend: current.backend,
      orgId: current.orgId,
    });
  },
);

type SelectionView<Value, Input> = Omit<WritableAtom<Value>, 'set'> & {
  set(value: Input): void;
};

function selectionView<Value, Input>(
  view: ReadableAtom<Value>,
  set: (value: Input) => void,
): SelectionView<Value, Input> {
  return {
    eq: view.eq,
    get: () => view.get(),
    get init() { return view.init; },
    get lc() { return view.lc; },
    listen: (listener) => view.listen(listener),
    notify: (oldValue) => view.notify(oldValue),
    off: () => view.off(),
    subscribe: (listener) => view.subscribe(listener),
    get value() { return view.value; },
    set,
  };
}

function requiredId(value: string, label: string): string {
  const id = value.trim();
  if (!id) throw new Error(`A non-empty ${label} id is required.`);
  return id;
}

function normalizeSessionIds(ids: readonly string[]): readonly SessionId[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))] as SessionId[];
}


export interface PendingBotDmRequest {
  readonly botId: string;
  readonly botName: string;
}

export const pendingBotDmStore = atom<PendingBotDmRequest | null>(null);

export function requestBotConversationDm(botId: string, botName: string): void {
  pendingBotDmStore.set({ botId, botName });
}
