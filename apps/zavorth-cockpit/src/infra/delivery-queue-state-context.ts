import { resolveStateDir } from "../config/state-dir.js";
import { captureZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.js";
import type { ZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.types.js";
import { isGatewayExternallySupervised } from "./gateway-supervision.js";

export type DeliveryQueueStateContext = {
  stateDir: string;
  workerContext: ZavorthStateWorkerContext;
  supervisorMode?: "external";
};

export function captureDeliveryQueueStateContext(stateDir?: string): DeliveryQueueStateContext {
  const env = resolveDeliveryQueueStateEnv(stateDir);
  return {
    workerContext: captureZavorthStateWorkerContext({ env }),
    stateDir: resolveStateDir(env),
    ...(isGatewayExternallySupervised(process.env) ? { supervisorMode: "external" as const } : {}),
  };
}

export function resolveDeliveryQueueStateEnv(
  stateDir?: string,
  context?: DeliveryQueueStateContext,
): NodeJS.ProcessEnv {
  return context
    ? {
        ...process.env,
        ZAVORTH_STATE_DIR: context.stateDir,
        // Captured absence must not inherit a later ambient supervisor mode.
        ZAVORTH_SUPERVISOR_MODE: context.supervisorMode,
      }
    : stateDir
      ? { ...process.env, ZAVORTH_STATE_DIR: stateDir }
      : process.env;
}
