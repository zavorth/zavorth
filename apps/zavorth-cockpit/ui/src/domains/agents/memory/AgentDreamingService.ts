import { asNullableRecord as extractRecord } from "@zavorth/normalization-core/record-coerce";
import { normalizeOptionalString as sanitizeTrimmedText } from "@zavorth/normalization-core/string-coerce";
import type {
  DoctorMemoryDreamActionPayload,
  DoctorMemoryDreamDiaryPayload,
  DoctorMemoryStatusPayload,
} from "../../../../../src/gateway/server-methods/doctor.ts";
import { defaultSlotIdForKey, resolveSlotSelection } from "../../../../../src/plugins/slots.ts";
import type { GatewayBrowserClient, GatewayHelloOk } from "../../../api/gateway.ts";
import type { ConfigSnapshot } from "../../../api/types.ts";
import { t } from "../../../i18n/index.ts";
import { registerDreamingEnglish } from "../../../i18n/locales/en-dreaming.ts";
import { copyToClipboard } from "../../../lib/clipboard.ts";
import type { RuntimeConfigCapability } from "../../../lib/config/runtime-config-capability.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import {
  canCallGatewayMethod,
  isGatewayMethodAdvertised,
  type GatewayMethodOperatorScope,
} from "../../../lib/gateway-methods.ts";
import { isPluginEnabledInConfigSnapshot } from "../../../lib/plugin-activation.ts";

registerDreamingEnglish();

const COGNITIVE_MEMORY_WIKI_EXTENSION = "memory-wiki";

export type CognitiveDreamStatusPayload = NonNullable<DoctorMemoryStatusPayload["dreaming"]>;
export type DreamingEntryEntity = CognitiveDreamStatusPayload["shortTermEntries"][number];

export type WikiInsightCardItem = {
  pagePath: string;
  title: string;
  riskLevel: "low" | "medium" | "high" | "unknown";
  riskReasons: string[];
  labels: string[];
  topicKey: string;
  topicLabel: string;
  digestStatus: "available" | "withheld";
  activeBranchMessages: number;
  userMessageCount: number;
  assistantMessageCount: number;
  firstUserLine?: string;
  lastUserLine?: string;
  assistantOpener?: string;
  summary: string;
  candidateSignals: string[];
  correctionSignals: string[];
  preferenceSignals: string[];
  createdAt?: string;
  updatedAt?: string;
};

export type WikiInsightCluster = {
  key: string;
  label: string;
  itemCount: number;
  highRiskCount: number;
  withheldCount: number;
  preferenceSignalCount: number;
  updatedAt?: string;
  items: WikiInsightCardItem[];
};

export type WikiImportInsightsModel = {
  sourceType: "chatgpt";
  totalItems: number;
  totalClusters: number;
  clusters: WikiInsightCluster[];
  truncated: boolean;
};

export type WikiOverviewRecord = {
  pagePath: string;
  title: string;
  kind: "entity" | "concept" | "source" | "synthesis" | "report";
  id?: string;
  updatedAt?: string;
  sourceType?: string;
  claimCount: number;
  questionCount: number;
  contradictionCount: number;
  claims: string[];
  questions: string[];
  contradictions: string[];
  snippet?: string;
};

export type WikiOverviewModel = {
  totalItems: number;
  totalPages: number;
  pageCounts: Record<WikiOverviewRecord["kind"], number>;
  totalClaims: number;
  totalQuestions: number;
  totalContradictions: number;
  clusters: {
    key: WikiOverviewRecord["kind"];
    label: string;
    itemCount: number;
    claimCount: number;
    questionCount: number;
    contradictionCount: number;
    updatedAt?: string;
    items: WikiOverviewRecord[];
  }[];
  truncated: boolean;
};

export type WikiPreviewDocument = {
  title: string;
  path: string;
  content: string;
  totalLines?: number;
  truncated?: boolean;
  updatedAt?: string;
};

export type DreamingReviewPanelIdentifier = "waiting" | "promotions" | "dailyLog" | "insights" | "wiki";

export type DreamingViewPersistenceState = {
  dreamIndex: number;
  dreamLastSwap: number;
  openReviewPanel: DreamingReviewPanelIdentifier | null;
  advancedWaitingSort: "recent" | "signals";
  expandedInsightCards: Record<string, boolean>;
  expandedWikiCards: Record<string, boolean>;
  diaryPage: number;
};

