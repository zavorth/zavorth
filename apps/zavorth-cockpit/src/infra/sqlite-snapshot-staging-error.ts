import {
  hydrateZavorthStateWorkerError,
  retainZavorthStateWorkerErrorPayload,
  type ZavorthStateWorkerErrorPayload,
} from "../state/zavorth-state-worker-error.js";

export function decodeSqliteSnapshotStagingError(
  payload: ZavorthStateWorkerErrorPayload | undefined,
): Error {
  const remote = new Error("SQLite snapshot staging failed");
  // SAFETY: The bundled staging worker encodes this private native-resource failure.
  retainZavorthStateWorkerErrorPayload(remote, payload as ZavorthStateWorkerErrorPayload);
  return hydrateZavorthStateWorkerError(remote, { includeOrdinary: true });
}
