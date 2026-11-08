import type { ZavorthConfig } from "../config/types.zavorth.js";
import type { SqliteSchemaIssue } from "../infra/sqlite-schema-contract.js";
import type { PreparedAgentDatabaseMigrationDiscovery } from "../infra/state-migrations.media-persistence-targets.js";
import type { AgentDatabaseAdmissionRefusal } from "./agent-database-admission.js";
import type { ZavorthSchemaVersions } from "./zavorth-schema-versions.js";
import type { ZavorthStateSchemaReadAdmission } from "./zavorth-state-db-contract.js";
import type { ZavorthExternalStateOwnership } from "./zavorth-state-ownership.js";

export type AgentDatabasePreflightStats = {
  schemaProcessCount: number;
  schemaInspectionCount: number;
  schemaSnapshotCount: number;
};

export type IncompatibleZavorthDatabase = {
  kind: "agent" | "state";
  path: string;
  agentId?: string;
  foundVersion: number;
  supportedVersion: number;
  writerAppVersion?: string;
};

export type IndeterminateZavorthDatabase = {
  kind: "agent" | "state";
  path: string;
  reason: string;
  agentId?: string;
};

export type DeferredStateSchemaPublication = {
  kind: "state";
  path: string;
  foundVersion: number;
  contentVersion: number;
  runId?: string;
  publishAfterMs?: number | null;
  message: string;
};

export type ZavorthDatabaseSchemaPreflight = {
  incompatible: IncompatibleZavorthDatabase[];
  indeterminate: IndeterminateZavorthDatabase[];
  agentRefusals?: AgentDatabaseAdmissionRefusal[];
  pendingMigrations?: Omit<IncompatibleZavorthDatabase, "writerAppVersion">[];
  /** Current owned schemas that need no repair; full integrity may still be pending. */
  readReadyAgentPaths?: string[];
  deferredSchemaPublications?: DeferredStateSchemaPublication[];
};

export type ZavorthStateSchemaPreflightResult = {
  databasePath: string;
  foundVersion: number | null;
  contentVersion?: number;
  deferredPublication?: DeferredStateSchemaPublication;
  issues: SqliteSchemaIssue[];
  ownership: ZavorthExternalStateOwnership | null;
  reason?: string;
  requiresWrite: boolean;
  schema: "zavorth.state-schema-preflight.v1";
  status: "exact" | "startup-repairable" | "migration-required" | "incompatible" | "indeterminate";
  targetVersion: number;
};

export type ZavorthAgentSchemaPreflightResult = Omit<
  ZavorthStateSchemaPreflightResult,
  "schema" | "ownership" | "status"
> & {
  schema: "zavorth.agent-schema-preflight.v1";
  agentId: string;
  status: "exact" | "incompatible" | "indeterminate";
};

export type ZavorthDatabaseSchemaPreflightOperation =
  | "doctor"
  | "gateway-restart"
  | "gateway-startup";

export type ZavorthDatabasePreflightOptions = {
  env: NodeJS.ProcessEnv;
  onAgentDatabaseDiscovery?: (prepared: PreparedAgentDatabaseMigrationDiscovery) => void;
  onAgentInspection?: (stats: AgentDatabasePreflightStats) => void;
  /** Reuse the registry targets captured by this admission for subsequent startup discovery. */
  onRegisteredAgentDatabases?: (targets: readonly { agentId: string; path: string }[]) => void;
  scope?: "state";
  signal?: AbortSignal;
  /** False permits isolated online readers and SQLite read marks; true preserves source bytes. */
  preserveSourceArtifacts?: boolean;
  /** Omit for current-runtime checks; updates pass their complete target pair. */
  supportedVersions?: ZavorthSchemaVersions;
  verifyCurrentSchemaShape?: boolean;
  requireStartupMigrationReadiness?: boolean;
  /** Consume this startup owner's compatibility headers once, never readiness proof. */
  reuseStartupSchemaPreparation?: boolean;
  configuredAgentDatabaseTargets?:
    | readonly { agentId: string; path: string }[]
    | ((
        registeredDatabases: readonly { agentId: string; path: string }[],
      ) => readonly { agentId: string; path: string }[]);
  configuredAgentDatabaseCandidatePaths?: readonly string[];
  /** Final verification includes required held stores without granting migration authority. */
  inspectHeldAgentDatabaseTargets?: readonly { agentId: string; path: string }[];
  agentAdmissionConfig?: ZavorthConfig;
  openStateSchemaReadAdmission?: ZavorthStateSchemaReadAdmission;
};

export type ZavorthDatabaseReadinessOptions = {
  env: NodeJS.ProcessEnv;
  onAgentInspection?: (stats: AgentDatabasePreflightStats) => void;
  onRegisteredAgentDatabases?: ZavorthDatabasePreflightOptions["onRegisteredAgentDatabases"];
} & (
  | {
      operation: "doctor";
      configuredAgentDatabaseTargets: readonly { agentId: string; path: string }[];
      config?: ZavorthConfig;
      onDeferredSchemaPublication?: (publication: DeferredStateSchemaPublication) => void;
      onVerified?: (schemas: ZavorthDatabaseSchemaPreflight) => void;
    }
  | { operation: "gateway-restart"; config?: ZavorthConfig }
  | { operation: "gateway-startup"; config: ZavorthConfig }
);