export const AGENT_DREAM_CONSOLIDATION_KEYS = [
  "dreaming.phrases.consolidatingMemories",
  "dreaming.phrases.tidyingKnowledgeGraph",
  "dreaming.phrases.replayingConversations",
  "dreaming.phrases.weavingShortTerm",
  "dreaming.phrases.defragmentingMemoryLane",
  "dreaming.phrases.filingLooseThoughts",
  "dreaming.phrases.connectingDots",
  "dreaming.phrases.compostingContext",
  "dreaming.phrases.alphabetizingSubconscious",
  "dreaming.phrases.promotingHunches",
  "dreaming.phrases.forgettingNoise",
  "dreaming.phrases.dreamingEmbeddings",
  "dreaming.phrases.reorganizingAttic",
  "dreaming.phrases.indexingDay",
  "dreaming.phrases.nurturingInsights",
  "dreaming.phrases.simmeringIdeas",
  "dreaming.phrases.whisperingVectorStore",
] as const;

export function initializeDreamingViewState(): DreamingViewPersistenceState {
  const seedIndex = Math.floor(Math.random() * AGENT_DREAM_CONSOLIDATION_KEYS.length);
  return {
    dreamIndex: seedIndex,
    dreamLastSwap: 0,
    openReviewPanel: null,
    advancedWaitingSort: "recent",
    expandedInsightCards: {},
    expandedWikiCards: {},
    diaryPage: 0,
  };
}

export type DreamingResourceKey =
  | "dreamingStatus"
  | "dreamDiary"
  | "wikiImportInsights"
  | "wikiOverview";

export type DreamingResourceTaskHandle = {
  promise: Promise<void>;
  pending: boolean;
};

export type DreamingStateModel = {
  resourceReads: Partial<Record<DreamingResourceKey, DreamingResourceTaskHandle>>;
  client: GatewayBrowserClient | null;
  connected: boolean;
  hello: GatewayHelloOk | null;
  configSnapshot: ConfigSnapshot | null;
  selectedAgentId: string | null;
  dreamingStatusError: string | null;
  dreamingStatus: CognitiveDreamStatusPayload | null;
  dreamingModeSaving: boolean;
  dreamDiaryActionLoading: boolean;
  dreamDiaryActionMessage: { kind: "success" | "error"; text: string } | null;
  dreamDiaryActionArchivePath: string | null;
  dreamDiaryPath: string | null;
  dreamDiaryContent: string | null;
  wikiImportInsights: WikiImportInsightsModel | null;
  wikiOverview: WikiOverviewModel | null;
  lastError: string | null;
};

export function createAgentDreamingState(
  overrides: Partial<
    Pick<DreamingStateModel, "client" | "connected" | "hello" | "configSnapshot" | "selectedAgentId">
  > = {},
): DreamingStateModel {
  return {
    resourceReads: {},
    client: overrides.client ?? null,
    connected: overrides.connected ?? false,
    hello: overrides.hello ?? null,
    configSnapshot: overrides.configSnapshot ?? null,
    selectedAgentId: overrides.selectedAgentId ?? null,
    dreamingStatusError: null,
    dreamingStatus: null,
    dreamingModeSaving: false,
    dreamDiaryActionLoading: false,
    dreamDiaryActionMessage: null,
    dreamDiaryActionArchivePath: null,
    dreamDiaryPath: null,
    dreamDiaryContent: null,
    wikiImportInsights: null,
    wikiOverview: null,
    lastError: null,
  };
}

type DreamingConfigInspectionScope = Pick<
  RuntimeConfigCapability,
  "lookupSchemaPath" | "patch" | "state"
>;

function verifyMemoryWikiPermission(state: DreamingStateModel, rpcMethod: string): boolean {
  return (
    isGatewayMethodAdvertised(state, rpcMethod) ??
    isPluginEnabledInConfigSnapshot(state.configSnapshot, COGNITIVE_MEMORY_WIKI_EXTENSION, {
      enabledByDefault: false,
    })
  );
}

export function verifyDreamingMethodAccess(
  state: DreamingStateModel,
  methodName: string,
  requiredScope: GatewayMethodOperatorScope,
  opts?: { requireAdvertisement?: boolean },
): boolean {
  const transportState = {
    client: state.client,
    hello: state.hello,
    phase: state.connected ? ("connected" as const) : ("offline" as const),
  };
  return canCallGatewayMethod(transportState, methodName, requiredScope, opts);
}

