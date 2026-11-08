import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../test/helpers/temp-dir.js";
import { drainSessionStoreWriterQueuesForTest } from "../../config/sessions/store-writer-state.test-support.js";
import type { ReplyOperation } from "../../sessions/session-controller.js";
import { disposeZavorthAgentDatabaseByPath } from "../../state/zavorth-agent-db-disposal.js";
import {
  closeZavorthAgentDatabasesAsync,
  isZavorthAgentDatabaseOpen,
  openZavorthAgentDatabase,
} from "../../state/zavorth-agent-db.js";
import { createAgentAccountingPersistenceFixture } from "./agent-runner-result-accounting.persistence.test-support.js";

export function createDeliverySuite() {
  const tempDirs = useAutoCleanupTempDirTracker(afterEach);
  const operations: ReplyOperation[] = [];
  let suiteRoot: string;
  let storePath: string;
  let fixtureSequence = 0;
  beforeAll(() => {
    // zavorth-temp-dir: allow suite database root drains before removal
    suiteRoot = fs.mkdtempSync(
      path.join(fs.realpathSync.native(os.tmpdir()), "zavorth-accounting-suite-"),
    );
    storePath = path.join(suiteRoot, "zavorth-agent.sqlite");
    openZavorthAgentDatabase({ agentId: "main", path: storePath });
  });
  afterAll(async () => {
    await drainSessionStoreWriterQueuesForTest();
    await disposeZavorthAgentDatabaseByPath(storePath);
    await closeZavorthAgentDatabasesAsync(suiteRoot);
    expect(isZavorthAgentDatabaseOpen(storePath)).toBe(false);
    fs.rmSync(suiteRoot, { recursive: true, force: true });
  });
  afterEach(() => {
    for (const operation of operations.splice(0)) {
      operation.complete();
    }
  });
  return {
    get storePath() {
      return storePath;
    },
    createFixture: () =>
      createAgentAccountingPersistenceFixture({
        storePath,
        root: tempDirs.make("zavorth-context-pressure-"),
        fixtureId: ++fixtureSequence,
        registerOperation: (operation) => {
          operations.push(operation);
        },
      }),
    async reopen() {
      await drainSessionStoreWriterQueuesForTest();
      await disposeZavorthAgentDatabaseByPath(storePath);
      openZavorthAgentDatabase({ agentId: "main", path: storePath });
    },
  };
}
