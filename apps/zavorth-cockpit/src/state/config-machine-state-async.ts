import { normalizeConfigMachineStateKey } from "./config-machine-state-row.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db-contract.js";
import {
  executeExistingZavorthStateRead,
  withArtifactPreservingStateReads,
} from "./zavorth-state-db-readonly.js";
import { captureZavorthStateWorkerContext } from "./zavorth-state-worker-context.js";
import { createAuthProfileCredentialWriteAdmission } from "./user-model-account-authority.js";

export async function readConfigMachineStateAsync<T>(
  key: string,
  options: ZavorthStateDatabaseOptions = {},
  behavior: { artifactPreservingReadOnly?: boolean } = {},
): Promise<T | undefined> {
  const read = () =>
    executeExistingZavorthStateRead(options, { type: "machineState.read", input: { key } });
  const result = await (behavior.artifactPreservingReadOnly
    ? withArtifactPreservingStateReads(read)
    : read());
  if (!result) {
    return undefined;
  }
  // SAFETY: Each key's owner defines its persisted JSON shape.
  return result.row ? (JSON.parse(result.row.value_json) as T) : undefined;
}

export async function readVoiceWakeMachineState(
  key: "voicewake.triggers" | "voicewake.routing",
  options: ZavorthStateDatabaseOptions = {},
): Promise<{ value: unknown; updatedAtMs: number } | undefined> {
  const result = await executeExistingZavorthStateRead(options, { type: key });
  if (!result) {
    return undefined;
  }
  return result.row
    ? { value: JSON.parse(result.row.value_json) as unknown, updatedAtMs: result.row.updated_at_ms }
    : undefined;
}

export async function writeConfigMachineStateAsync(
  key: string,
  value: unknown,
  options: ZavorthStateDatabaseOptions = {},
): Promise<number> {
  const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
  const stateKey = normalizeConfigMachineStateKey(key);
  const context = captureZavorthStateWorkerContext(options);
  return runZavorthStateWorkerOperation(
    context,
    (scope) => scope.execute({ type: "machineState.write", input: { key: stateKey, value } }),
    stateKey === "authProfiles.store"
      ? { createAdmission: createAuthProfileCredentialWriteAdmission(context) }
      : undefined,
  );
}
