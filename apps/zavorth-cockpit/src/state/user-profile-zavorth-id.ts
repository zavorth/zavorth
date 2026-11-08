import { executeExistingZavorthStateRead } from "./zavorth-state-db-readonly.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db.js";
import type { ZavorthIdUserProfiles } from "./user-profile-zavorth-id.types.js";

export { ensureCanonicalUserProfileForZavorthIdIdentity } from "./user-profile-writes.js";

/** Reads display metadata and canonical references only; callers retain all access decisions. */
export async function readZavorthIdUserProfiles(
  accountIds: readonly string[],
  options: Pick<ZavorthStateDatabaseOptions, "path" | "env"> = {},
): Promise<ZavorthIdUserProfiles> {
  if (!accountIds.length) {
    return {};
  }
  const reply = await executeExistingZavorthStateRead(
    options,
    { type: "userProfiles.openClawId.read", input: { accountIds: [...accountIds] } },
    { current: true },
  );
  return reply?.profiles ?? {};
}
