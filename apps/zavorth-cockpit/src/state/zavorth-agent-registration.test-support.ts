import { afterEach, expect, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import { isSessionStoreTopologyChange, sessionChanges } from "../sessions/session-row-changes.js";
import type { ZavorthAgentDatabaseRegistrationCommit } from "./zavorth-agent-db-contract.js";
import * as registryListing from "./zavorth-agent-db-registry-listing.js";
import {
  closeZavorthAgentDatabasesAsync,
  closeZavorthAgentDatabasesForTest,
  resolveZavorthAgentSqlitePath,
} from "./zavorth-agent-db.js";
import {
  captureZavorthStateDatabaseReadAdmission,
  closeZavorthStateDatabaseAsync,
} from "./zavorth-state-db-cache.js";
import {
  closeZavorthStateDatabaseForTest,
  openZavorthStateDatabase,
} from "./zavorth-state-db.js";

export function useRegistrationFixture(beforeCleanup = () => {}) {
  const subscriptions = new Set<() => void>();
  const tempDirs = useAutoCleanupTempDirTracker((cleanup) =>
    afterEach(async () => {
      beforeCleanup();
      for (const stop of subscriptions) {
        stop();
      }
      subscriptions.clear();
      vi.restoreAllMocks();
      await closeZavorthAgentDatabasesAsync();
      await closeZavorthStateDatabaseAsync();
      closeZavorthAgentDatabasesForTest();
      closeZavorthStateDatabaseForTest();
      cleanup();
    }),
  );
  function createFixture(
    env = { ZAVORTH_STATE_DIR: tempDirs.make("zavorth-registration-commit-") },
  ) {
    const shared = openZavorthStateDatabase({ env });
    const options = { agentId: "registration-commit", env };
    const target = { ...options, path: resolveZavorthAgentSqlitePath(options) };
    const admission = captureZavorthStateDatabaseReadAdmission(shared.path);
    const receipt: ZavorthAgentDatabaseRegistrationCommit = {
      agentId: target.agentId,
      agentPath: target.path,
      stateDatabasePath: shared.path,
      stateDatabaseIdentity: admission.identity.key,
    };
    const registrations = () => registryListing.readRegisteredAgentDatabases({ env }, false);
    const capture = (
      overrides: Partial<
        Parameters<typeof registryListing.captureZavorthAgentDatabaseRegistration>[0]
      > = {},
    ) =>
      registryListing.captureZavorthAgentDatabaseRegistration({
        agentId: target.agentId,
        agentPath: target.path,
        admission,
        ...overrides,
      });
    const entries = [expect.objectContaining({ agentId: target.agentId, path: target.path })];
    return { env, shared, target, admission, receipt, registrations, capture, entries };
  }
  function observeStores(database: ReturnType<typeof openZavorthStateDatabase>) {
    const trace: Array<{ kind: "commit" | "stores"; inTransaction: boolean }> = [];
    const facts: boolean[] = [];
    subscriptions.add(
      sessionChanges.subscribeFacts((change) => {
        if (isSessionStoreTopologyChange(change)) {
          facts.push(registryListing.isZavorthAgentDatabaseRegistryChange(change));
        }
      }),
    );
    const stop = sessionChanges.subscribe((change) => {
      if (isSessionStoreTopologyChange(change)) {
        trace.push({ kind: "stores", inTransaction: database.db.isTransaction });
      }
    });
    subscriptions.add(stop);
    return { trace, stop, facts };
  }
  return { createFixture, observeStores };
}
