import type { ActorRef } from './actor';
import type { InstantMs } from './instant';

/**
 * The shared shape of a receipt: who did what, when, and in one line why.
 *
 * Domain receipts extend this shape when they need to assert additional
 * facts about an operation.
 */
export interface OperationReceipt {
  readonly receiptId: string;
  readonly issuedAt: InstantMs;
  readonly actor: ActorRef;
  readonly summary: string;
}
