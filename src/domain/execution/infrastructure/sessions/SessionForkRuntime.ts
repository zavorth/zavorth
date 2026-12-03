/**
 * Resolution of the session fork owner.
 *
 * The fork owner is a process-wide service: the bound runtime when the
 * composition root booted one, otherwise a journal-backed owner created on
 * demand over the process-wide journal. Either way there is exactly one fork
 * decision per process, and no surface can silently fork without lineage.
 */

import { getSharedSessionEventJournal } from './SessionEventJournal.js';
import { SessionForkService } from './SessionForkService.js';
import { SessionJournalProjection } from './SessionJournalProjection.js';
import {
  bindSessionForkRuntime,
  resolveSessionForkRuntime,
} from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';
import type { SessionForkPort } from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';

/** The fork owner of this process. */
export function resolveSessionForkService(): SessionForkPort {
  const bound = resolveSessionForkRuntime();
  if (bound) return bound;

  const journal = getSharedSessionEventJournal();
  const service = new SessionForkService(journal, new SessionJournalProjection(journal));
  bindSessionForkRuntime(service);
  return service;
}
