/**
 * Session diagnostics over the event journal.
 *
 * The operator view of the session history: the health of the mirroring path
 * and the spend the journal recorded. Diagnostics never throw — a broken
 * journal degrades the report instead of failing it.
 */

import type {
  SessionDiagnostics,
  SessionDiagnosticsPort,
} from '../../../observability/diagnostics/SessionDiagnosticsPort.js';
import { logger } from '../../../../logger.js';
import { SessionEventJournal, getSharedSessionEventJournal } from './SessionEventJournal.js';
import { SessionEventLogMirror, getSharedSessionEventLogMirror } from './SessionEventLogMirror.js';

/** The session diagnostics of this process, over the shared journal. */
export function resolveSessionDiagnostics(): SessionDiagnosticsPort {
  const journal = getSharedSessionEventJournal();
  return new SessionJournalDiagnosticsAdapter(getSharedSessionEventLogMirror(), journal);
}

export class SessionJournalDiagnosticsAdapter implements SessionDiagnosticsPort {
  constructor(
    private readonly mirror: SessionEventLogMirror,
    private readonly journal: SessionEventJournal,
  ) {}

  public describeSessionHealth(): SessionDiagnostics {
    return {
      mirror: this.mirror.getHealth(),
      spend: this.readSpend(),
    };
  }

  private readSpend(): SessionDiagnostics['spend'] {
    try {
      return this.journal.readSpendTotals();
    } catch (error) {
      logger.error('Session journal diagnostics could not read the recorded spend', error);
      return null;
    }
  }
}
