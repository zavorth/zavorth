import type { PluginCompatRecord } from "./types.js";

export const SQLITE_RUNTIME_COMPAT_RECORDS = [
  {
    code: "sqlite-runtime-native-access",
    status: "deprecated",
    owner: "sdk",
    deprecated: "2026-10-09",
    warningStarts: "2026-10-09",
    removeAfter: "2026-12-31",
    replacement:
      "Use openZavorthAgentSqliteWorkerStoreV2 with required live authority and serializable domain commands. Worker backends use sqlite-worker-runtime primitives; explicit readOnly inspection and offline Doctor maintenance retain their native contracts. Native callbacks are not serialized or moved by adding await. Released calls retain their signatures and synchronous transaction ordering through the deprecation period and are removed in the first January 2027 stable release after the final compatibility day, 2026-12-31.",
    docsPath: "/plugins/sdk-migration/how-to-migrate#replace-native-sqlite-runtime-writes",
    surfaces: [
      "zavorth/plugin-sdk/sqlite-runtime.openNodeSqliteDatabase writable handles",
      "zavorth/plugin-sdk/sqlite-runtime.openZavorthAgentSqliteWorkerStore publicationSource.DatabaseSync",
      "zavorth/plugin-sdk/sqlite-runtime.openZavorthAgentDatabase",
      "zavorth/plugin-sdk/sqlite-runtime.borrowZavorthAgentDatabase",
      "zavorth/plugin-sdk/sqlite-runtime.withZavorthAgentDatabaseAsync",
      "zavorth/plugin-sdk/sqlite-runtime.withZavorthAgentDatabaseWrite",
      "zavorth/plugin-sdk/sqlite-runtime.runZavorthAgentWriteAdmission",
      "zavorth/plugin-sdk/sqlite-runtime.runSqliteImmediateTransaction",
      "zavorth/plugin-sdk/sqlite-runtime.runSqliteImmediateTransactionSync",
      "zavorth/plugin-sdk/sqlite-runtime.executeSqliteQuerySync",
      "zavorth/plugin-sdk/sqlite-runtime.executeSqliteQueryTakeFirstSync",
      "zavorth/plugin-sdk/sqlite-runtime.iterateSqliteQuerySync",
      "zavorth/plugin-sdk/sqlite-runtime.prepareSqliteQuerySync",
      "zavorth/plugin-sdk/sqlite-runtime.getNodeSqliteKysely",
    ],
    diagnostics: [
      "TypeScript @deprecated annotations and one shared warning per plugin identity and capability family on actual legacy use; unscoped consumers share a bounded SDK warning",
    ],
  },
] as const satisfies readonly PluginCompatRecord[];
