/** File-host lifecycle contracts shared by local operations and remote workspace adapters. */
import type { ArchiveLogger } from "../../infra/archive.js";
import type { ZavorthHubDownloadResult } from "../../infra/zavorthhub-artifacts.js";
import type {
  ZavorthHubSkillVerificationResponse,
  ZavorthHubSkillsShTrustState,
} from "../../infra/zavorthhub-skills.js";
import type { PackageDirInstallTransaction } from "../../infra/install-package-dir.js";
import type {
  PluginHookSkillArtifact,
  PluginHookSkillChangedEvent,
} from "../../plugins/hook-skill.types.js";
import type { SkillInstallSpec, SkillsInstallPreferences } from "../types.js";
import type { SkillInstallResult } from "./install-types.js";
import type { ZavorthHubSkillFileState } from "./skill-tree-digest.js";

/** Result shape for installing a skill archive into a workspace skills dir. */
export type SkillArchiveInstallResult =
  | { ok: true; targetDir: string; transaction?: PackageDirInstallTransaction }
  | {
      ok: false;
      error: string;
      failureKind: SkillArchiveInstallFailureKind;
      replacementBlocked?: string;
      recoveryIncomplete?: boolean;
    };

export type SkillArchiveInstallFailureKind = "invalid-request" | "unavailable";

export type SkillRootInstallFiles = {
  workspaceDir: string;
  slug: string;
  extractedRoot: string;
  mode: "install" | "update";
  timeoutMs?: number;
  logger?: ArchiveLogger;
  rootMarkers?: readonly string[];
  /** Revalidate the caller at the workspace host's final filesystem publication. */
  beforePersistentApply?: () => void;
  /** Keep a deferred replacement bound to its current package lifecycle owner. */
  assertOwned?: () => void;
  /** Undefined skips the native update guard; null means the install was absent. */
  expectedZavorthHubState?: ZavorthHubSkillFileState | null;
  /** Retain the previous directory until the package install settles. */
  deferCommit?: boolean;
};

export type SkillRootApplyResult =
  | {
      ok: true;
      targetDir: string;
      mode: "install" | "update";
      before?: PluginHookSkillArtifact;
      after?: PluginHookSkillArtifact;
      transaction?: PackageDirInstallTransaction;
    }
  | Extract<SkillArchiveInstallResult, { ok: false }>;

export type ZavorthHubSkillDownloadedArtifactLock = {
  kind: ZavorthHubDownloadResult["artifact"];
  sha256: string;
  integrity: string;
};

export type ZavorthHubSkillFileLock = {
  path: string;
  sha256: string;
};

export type ZavorthHubSkillVerificationLock = {
  schema: ZavorthHubSkillVerificationResponse["schema"];
  ok: boolean;
  decision: ZavorthHubSkillVerificationResponse["decision"];
  reasons: string[];
  card?: unknown;
  artifact?: unknown;
  provenance?: unknown;
  security?: unknown;
  signature?: unknown;
};

export type ZavorthHubSkillLockEntry = Omit<
  ZavorthHubSkillOrigin,
  "version" | "slug" | "installedVersion" | "registry"
> & {
  version: string;
  registry?: string;
  verification?: ZavorthHubSkillVerificationLock;
};

export type ZavorthHubSkillOrigin = ZavorthHubSkillRef & {
  version: 1;
  registry: string;
  installedVersion: string;
  installedAt: number;
  sourceUrl?: string;
  artifact?: ZavorthHubSkillDownloadedArtifactLock;
  skillFile?: ZavorthHubSkillFileLock;
  fileTreeSha256?: string;
};

export type ZavorthHubSkillsLockfile = {
  version: 1;
  skills: Record<string, ZavorthHubSkillLockEntry>;
};

export type ZavorthHubSkillRef = {
  slug: string;
  ownerHandle?: string;
  requestedReference?: string;
  trustState?: ZavorthHubSkillsShTrustState;
};

export type ZavorthHubSkillVerificationSelector = "installed-version" | "version" | "tag" | "latest";

export type ZavorthHubSkillVerificationTargetResult =
  | (ZavorthHubSkillRef & {
      ok: true;
      baseUrl: string;
      version: string | undefined;
      tag: string | undefined;
      resolution: {
        source: "installed" | "registry";
        selector: ZavorthHubSkillVerificationSelector;
        registry: string;
        skillDir: string | undefined;
        installedVersion: string | undefined;
      };
    })
  | { ok: false; error: string };

export type ZavorthHubSkillInstallPreflightResult =
  | { ok: true; action: "install" | "reuse"; integrity: string; warning?: string }
  | { ok: false; code: string; error: string; integrity?: string; warning?: string };

export type TrackedUpdateTarget =
  | (ZavorthHubSkillRef & {
      ok: true;
      baseUrl?: string;
      previousVersion: string | null;
    })
  | { ok: false; slug: string; error: string };