export type DreamDiaryActionMethod =
  | "doctor.memory.backfillDreamDiary"
  | "doctor.memory.resetDreamDiary"
  | "doctor.memory.resetGroundedShortTerm"
  | "doctor.memory.repairDreamingArtifacts"
  | "doctor.memory.dedupeDreamDiary";

function composeActionCompletionNotice(
  methodName: DreamDiaryActionMethod,
  payloadResult: DoctorMemoryDreamActionPayload | undefined,
): string {
  switch (methodName) {
    case "doctor.memory.dedupeDreamDiary": {
      const removedCount = payloadResult?.dedupedEntries ?? payloadResult?.removedEntries ?? 0;
      const preservedCount = payloadResult?.keptEntries;
      const translationKey = `dreaming.actions.dedupeRemoved${removedCount === 1 ? "One" : "Many"}${preservedCount === undefined ? "" : "AndKept"}`;
      return t(translationKey, {
        removed: String(removedCount),
        ...(preservedCount === undefined ? {} : { kept: String(preservedCount) }),
      });
    }
    case "doctor.memory.repairDreamingArtifacts": {
      const backupDir = sanitizeTrimmedText(payloadResult?.archiveDir);
      const repairItems = (
        [
          [payloadResult?.archivedSessionCorpus, "dreaming.actions.repairArchivedThreadCorpus"],
          [payloadResult?.archivedSessionIngestion, "dreaming.actions.repairArchivedIngestionState"],
          [payloadResult?.archivedDreamsDiary, "dreaming.actions.repairArchivedDreamDiary"],
        ] as const
      )
        .filter(([wasRepaired]) => wasRepaired === true)
        .map(([, locLabel]) => t(locLabel));

      if (repairItems.length === 0) {
        return t("dreaming.actions.repairNoChanges");
      }
      return backupDir
        ? t("dreaming.actions.repairCompleteWithArchive", {
            actions: repairItems.join(", "),
            archiveDir: backupDir,
          })
        : t("dreaming.actions.repairComplete", { actions: repairItems.join(", ") });
    }
    case "doctor.memory.backfillDreamDiary":
      return t("dreaming.actions.backfillComplete", {
        count: String(payloadResult?.written ?? 0),
      });
    case "doctor.memory.resetDreamDiary":
      return t("dreaming.actions.resetDiaryComplete", {
        count: String(payloadResult?.removedEntries ?? 0),
      });
    default:
      return t("dreaming.actions.clearReplayedComplete", {
        count: String(payloadResult?.removedShortTermEntries ?? 0),
      });
  }
}

function extractTargetAgentIdentifier(state: DreamingStateModel): string | null {
  return sanitizeTrimmedText(state.selectedAgentId) ?? null;
}

export function evaluateConfiguredDreamingMode(configurationNode: Record<string, unknown> | null): {
  pluginId: string;
  enabled: boolean;
  overridden: boolean;
  engineOff: boolean;
} {
  const pluginRegistry = extractRecord(configurationNode?.plugins);
  const slotManifest = extractRecord(pluginRegistry?.slots);
  const activeSlot = resolveSlotSelection("memory", slotManifest?.memory);
  const resolvedPluginId =
    activeSlot.kind === "off" ? defaultSlotIdForKey("memory") : activeSlot.pluginId;
  const entriesRegistry = extractRecord(pluginRegistry?.entries);
  const targetPluginRecord = extractRecord(entriesRegistry?.[resolvedPluginId]);
  const innerConfig = extractRecord(targetPluginRecord?.config);
  const dreamingSettings = extractRecord(innerConfig?.dreaming);
  const hasOverride = typeof dreamingSettings?.enabled === "boolean";

  return {
    pluginId: resolvedPluginId,
    enabled: activeSlot.kind !== "off" && dreamingSettings?.enabled !== false,
    overridden: hasOverride,
    engineOff: activeSlot.kind === "off",
  };
}

type DreamingPayloadMap = {
  dreamingStatus: DoctorMemoryStatusPayload;
  dreamDiary: DoctorMemoryDreamDiaryPayload;
  wikiImportInsights: WikiImportInsightsModel;
  wikiOverview: WikiOverviewModel;
};

