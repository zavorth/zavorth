import { assertZavorthStateDatabaseOwner } from "../state/zavorth-state-db-maintenance.js";
import {
  withExistingZavorthStateDatabaseArtifactPreservingReadOnly,
  withExistingZavorthStateDatabaseReadOnly,
} from "../state/zavorth-state-db-readonly.js";
import type { WorkerOperationContext } from "../state/worker-operation-registry.js";
import { readTemplateInstallSchemaVersionRows } from "./provenance-runtime-read.kernel.js";

export const templateInstallSchemaOperations = {
  "templates.install-schema-versions": (
    input: { artifactPreservingReadOnly: boolean },
    context: WorkerOperationContext,
  ) => {
    const read = input.artifactPreservingReadOnly
      ? withExistingZavorthStateDatabaseArtifactPreservingReadOnly
      : withExistingZavorthStateDatabaseReadOnly;
    return read(({ db, path: pathname }) => {
      assertZavorthStateDatabaseOwner(db, { pathname });
      return readTemplateInstallSchemaVersionRows(db);
    }, context.stateOptions());
  },
};