export type ZavorthHubSkillUninstallPlan = ZavorthHubSkillFileState & {
  workspaceDir: string;
  // Replan from the registry identity so publisher/source changes cannot retarget deletion.
  requestedRef: string;
  version: string;
  installedAt: number;
  targetDir: string;
};

export type ZavorthHubSkillUninstallPlanResult =
  | { ok: true; plan: ZavorthHubSkillUninstallPlan }
  | {
      ok: false;
      code: "missing" | "ambiguous" | "modified";
      error: string;
    };

export type SkillSourceOrigin = {
  version: 1;
  source: "path" | "git";
  spec: string;
  slug: string;
  installedAt: number;
  git?: {
    url: string;
    ref?: string;
    commit?: string;
    resolvedAt: string;
  };
};

export type CommittedSkillChange = {
  action: PluginHookSkillChangedEvent["action"];
  source: PluginHookSkillChangedEvent["source"];
  pluginId?: string;
  workspaceDir: string;
  before?: PluginHookSkillArtifact;
  after?: PluginHookSkillArtifact;
  logger?: { warn?: (message: string) => void };
};

export type WorkspaceSkillLifecycle = {
  installSkillDependencies: (params: {
    skillKey: string;
    spec: SkillInstallSpec;
    preferences: SkillsInstallPreferences;
    timeoutMs: number;
  }) => Promise<SkillInstallResult>;
  applyExtractedSkillRoot: (
    params: SkillRootInstallFiles & {
      changes?: {
        source: PluginHookSkillChangedEvent["source"];
        sourceVersion?: string;
      };
      beforeInstall?: (
        mode: "install" | "update",
      ) => Promise<{ error: string; failureKind: SkillArchiveInstallFailureKind } | undefined>;
    },
  ) => Promise<SkillRootApplyResult>;
  recordSkillSourceInstall: (params: {
    workspaceDir: string;
    targetDir: string;
    origin: SkillSourceOrigin;
  }) => Promise<void>;
  resolveZavorthHubSkillVerificationTarget: (params: {
    workspaceDir: string;
    slug: string;
    version?: string;
    tag?: string;
    baseUrl?: string;
  }) => Promise<ZavorthHubSkillVerificationTargetResult>;
  preflightSkillOwnerState: (params: {
    workspaceDir: string;
    requested: ZavorthHubSkillRef;
    requestedLabel: string;
    version: string;
    integrity: string;
  }) => Promise<ZavorthHubSkillInstallPreflightResult>;
  resolveRequestedUpdateSlug: (params: {
    workspaceDir: string;
    requestedSlug: string;
    lock: ZavorthHubSkillsLockfile;
  }) => Promise<string>;
  resolveTrackedUpdateTarget: (params: {
    workspaceDir: string;
    slug: string;
    lock: ZavorthHubSkillsLockfile;
    baseUrl?: string;
  }) => Promise<TrackedUpdateTarget>;
  readZavorthHubSkillsLockfile: (workspaceDir: string) => Promise<ZavorthHubSkillsLockfile>;
  recordZavorthHubSkillInstall: (params: {
    workspaceDir: string;
    skillDir: string;
    origin: ZavorthHubSkillOrigin;
    verification?: ZavorthHubSkillVerificationLock;
    beforePersistentApply?: () => void;
  }) => Promise<void>;
  assertZavorthHubSkillInstallState: (params: {
    workspaceDir: string;
    slug: string;
    force?: boolean;
  }) => Promise<void>;
  readInstalledZavorthHubSkillFiles: (params: {
    skillDir: string;
  }) => Promise<{ fileTreeSha256: string; skillFile?: ZavorthHubSkillFileLock }>;
  planZavorthHubSkillUninstall: (params: {
    workspaceDir: string;
    slug: string;
    expectedVersion: string;
  }) => Promise<ZavorthHubSkillUninstallPlanResult>;
  guardTrackedSkillLocalState: (params: {
    workspaceDir: string;
    slug: string;
    previousVersion: string | null;
  }) => Promise<
    { ok: true; plan: ZavorthHubSkillUninstallPlan | undefined } | { ok: false; error: string }
  >;
  applyZavorthHubSkillUninstall: (
    plan: ZavorthHubSkillUninstallPlan,
    options: {
      beforePersistentApply?: () => void;
      beforeRollback?: () => void;
      onCommittedChange?: (params: CommittedSkillChange) => Promise<void>;
    },
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
};

export type ZavorthHubSkillStatusLink =
  | (Omit<ZavorthHubSkillOrigin, "version"> & {
      status: "linked";
      valid: true;
      originPath: string;
      lockPath: string;
    })
  | {
      status: "invalid";
      valid: false;
      reason: string;
      registry?: string;
      slug?: string;
      installedVersion?: string;
      installedAt?: number;
      originPath?: string;
      lockPath?: string;
    };

export type LocalSkillCardStatus = {
  present: true;
  path: string;
  sizeBytes: number;
};
