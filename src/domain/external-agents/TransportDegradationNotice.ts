/**
 * Visible degradation notice emitted whenever the external-agent transport
 * chain loses richness: a richer transport failed (or probed degraded) and the
 * invocation fell back to a simpler one — or ran out of transports entirely.
 *
 * The `classification` field carries the canonical runtime failure class so
 * transport failures speak the same vocabulary as model failures (plan
 * Phase 7: unified receipts + reused failure policy).
 */

import type { TransportKind } from './TransportKind.js';
import type { RuntimeFailureClass } from '../../contracts/runtime/model/index.js';

export type TransportDegradationNotice = {
  /** Transport that failed or probed degraded; null when nothing ever succeeded. */
  from: TransportKind | null;
  /** Transport that took over; null when the chain was exhausted. */
  to: TransportKind | null;
  /** Sanitized human-readable reason (no secrets, no prompt content). */
  reason: string;
  /** Canonical failure class for the underlying transport failure. */
  classification: RuntimeFailureClass;
  /** Canonical external-transport route id (`external-agent:<id>:<kind>`). */
  routeId: string;
  at: string;
};
