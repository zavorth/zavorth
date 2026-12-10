/**
 * External agent session store (PLANO-5 L4).
 *
 * Backed by ExternalAgentSessionSqliteStore (SQLite table `external_agent_sessions`).
 * Performs automatic one-shot migration of any existing legacy JSON files with
 * atomic purge upon initialization, ensuring Zero Dead Code and zero duplicate storage.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type {
  ExternalAgentSessionBinding,
  SessionResumeMode,
} from '../../../domain/ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import {
  ExternalAgentSessionSqliteStore,
  type ExternalAgentSessionRecord,
  type ExternalAgentSessionStatus,
} from './ExternalAgentSessionSqliteStore.js';
import { logger } from '../../../logger.js';

export type ExternalAgentSessionStoreRuntime = {
  now?: () => Date;
  projectRoot?: string;
  sqliteStore?: ExternalAgentSessionSqliteStore;
};

export class ExternalAgentSessionStore {
  private readonly sqliteStore: ExternalAgentSessionSqliteStore;

  constructor(runtime: ExternalAgentSessionStoreRuntime = {}) {
    this.sqliteStore =
      runtime.sqliteStore ??
      new ExternalAgentSessionSqliteStore({
        now: runtime.now,
        projectRoot: runtime.projectRoot,
      });

    // Auto-migrate legacy files on instantiation
    try {
      this.sqliteStore.migrateLegacyJsonFilesOneShot();
    } catch (error) { logger.debug('Best-effort one-shot migration', error); }
  }

  public load(profileId: string): ExternalAgentSessionBinding | null {
    return this.sqliteStore.load(profileId);
  }

  public loadRecord(profileId: string): ExternalAgentSessionRecord | null {
    return this.sqliteStore.loadRecord(profileId);
  }

  public save(
    profileId: string,
    transportKind: ExternalAgentSessionBinding['transportKind'],
    sessionId: string,
    resumeMode: SessionResumeMode,
  ): ExternalAgentSessionBinding {
    return this.sqliteStore.save(profileId, transportKind, sessionId, resumeMode);
  }

  public clear(profileId: string): void {
    this.sqliteStore.clear(profileId);
  }

  public updateStatus(profileId: string, status: ExternalAgentSessionStatus): void {
    this.sqliteStore.updateStatus(profileId, status);
  }

  public listSessions(statusFilter?: ExternalAgentSessionStatus): ExternalAgentSessionRecord[] {
    return this.sqliteStore.listSessions(statusFilter);
  }

  public probeAndExpireSessions(): { checked: number; expired: number } {
    return this.sqliteStore.probeAndExpireSessions();
  }

  public close(): void {
    this.sqliteStore.close();
  }
}
