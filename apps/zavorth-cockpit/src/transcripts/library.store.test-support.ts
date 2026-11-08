import path from "node:path";
import { openZavorthStateDatabase } from "../state/zavorth-state-db.js";
import type { TranscriptSessionDescriptor } from "./provider-types.js";
import { TranscriptsStore } from "./store.js";

export function createTranscriptLibraryStoreFixture(stateDir: string) {
  const options = { env: { ...process.env, ZAVORTH_STATE_DIR: stateDir } };
  return {
    stateDir,
    store: new TranscriptsStore(path.join(stateDir, "transcripts"), options),
    database: () => openZavorthStateDatabase(options).db,
  };
}

export function transcriptLibrarySession(
  sessionId: string,
  overrides: Partial<TranscriptSessionDescriptor> = {},
): TranscriptSessionDescriptor {
  return {
    sessionId,
    title: sessionId,
    source: { providerId: "manual-transcript" },
    startedAt: "2026-08-20T10:00:00.000Z",
    ...overrides,
  };
}
