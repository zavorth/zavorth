import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { expect, onTestFinished, vi } from "vitest";
import { writeSessionEntry } from "../config/sessions/session-accessor.sqlite-entry-store.js";
import type { ZavorthConfig } from "../config/types.zavorth.js";
import { reconstructAgentDeletionJournal } from "../state/agent-deletion-journal-recovery.js";
import { readAgentDeletionRecoveryHolds } from "../state/agent-deletion-journal-recovery.kernel.js";
import {
  closeZavorthAgentDatabasesForTest,
  runZavorthAgentWriteTransaction,
} from "../state/zavorth-agent-db.js";
import {
  openZavorthStateDatabase,
  closeZavorthStateDatabaseForTest,
  runZavorthStateWriteTransaction,
} from "../state/zavorth-state-db.js";
import { captureEnv, setTestEnvValue } from "../test-utils/env.js";
import { nodeFilePath } from "../test-utils/node-file-path.js";
import {
  createZavorthTestState,
  type ZavorthTestState,
} from "../test-utils/zavorth-test-state.js";

export async function createAgentTestState(
  label: string,
  options: Parameters<typeof createZavorthTestState>[0] = {},
  beforeCleanup = () => {
    closeZavorthAgentDatabasesForTest();
    closeZavorthStateDatabaseForTest();
  },
) {
  const state = await createZavorthTestState({ scenario: "minimal", label, ...options });
  onTestFinished(async () => {
    beforeCleanup();
    await state.cleanup();
  });
  const readConfig = () => fs.readFile(state.configPath, "utf8");
  return Object.assign(state, {
    readConfig,
    readJsonConfig: async (): Promise<ZavorthConfig> => JSON.parse(await readConfig()),
  });
}

export async function expectMissing(...paths: string[]) {
  for (const file of paths) {
    await expect(fs.stat(file)).rejects.toMatchObject({ code: "ENOENT" });
  }
}

export async function prepareRecoveryHolds(
  state: ZavorthTestState,
  agentId: string,
  held = [
    { agentId, path: path.join(state.agentDir(agentId), "zavorth-agent.sqlite") },
    { agentId, path: state.path("parked", "zavorth-agent.sqlite") },
    { agentId: "kept", path: path.join(state.agentDir("kept"), "zavorth-agent.sqlite") },
  ],
) {
  for (const target of held) {
    const key = `agent:${target.agentId}:main`;
    const entry = { sessionId: `preserved-${target.agentId}`, updatedAt: 1 };
    runZavorthAgentWriteTransaction(
      (database) => writeSessionEntry(database, key, entry, { previousEntry: null }),
      { ...target, env: state.env },
    );
  }
  closeZavorthAgentDatabasesForTest();
  runZavorthStateWriteTransaction(
    (database) => {
      database.db.exec("DROP TABLE agent_deletion_journal");
      reconstructAgentDeletionJournal(database, held);
    },
    { env: state.env },
  );
  return {
    held,
    bytes: await Promise.all(held.map((target) => fs.readFile(target.path))),
    readBytes: () => Promise.all(held.map((target) => fs.readFile(target.path))),
    readHolds: () => readAgentDeletionRecoveryHolds(openZavorthStateDatabase({ env: state.env })),
  };
}

type PreparationPhase = "workspace" | "workspace-write" | "config";
export function installWorkspacePreparationPause(
  workspace: string,
  phase: PreparationPhase,
  pause: (phase: PreparationPhase) => Promise<void>,
): () => void {
  const nativeModeEnv = captureEnv(["FS_SAFE_NATIVE_MODE"]);
  if (phase === "workspace-write") {
    setTestEnvValue("FS_SAFE_NATIVE_MODE", "off");
  }
  const realAccess = fs.access.bind(fs);
  const access = vi.spyOn(fs, "access").mockImplementation(async (file, mode) => {
    if (phase === "workspace" && file === path.join(workspace, "AGENTS.md")) {
      await pause("workspace");
    }
    return await realAccess(file, mode);
  });
  const realOpen = fs.open.bind(fs);
  const restoreWrites: Array<() => void> = [];
  let writePaused = false;
  const open = vi.spyOn(fs, "open").mockImplementation(async (file, flags, mode) => {
    const handle = await realOpen(file, flags, mode);
    const filePath = nodeFilePath(file);
    if (
      phase === "workspace-write" &&
      filePath &&
      path.dirname(filePath) === workspace &&
      typeof flags === "number" &&
      (flags & fsConstants.O_EXCL) !== 0
    ) {
      const realWrite = handle.write.bind(handle);
      const write = vi.spyOn(handle, "write").mockImplementation(async (...args) => {
        const result = await realWrite(...args);
        if (!writePaused) {
          writePaused = true;
          await pause("workspace-write");
        }
        return result;
      });
      restoreWrites.push(() => write.mockRestore());
    }
    return handle;
  });
  return () => {
    open.mockRestore();
    for (const restore of restoreWrites) {
      restore();
    }
    access.mockRestore();
    nativeModeEnv.restore();
  };
}
