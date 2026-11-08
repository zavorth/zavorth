import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import { resolveStateDir } from "../config/state-dir.js";
import { isStateDatabaseReadAdmissionInvalidatedError } from "./zavorth-state-db-async-lifecycle.js";
import {
  captureZavorthStateDatabaseReadAdmission,
  openClawStateDatabaseCache,
} from "./zavorth-state-db-cache.js";
import { resolveZavorthStateSqlitePath } from "./zavorth-state-db.paths.js";
import {
  captureZavorthStateReadContextWithAdmission,
  captureZavorthStateReadWorkerContextWithAdmission,
  captureZavorthStateWorkerContextWithAdmission,
} from "./zavorth-state-worker-context.capture.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";

export type ZavorthStateReadContext = ReturnType<
  typeof captureZavorthStateReadContextWithAdmission
>;

/** Capture read authority without constructing a worker environment. */
export function captureZavorthStateReadContext(
  pathname = resolveZavorthStateSqlitePath(),
): ZavorthStateReadContext {
  return captureZavorthStateReadContextWithAdmission(
    pathname,
    captureZavorthStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownZavorthStateDatabaseIdentity,
  );
}

/** Read-only workers need resolved runtime facts, not the initialization environment. */
export function captureZavorthStateReadWorkerContext(
  options: { path?: string; env?: NodeJS.ProcessEnv } = {},
): ZavorthStateWorkerContext {
  return captureZavorthStateReadWorkerContextWithAdmission(
    options,
    captureZavorthStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownZavorthStateDatabaseIdentity,
  );
}

/** Resident readers retain their source and schema policy without re-admitting each publication. */
export function prepareZavorthStateReadSource(input: { path: string; env?: NodeJS.ProcessEnv }) {
  const env = cloneEnvWithPlatformSemantics(input.env ?? process.env);
  env.OPENCLAW_STATE_DIR = resolveStateDir(env);
  const options = { path: path.resolve(input.path), env };
  const inSourceContext = AsyncLocalStorage.snapshot();
  const original = captureZavorthStateReadContext(options.path);
  let context = original;
  let worker: ZavorthStateWorkerContext | undefined;

  const refresh = () => {
    original.maintenanceScope?.assertAdmission();
    if (!original.admission.identity.key.startsWith("file:")) {
      original.admission.assertCurrent();
    }
    const next = captureZavorthStateReadContext(options.path);
    const source = original.admission.identity;
    if (
      next.admission.identity.key !== source.key ||
      next.admission.identity.birthtime !== source.birthtime ||
      next.maintenanceScope !== original.maintenanceScope ||
      next.existingSchemaPath !== original.existingSchemaPath ||
      next.gatewayServiceInstallation !== original.gatewayServiceInstallation
    ) {
      throw new Error("Prepared state read source changed before read admission");
    }
    return (context = next);
  };
  const current = () => {
    context.maintenanceScope?.assertAdmission();
    try {
      context.admission.assertCurrent();
      if (context.admission.identity.key.startsWith("file:")) {
        return context;
      }
    } catch (error) {
      if (!isStateDatabaseReadAdmissionInvalidatedError(error)) {
        throw error;
      }
    }
    return inSourceContext(refresh);
  };
  const prepareWorker = () => {
    const next = refresh();
    worker ??= captureZavorthStateWorkerContext(options);
    if (worker.admission !== next.admission) {
      worker = { ...worker, ...next };
    }
    return worker;
  };
  return {
    current,
    workerContext: () => inSourceContext(prepareWorker),
    withCurrent<T>(consume: (context: ZavorthStateWorkerContext) => T): T {
      return inSourceContext(() => consume(prepareWorker()));
    },
  };
}

export function captureZavorthStateWorkerContext(
  options: Parameters<typeof captureZavorthStateWorkerContextWithAdmission>[0] = {},
): ZavorthStateWorkerContext {
  return captureZavorthStateWorkerContextWithAdmission(
    options,
    captureZavorthStateDatabaseReadAdmission,
    openClawStateDatabaseCache.getKnownZavorthStateDatabaseIdentity,
  );
}
