import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import type { ZavorthStateDatabaseOptions } from "../state/zavorth-state-db.js";
import { captureZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.js";
import { withProjectCheckoutLifecycle } from "./project-checkout.js";
import {
  prepareProjectRegistration,
  registerPreparedProjectRegistry,
} from "./project-registration.js";
import type { ProjectRegistryRecord } from "./project-registry.types.js";

export async function registerClonedProjectRegistry(
  input: { path: string; name: string; originUrl: string },
  options: Pick<ZavorthStateDatabaseOptions, "path" | "env"> = {},
): Promise<ProjectRegistryRecord> {
  const env = cloneEnvWithPlatformSemantics(options.env ?? process.env);
  const context = captureZavorthStateWorkerContext({ path: options.path, env });
  const prepared = await prepareProjectRegistration({ ...input, source: "cloned" });
  return await withProjectCheckoutLifecycle(
    prepared.project.repoRoot,
    { path: context.admission.databasePath, env },
    (lease) => registerPreparedProjectRegistry(prepared, lease, context),
  );
}