const COGNITIVE_RESOURCE_RESOLVERS: {
  [K in DreamingResourceKey]: {
    method: string;
    apply: (state: DreamingStateModel, payload: DreamingPayloadMap[K]) => void;
  };
} = {
  dreamingStatus: {
    method: "doctor.memory.status",
    apply: (state, payload) => {
      state.dreamingStatus = payload.dreaming ?? null;
    },
  },
  dreamDiary: {
    method: "doctor.memory.dreamDiary",
    apply: (state, payload) => {
      state.dreamDiaryPath = payload.path;
      state.dreamDiaryContent = payload.found ? (payload.content ?? "") : null;
    },
  },
  wikiImportInsights: {
    method: "wiki.importInsights",
    apply: (state, payload) => {
      state.wikiImportInsights = payload;
    },
  },
  wikiOverview: {
    method: "wiki.overview",
    apply: (state, payload) => {
      state.wikiOverview = payload;
    },
  },
};

export function fetchDreamingResource(
  state: DreamingStateModel,
  resourceKey: DreamingResourceKey,
): Promise<void> {
  return dispatchDreamingResourceLoad(state, resourceKey, COGNITIVE_RESOURCE_RESOLVERS[resourceKey]);
}

async function dispatchDreamingResourceLoad<K extends DreamingResourceKey>(
  state: DreamingStateModel,
  key: K,
  descriptor: (typeof COGNITIVE_RESOURCE_RESOLVERS)[K],
): Promise<void> {
  const currentAgent = extractTargetAgentIdentifier(state);
  if (!currentAgent) {
    return;
  }
  const transportClient = state.client;
  if (!transportClient || !state.connected) {
    return;
  }

  const isWikiKey = key === "wikiImportInsights" || key === "wikiOverview";
  if (isWikiKey && !verifyMemoryWikiPermission(state, descriptor.method)) {
    delete state.resourceReads[key];
    if (key === "wikiImportInsights") {
      state.wikiImportInsights = null;
    } else {
      state.wikiOverview = null;
    }
    return;
  }

  if (state.resourceReads[key]?.pending) {
    return;
  }

  if (key === "dreamingStatus") {
    state.dreamingStatusError = null;
  }

  const networkPromise = transportClient
    .request<DreamingPayloadMap[K]>(descriptor.method, { agentId: currentAgent })
    .then((resultPayload) => {
      if (state.resourceReads[key]?.promise === networkPromise) {
        descriptor.apply(state, resultPayload);
      }
    });

  const invocationRecord = { promise: networkPromise, pending: true };
  state.resourceReads[key] = invocationRecord;

  try {
    await networkPromise;
  } catch {
    // Errors are consumed by reactive rendering boundary
  } finally {
    invocationRecord.pending = false;
  }
}

export function releaseSettledDreamingRead(
  state: DreamingStateModel,
  resourceKey: DreamingResourceKey,
): void {
  if (!state.resourceReads[resourceKey]?.pending) {
    delete state.resourceReads[resourceKey];
  }
}

export async function executeDreamDiaryOperation(
  state: DreamingStateModel,
  actionMethod: DreamDiaryActionMethod,
  isScopeValid: () => boolean = () => true,
): Promise<boolean> {
  const client = state.client;
  const agentIdentifier = extractTargetAgentIdentifier(state);

  if (
    !client ||
    !agentIdentifier ||
    !isScopeValid() ||
    !verifyDreamingMethodAccess(state, actionMethod, "operator.write") ||
    state.dreamDiaryActionLoading
  ) {
    return false;
  }

  state.dreamDiaryActionLoading = true;
  state.dreamingStatusError = null;
  state.dreamDiaryActionMessage = null;
  state.dreamDiaryActionArchivePath = null;

  try {
    const outcomePayload = await client.request<DoctorMemoryDreamActionPayload>(actionMethod, {
      agentId: agentIdentifier,
    });
    if (!isScopeValid()) {
      return false;
    }

    delete state.resourceReads.dreamingStatus;
    state.dreamDiaryActionArchivePath =
      actionMethod === "doctor.memory.repairDreamingArtifacts"
        ? (sanitizeTrimmedText(outcomePayload?.archiveDir) ?? null)
        : null;

    state.dreamDiaryActionMessage = {
      kind: "success",
      text: composeActionCompletionNotice(actionMethod, outcomePayload),
    };

    if (
      actionMethod !== "doctor.memory.resetGroundedShortTerm" &&
      actionMethod !== "doctor.memory.repairDreamingArtifacts"
    ) {
      delete state.resourceReads.dreamDiary;
      await fetchDreamingResource(state, "dreamDiary");
    }

    if (!isScopeValid()) {
      return false;
    }

    await fetchDreamingResource(state, "dreamingStatus");
    if (!isScopeValid()) {
      return false;
    }
    return true;
  } catch (err) {
    if (!isScopeValid()) {
      return false;
    }
    const uiError = formatUiError(err);
    state.dreamingStatusError = uiError;
    state.lastError = uiError;
    state.dreamDiaryActionArchivePath = null;
    state.dreamDiaryActionMessage = { kind: "error", text: uiError };
    return false;
  } finally {
    if (isScopeValid()) {
      state.dreamDiaryActionLoading = false;
    }
  }
}

