import { resolveGlobalSingleton } from "../shared/global-singleton.js";

export type ZavorthDatabaseKind = "agent" | "state";
export type ZavorthDatabaseQuarantine = {
  kind: ZavorthDatabaseKind;
  quarantinedAt: number;
  reason: string;
};

export const DATABASE_QUARANTINE_READ_CLEANUP_ERROR_NAME = "ZavorthQuarantineReadCleanupError";

// Source and compiled worker modules must recognize the same cleanup error identity.
export const ZavorthQuarantineReadCleanupError = resolveGlobalSingleton(
  Symbol.for("zavorth.quarantineReadCleanupError"),
  () =>
    class QuarantineReadCleanupError extends AggregateError {
      constructor(
        errors: unknown[],
        readonly quarantine?: ZavorthDatabaseQuarantine,
      ) {
        super(errors, "Zavorth quarantine reader cleanup failed.", { cause: errors[0] });
        this.name = DATABASE_QUARANTINE_READ_CLEANUP_ERROR_NAME;
      }
    },
);
export type ZavorthQuarantineReadCleanupError = InstanceType<
  typeof ZavorthQuarantineReadCleanupError
>;
