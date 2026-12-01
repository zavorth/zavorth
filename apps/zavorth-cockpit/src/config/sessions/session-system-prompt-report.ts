/** Persisted size and provenance summary for one assembled system prompt. */

export type SessionSystemPromptLayer =
  | "core"
  | "workspace"
  | "personal"
  | "provider"
  | "hook"
  | "runtime"
  | "transport"
  | "other";

export type SessionSystemPromptStage =
  | "source"
  | "bootstrap-budget"
  | "render"
  | "provider-transform"
  | "tool-refresh"
  | "prompt-build"
  | "model-identity"
  | "dispatch"
  | "provider-payload"
  | "provider-wire"
  | "cli-finalize"
  | "cli-dispatch"
  | "other";

export type SessionSystemPromptCacheRegion =
  | "stable"
  | "dynamic"
  | "mixed"
  | "model-only"
  | "outside-cache"
  | "unknown";

export type SessionSystemPromptDisposition =
  | "injected"
  | "missing"
  | "truncated"
  | "dropped"
  | "excluded"
  | "unknown";

export type SessionSystemPromptConflict = {
  /** Stable policy key; never prompt text. */
  key: string;
  outcome: "winner" | "overridden" | "merged" | "unknown";
  winnerSourceId?: string;
};

export type SessionSystemPromptCompositionEntry = {
  /** Shared by entries and stages within one run-scoped composition. */
  sequence: number;
  /** Opaque, stable source identity; never an absolute path or prompt fragment. */
  sourceId: string;
  layer: SessionSystemPromptLayer;
  stage: SessionSystemPromptStage;
  cacheRegion: SessionSystemPromptCacheRegion;
  disposition: SessionSystemPromptDisposition;
  /** Finite observation timestamp. */
  generatedAt: number;
  /** Producer-observed size when known. */
  chars?: number;
  conflict?: SessionSystemPromptConflict;
};

export type SessionSystemPromptSubmission =
  | "provider-api"
  | "google-cached-contents"
  | "cli-argv"
  | "cli-file"
  | "cli-plugin"
  | "cli-node"
  | "none"
  | "unknown";

export type SessionSystemPromptScope =
  | "system-prompt"
  | "provider-request-payload"
  | "provider-wire-body"
  | "cli-system-prompt";

export type SessionSystemPromptCompositionStage = {
  /** Shared by entries and stages within one run-scoped composition. */
  sequence: number;
  stage: SessionSystemPromptStage;
  cacheRegion: SessionSystemPromptCacheRegion;
  /**
   * Producer-observed size without renaming the field: UTF-16 code units for a
   * logical prompt, and the producer's byteWeight/byteLength for a provider
   * request payload or wire body.
   */
  chars: number;
  /** Lowercase SHA-256 digest of the exact scoped observation. */
  hash: string;
  scope: SessionSystemPromptScope;
  /** Finite observation timestamp. */
  generatedAt: number;
  submission?: SessionSystemPromptSubmission;
};

export type SessionSystemPromptComposition = {
  version: 1;
  /** Next shared sequence to assign; persisted with the run-scoped report. */
  nextSequence: number;
  entries: SessionSystemPromptCompositionEntry[];
  stages: SessionSystemPromptCompositionStage[];
  omittedEntries: number;
  omittedStages: number;
};

export type SessionSystemPromptReport = {
  source: "run" | "estimate";
  generatedAt: number;
  sessionId?: string;
  sessionKey?: string;
  provider?: string;
  model?: string;
  workspaceDir?: string;
  bootstrapMaxChars?: number;
  bootstrapTotalMaxChars?: number;
  bootstrapTruncation?: {
    warningMode?: "off" | "once" | "always";
    warningShown?: boolean;
    promptWarningSignature?: string;
    warningSignaturesSeen?: string[];
    truncatedFiles?: number;
    nearLimitFiles?: number;
    totalNearLimit?: boolean;
  };
  sandbox?: {
    mode?: string;
    sandboxed?: boolean;
  };
  systemPrompt: {
    chars: number;
    projectContextChars: number;
    nonProjectContextChars: number;
    hash?: string;
  };
  /** Optional run-scoped lineage; absent means lineage is unknown. */
  composition?: SessionSystemPromptComposition;
  currentTurn?: {
    kind?: "user_request" | "room_event";
    promptChars: number;
    runtimeContextChars: number;
    // Hook prepend/append context sent to the model but absent from the
    // persisted transcript prompt; consumers add it on top of transcript sums.
    modelOnlyPromptChars?: number;
  };
  injectedWorkspaceFiles: Array<
    {
      name: string;
      path: string;
      origin?: {
        kind: "agent-workspace" | "execution-project" | "personal" | "other";
        rootPath?: string;
      };
      missing: boolean;
      rawChars: number;
    } & (
      | {
          injectionStatus?: "verified";
          injectedChars: number;
          truncated: boolean;
        }
      | {
          injectionStatus: "native_unverified";
          injectedChars: null;
          truncated: null;
        }
    )
  >;
  skills: {
    promptChars: number;
    hash?: string;
    entries: Array<{ name: string; blockChars: number }>;
  };
  tools: {
    listChars: number;
    schemaChars: number;
    entries: Array<{
      name: string;
      source?: "zavorth" | "mcp" | "client";
      sourceName?: string;
      serverName?: string;
      summaryChars: number;
      summaryHash?: string;
      schemaChars: number;
      schemaHash?: string;
      propertiesCount?: number | null;
    }>;
    /** Available schemas, not part of the consumed schemaChars total. */
    deferred?: {
      /** Sum of known sizes; entries with null sizes remain unmeasured. */
      schemaChars: number;
      entries: Array<{
        name: string;
        source: "zavorth" | "mcp" | "client";
        sourceName?: string;
        serverName?: string;
        schemaChars: number | null;
      }>;
    };
  };
};

const pathTail = (filePath: string, segments: number) =>
  filePath
    .split(/[\\/]+/u)
    .slice(-segments)
    .join("/");

/**
 * Layered workspaces can inject one basename from two directories; label those by source path.
 * `compact` keeps only the trailing segments that tell them apart, for labels that get clipped.
 */
export function formatInjectedWorkspaceFileLabel(
  file: { name: string; path: string },
  shownFiles: ReadonlyArray<{ name: string; path: string }>,
  options: { compact?: boolean } = {},
): string {
  const others = shownFiles.filter((other) => other.name === file.name && other.path !== file.path);
  if (others.length === 0) {
    return file.name;
  }
  if (!options.compact) {
    return `${file.name} (${file.path})`;
  }
  for (let segments = 2; ; segments += 1) {
    const label = pathTail(file.path, segments);
    if (
      label === pathTail(file.path, segments + 1) ||
      others.every((other) => pathTail(other.path, segments) !== label)
    ) {
      return label;
    }
  }
}
