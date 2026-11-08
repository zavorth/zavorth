import type {
  ZavorthStateDatabaseOptions,
  ZavorthStateSchemaReadAdmission,
} from "../state/zavorth-state-db-contract.js";
import { isStatePostgres } from "../state/zavorth-state-db-engine.js";
import {
  withExistingZavorthStateDatabaseArtifactPreservingReadOnly,
  withExistingZavorthStateDatabaseCurrentReadOnly,
} from "../state/zavorth-state-db-readonly.js";
import type { ZavorthStateReadOnlyDatabase } from "../state/zavorth-state-read.types.js";
import { withEngineStoreAdmission } from "./database-engine/admission-scope.js";

/** PostgreSQL reads admitted rows; SQLite retains private snapshots and legacy catalog admission. */
export function withUpdateRunRead<T>(
  operation: (database: ZavorthStateReadOnlyDatabase) => T,
  options: ZavorthStateDatabaseOptions & { allowNativeRead?: true },
  schemaAdmission?: ZavorthStateSchemaReadAdmission,
): T | undefined {
  if (isStatePostgres()) {
    return withEngineStoreAdmission(() =>
      withExistingZavorthStateDatabaseCurrentReadOnly(operation, options),
    );
  }
  const read = options.allowNativeRead
    ? withExistingZavorthStateDatabaseCurrentReadOnly
    : withExistingZavorthStateDatabaseArtifactPreservingReadOnly;
  return read(operation, options, schemaAdmission);
}
