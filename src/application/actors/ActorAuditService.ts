import crypto from 'node:crypto';
import type {
  ActorAuditEvent,
  ActorSqliteStore,
} from '../../infrastructure/actors/ActorSqliteStore.js';

export type ActorAuditEventType =
  | 'actor_registered'
  | 'actor_status_updated'
  | 'bundle_bound'
  | 'coupon_created'
  | 'coupon_redeemed'
  | 'coupon_status_updated'
  | 'actor_blocked'
  | 'actor_unblocked';

export interface RecordActorAuditInput {
  readonly eventType: ActorAuditEventType;
  readonly actorId: string;
  readonly surface: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export class ActorAuditService {
  public constructor(private readonly store: ActorSqliteStore) {}

  public recordEvent(input: RecordActorAuditInput): ActorAuditEvent {
    const event: ActorAuditEvent = {
      eventId: `aud_${crypto.randomBytes(8).toString('hex')}`,
      eventType: input.eventType,
      actorId: input.actorId,
      surface: input.surface,
      details: input.details,
      timestamp: new Date().toISOString(),
    };

    this.store.recordAuditEvent(event);
    return event;
  }

  public listEvents(filter?: { actorId?: string; eventType?: string }): ActorAuditEvent[] {
    return this.store.listAuditEvents(filter);
  }
}