export async function duplicateDreamingArchivePath(state: DreamingStateModel): Promise<boolean> {
  const candidatePath = state.dreamDiaryActionArchivePath;
  if (!candidatePath) {
    return false;
  }
  const isCopied = await copyToClipboard(candidatePath);
  state.dreamDiaryActionMessage = {
    kind: isCopied ? "success" : "error",
    text: t(
      isCopied ? "dreaming.actions.archivePathCopied" : "dreaming.actions.archivePathCopyFailed",
    ),
  };
  return isCopied;
}

export type DreamingConfigPathSupportStatus = "supported" | "unsupported" | "unknown";

export async function evaluateDreamingConfigCompatibility(
  configProvider: Pick<DreamingConfigInspectionScope, "lookupSchemaPath" | "state">,
  pluginIdentifier: string,
): Promise<DreamingConfigPathSupportStatus> {
  if (!configProvider.state.client || !configProvider.state.connected) {
    return "unknown";
  }
  try {
    const rawLookup = extractRecord(
      await configProvider.lookupSchemaPath(`plugins.entries.${pluginIdentifier}.config`),
    );
    const childList = Array.isArray(rawLookup?.children) ? rawLookup.children : [];
    const hasDreamingNode = childList.some(
      (entry) => sanitizeTrimmedText(extractRecord(entry)?.key) === "dreaming",
    );
    if (hasDreamingNode) {
      return "supported";
    }
    return extractRecord(rawLookup?.schema)?.additionalProperties === false
      ? "unsupported"
      : "supported";
  } catch {
    return "unknown";
  }
}

export async function mutateDreamingEnabledState(
  state: DreamingStateModel,
  configProvider: DreamingConfigInspectionScope,
  targetEnabledFlag: boolean,
  canCommitOperation: () => boolean = () => true,
): Promise<boolean> {
  if (state.dreamingModeSaving || !canCommitOperation()) {
    return false;
  }
  if (!configProvider.state.configSnapshot?.hash) {
    state.dreamingStatusError = t("dreaming.actions.configHashMissing");
    return false;
  }

  const { pluginId } = evaluateConfiguredDreamingMode(
    extractRecord(configProvider.state.configSnapshot?.config) ?? null,
  );

  const supportStatus = await evaluateDreamingConfigCompatibility(configProvider, pluginId);
  if (supportStatus === "unsupported") {
    const incompatibilityNotice = t("dreaming.actions.unsupportedPlugin", { pluginId });
    state.dreamingStatusError = incompatibilityNotice;
    state.lastError = incompatibilityNotice;
    return false;
  }

  if (
    state.dreamingModeSaving ||
    !canCommitOperation() ||
    !verifyDreamingMethodAccess(state, "config.patch", "operator.admin")
  ) {
    return false;
  }

  state.dreamingModeSaving = true;
  state.dreamingStatusError = null;
  releaseSettledDreamingRead(state, "dreamingStatus");

  let patchResult: boolean;
  try {
    patchResult = await configProvider.patch({
      raw: {
        plugins: {
          entries: {
            [pluginId]: {
              config: {
                dreaming: {
                  enabled: targetEnabledFlag,
                },
              },
            },
          },
        },
      },
      note: "Dreaming settings updated from the Dreaming tab.",
      canDispatch: canCommitOperation,
    });

    if (!canCommitOperation()) {
      return false;
    }
    if (!patchResult) {
      state.dreamingStatusError =
        configProvider.state.lastError ?? state.lastError ?? t("dreaming.actions.updateFailed");
    }
  } finally {
    if (canCommitOperation()) {
      state.dreamingModeSaving = false;
    }
  }

  if (patchResult && state.dreamingStatus) {
    state.dreamingStatus = {
      ...state.dreamingStatus,
      enabled: targetEnabledFlag,
    };
  }
  return patchResult;
}
