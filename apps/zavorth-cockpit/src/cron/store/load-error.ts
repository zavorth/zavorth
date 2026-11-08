import type { SqliteWorkerReply } from "../../infra/sqlite-worker-contract.js";
import {
  encodeZavorthStateWorkerError,
  hydrateZavorthStateWorkerError,
  retainZavorthStateWorkerErrorPayload,
} from "../../state/zavorth-state-worker-error.js";

type CronLoadError = Extract<SqliteWorkerReply, { ok: false }>["error"];

export function serializeCronLoadError(value: unknown): CronLoadError {
  const error = value instanceof Error ? value : new Error(String(value));
  const code = "code" in error ? error.code : undefined;
  const sharedState = encodeZavorthStateWorkerError(error, { includeOrdinary: true });
  return {
    name: error.name,
    message: error.message,
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(sharedState ? { sharedState } : {}),
  };
}

export function restoreCronLoadError(value: CronLoadError): Error {
  const error = Object.assign(new Error(value.message), {
    name: value.name,
    ...(value.code === undefined ? {} : { code: value.code }),
  });
  if (value.sharedState) {
    retainZavorthStateWorkerErrorPayload(error, value.sharedState);
  }
  return hydrateZavorthStateWorkerError(error, { includeOrdinary: true });
}
