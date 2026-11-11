/**
 * Cross-cutting contracts shared by every Zavorth domain.
 *
 * Nothing in this layer knows about a host, a transport or a rendering
 * framework: it only describes shapes that more than one domain needs.
 */

export type { ActorKind, ActorRef } from './actor';
export type { InstantMs } from './instant';
export type { Page, PageRequest } from './pagination';
export type { DomainError, DomainResult } from './result';
export type { OperationReceipt } from './receipt';
