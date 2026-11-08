import { getZavorthDatabaseMaintenanceScope } from "./zavorth-state-db-async-lifecycle.js";
import {
  executeExistingZavorthStateRead,
  getActiveZavorthStateDatabaseReadSnapshot,
} from "./zavorth-state-db-readonly.js";
import { getExistingZavorthStateSchemaPath } from "./zavorth-state-db-schema-policy.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db.js";

const pendingReads = new Map<
  string,
  ReturnType<typeof executeExistingZavorthStateRead<{ type: "userProfiles.catalog" }>>
>();

/** Share only hydration; catalog consumers keep independent admission, authority, and leases. */
export function readUserProfileCatalogSnapshot(
  options: ZavorthStateDatabaseOptions,
  revision: { identityKey: string; profileRevision: number; bindingRevision: number },
) {
  const key =
    options.env ||
    options.database ||
    getZavorthDatabaseMaintenanceScope() ||
    getExistingZavorthStateSchemaPath() ||
    getActiveZavorthStateDatabaseReadSnapshot(options)
      ? undefined
      : JSON.stringify([revision.identityKey, revision.profileRevision, revision.bindingRevision]);
  let pending = key && pendingReads.get(key);
  if (!pending) {
    pending = executeExistingZavorthStateRead(
      options,
      { type: "userProfiles.catalog" },
      { current: true },
    ).finally(() => {
      if (key) {
        pendingReads.delete(key);
      }
    });
    if (key) {
      pendingReads.set(key, pending);
    }
  }
  return pending;
}
