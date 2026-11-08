import { StartupMaintenanceRequiredError } from "../infra/startup-maintenance-required.js";

export class ZavorthAgentDatabaseMediaMigrationRequiredError extends StartupMaintenanceRequiredError {
  constructor(
    readonly pathname: string,
    readonly schemaVersion: number,
  ) {
    super(
      "agent-media",
      `Zavorth agent database ${pathname} uses schema version ${schemaVersion}; run zavorth doctor --fix to migrate persisted media before using it.`,
    );
    this.name = "ZavorthAgentDatabaseMediaMigrationRequiredError";
  }
}
