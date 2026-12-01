import crypto from 'node:crypto';
import type { ConversationId, OrgId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionEvent,
  DecisionEventType,
} from '../../../contracts/decision/DecisionContract.js';
import type { DecisionStorePort } from './DecisionStore.js';

export type DecisionEventListener = (event: DecisionEvent) => void;

export class DecisionEventBus {
  readonly #store: DecisionStorePort;
  readonly #listeners = new Set<DecisionEventListener>();
  readonly #now: () => number;

  constructor(store: DecisionStorePort, now: () => number = () => Date.now()) {
    this.#store = store;
    this.#now = now;
  }

  subscribe(listener: DecisionEventListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  publish(input: {
    readonly orgId: OrgId;
    readonly conversationId?: ConversationId;
    readonly type: DecisionEventType;
    readonly decisionId: string;
    readonly revision: number;
    readonly payload: Readonly<Record<string, unknown>>;
  }): DecisionEvent {
    const event: DecisionEvent = {
      id: `devevt-${crypto.randomUUID()}`,
      seq: this.#store.nextEventSeq(input.orgId),
      orgId: input.orgId,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      type: input.type,
      decisionId: input.decisionId,
      revision: input.revision,
      payload: input.payload,
      createdAt: this.#now(),
    };
    this.#store.saveEvent(event);
    for (const listener of this.#listeners) {
      listener(event);
    }
    return event;
  }

  list(orgId: OrgId, sinceSeq = 0): readonly DecisionEvent[] {
    return this.#store.listEvents(orgId, sinceSeq);
  }
}
