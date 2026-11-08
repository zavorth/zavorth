import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { isIncognitoSessionKey } from "../../../../src/shared/incognito-session-key.js";
import { notifyListeners } from "../../../../src/shared/listeners.js";
import type { GatewayHelloOk } from "../../api/gateway.ts";
import { readOfflineStorageScope, type OfflineStorageClient } from "../../app/boot-record.ts";
import { listen } from "../reactive/listener.ts";
import {
  normalizeAgentId,
  parseAgentSessionKey,
  hasUiSessionDefaults,
  resolveUiConversationIdentity,
} from "../sessions/session-key.ts";
import type { ChatQueueItem } from "./chat-types.ts";
import {
  MAX_STORED_SESSIONS,
  normalizeStoredSession,
  type StoredComposerRecovery,
  type StoredComposerSession,
  type StoredComposerState,
} from "./outbox-store-codec.ts";
import { observeDraftRevision, rememberDraftRevision } from "./outbox-store-draft-state.ts";
import { retireRemovedOutboxPayloads } from "./outbox-store-payload-retirement.ts";
import {
  storedChatOutboxScopeKey,
  UNRESOLVED_GLOBAL_AGENT_SCOPE,
  type ComposerStorageTarget,
  type StoredChatOutboxScope,
} from "./outbox-store-scope.ts";

export type { StoredComposerRecovery, StoredComposerState } from "./outbox-store-codec.ts";
export { storedChatOutboxScopeKey } from "./outbox-store-scope.ts";

const LEGACY_STORAGE_V1_PREFIX = "zavorth.control.chatComposer.v1:";
const LEGACY_STORAGE_V2_PREFIX = "zavorth.control.chatComposer.v2:";
const LEGACY_STORAGE_V3_PREFIX = "zavorth.control.chatComposer.v3:";
const CANONICAL_STORAGE_V4_PREFIX = "zavorth.control.chatComposer.v4:";

const MAX_RECOVERY_CACHE_ENTRIES = 80;

function isObjectDictionary(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
}

export interface ChatComposerScope {
  client?: OfflineStorageClient | null;
  connected?: boolean;
  selectedChatSessionIncognito?: boolean;
  settings?: { gatewayUrl?: string | null };
  assistantAgentId?: string | null;
  agentsList?: { defaultId?: string | null; mainKey?: string | null; scope?: string | null } | null;
  hello?: Pick<GatewayHelloOk, "snapshot"> | null;
}

const outboxSubscribers = new Set<() => void>();
let unlistenStorageEvents: (() => void) | undefined;
const pendingLegacyTransfers = new WeakMap<StoredComposerState, Array<{ key: string; raw: string }>>();
const projectedStoreCache = new WeakMap<Storage, Map<string, StoredComposerState>>();

/**
 * SovereignChatOutboxStorageEngine coordinates durable browser storage for outbound message queues,
 * composer drafts, legacy revision upgrades, and atomic commit semantics.
 */
export class SovereignChatOutboxStorageEngine {
  static hasActiveDraftInput(sessionData: {
    draft?: string;
    goalMode?: unknown;
    replyTarget?: unknown;
  }): boolean {
    return Boolean(sessionData.draft || sessionData.goalMode || sessionData.replyTarget);
  }

  static signalDraftPresenceDifference(
    previousState: Parameters<typeof SovereignChatOutboxStorageEngine.hasActiveDraftInput>[0],
    updatedState: Parameters<typeof SovereignChatOutboxStorageEngine.hasActiveDraftInput>[0],
  ): void {
    if (this.hasActiveDraftInput(previousState) !== this.hasActiveDraftInput(updatedState)) {
      this.broadcastOutboxStateMutation();
    }
  }

  static eraseDraftFields(sessionData: {
    draft?: unknown;
    draftMentions?: unknown;
    goalMode?: unknown;
    replyTarget?: unknown;
  }): boolean {
    if (!sessionData.draft && !sessionData.draftMentions && !sessionData.goalMode && !sessionData.replyTarget) {
      return false;
    }
    delete sessionData.draft;
    delete sessionData.draftMentions;
    delete sessionData.goalMode;
    delete sessionData.replyTarget;
    return true;
  }

  static purgeIncognitoDrafts(stateStore: StoredComposerState): boolean {
    let hasPurged = false;
    const sessionRecords = [
      ...Object.entries(stateStore.sessions),
      ...Object.values(stateStore.recovery).map((r) => [r.sourceScopeKey, r.session] as const),
    ];

    for (const [key, session] of sessionRecords) {
      if (isIncognitoSessionKey(this.extractScopeFromKey(key)?.sessionKey)) {
        hasPurged = this.eraseDraftFields(session) || hasPurged;
      }
    }
    return hasPurged;
  }

  static purgeVacuousRecoveryRows(stateStore: StoredComposerState): void {
    for (const [key, entry] of Object.entries(stateStore.recovery)) {
      const { session } = entry;
      const isEmpty =
        !this.hasActiveDraftInput(session) &&
        !session.queue?.length &&
        session.draftRevision !== undefined;

      if (isEmpty) {
        delete stateStore.recovery[key];
      }
    }
  }

  static registerListener(listenerFn: () => void): () => void {
    outboxSubscribers.add(listenerFn);
    if (!unlistenStorageEvents && typeof window !== "undefined") {
      unlistenStorageEvents = listen(window, "storage", (evt) => this.handleExternalStorageEvent(evt));
    }
    return () => {
      outboxSubscribers.delete(listenerFn);
      if (outboxSubscribers.size === 0) {
        unlistenStorageEvents?.();
        unlistenStorageEvents = undefined;
      }
    };
  }

  static broadcastOutboxStateMutation(): void {
    notifyListeners(outboxSubscribers, undefined, (fault) =>
      console.error("[zavorth] stored chat outbox listener encountered fault", fault),
    );
  }

  static handleExternalStorageEvent(event: StorageEvent): void {
    const isRelevantKey =
      (event.key === null && event.storageArea) ||
      event.key?.startsWith(CANONICAL_STORAGE_V4_PREFIX) ||
      event.key?.startsWith(LEGACY_STORAGE_V1_PREFIX) ||
      event.key?.startsWith(LEGACY_STORAGE_V2_PREFIX) ||
      event.key?.startsWith(LEGACY_STORAGE_V3_PREFIX);

    if (isRelevantKey) {
      if (event.storageArea) {
        projectedStoreCache.get(event.storageArea)?.clear();
      }
      this.broadcastOutboxStateMutation();
    }
  }

  static resolveGatewayStorageTarget(
    remoteGatewayUrl: string | null | undefined,
    recoveryScopeToken?: string,
  ): ComposerStorageTarget {
    const gatewayOwner = remoteGatewayUrl?.trim() || "default";
    const encodedOwnerToken = encodeURIComponent(gatewayOwner);

    return {
      key: `${CANONICAL_STORAGE_V4_PREFIX}${encodedOwnerToken}${recoveryScopeToken ? `:account:${encodeURIComponent(recoveryScopeToken)}` : ""}`,
      unscopedKey: `${CANONICAL_STORAGE_V4_PREFIX}${encodedOwnerToken}`,
      recoveryScope: recoveryScopeToken,
      legacyKey: `${LEGACY_STORAGE_V1_PREFIX}${encodedOwnerToken.slice(0, 240)}`,
      previousKey: `${LEGACY_STORAGE_V2_PREFIX}${encodedOwnerToken}`,
      blobKey: `${LEGACY_STORAGE_V3_PREFIX}${encodedOwnerToken}`,
      gatewayOwner,
      legacyOwnerIsUnambiguous: encodedOwnerToken.length < 240,
    };
  }

  static resolveComposerStorageTarget(composerScope: ChatComposerScope): ComposerStorageTarget {
    const ownerToken = readOfflineStorageScope(composerScope);
    return {
      ...this.resolveGatewayStorageTarget(composerScope.settings?.gatewayUrl, ownerToken),
      unavailable: Boolean(composerScope.client && !ownerToken),
    };
  }

  static extractScopeFromKey(scopeKeyString: string): StoredChatOutboxScope | null {
    const delimiter = "\u0000agent:";
    const splitIndex = scopeKeyString.lastIndexOf(delimiter);
    if (splitIndex < 1) {
      return null;
    }

    const sessionKey = scopeKeyString.slice(0, splitIndex);
    const agentSegment = scopeKeyString.slice(splitIndex + delimiter.length);
    const parsedFromSession = parseAgentSessionKey(sessionKey)?.agentId;

    if (parsedFromSession && normalizeAgentId(agentSegment) !== normalizeAgentId(parsedFromSession)) {
      return null;
    }

    const resolvedAgentId =
      parsedFromSession ??
      (sessionKey === "global" && agentSegment !== UNRESOLVED_GLOBAL_AGENT_SCOPE
        ? agentSegment
        : undefined);

    return { sessionKey, ...(resolvedAgentId ? { agentId: normalizeAgentId(resolvedAgentId) } : {}) };
  }

  static reconcilePendingDefaults(
    storeData: StoredComposerState,
    composerContext: ChatComposerScope,
  ): boolean {
    let hasMigratedAny = false;

    for (const [key, pendingRecord] of Object.entries(storeData.sessions)) {
      if (!pendingRecord.awaitingDefaults || !hasUiSessionDefaults(composerContext)) {
        continue;
      }

      const sourceScope = this.extractScopeFromKey(key);
      if (!sourceScope) {
        continue;
      }

      const canonicalTarget = resolveUiConversationIdentity(composerContext, sourceScope.sessionKey, sourceScope.agentId);
      const destinationKey = storedChatOutboxScopeKey(canonicalTarget);
      const { awaitingDefaults: _, ...session } = pendingRecord;
      const existingDestination = storeData.sessions[destinationKey];

      if (destinationKey !== key && existingDestination) {
        const destinationIds = new Set(existingDestination.queue?.map((item) => item.id));
        const hasIdConflict = session.queue?.some((item) => destinationIds.has(item.id));
        const isSourceNewer = (session.draftRevision ?? 0) > (existingDestination.draftRevision ?? 0);

        if (hasIdConflict || (this.hasActiveDraftInput(session) && !isSourceNewer)) {
          this.parkRecoverySegment(storeData, `pending:${key}`, 4, key, session);
        } else {
          const authoritativeSession = isSourceNewer ? session : existingDestination;
          storeData.sessions[destinationKey] = {
            ...authoritativeSession,
            queue: [
              ...(existingDestination.queue ?? []),
              ...(session.queue ?? []).map((item) => this.bindOutboxScope(item, canonicalTarget)),
            ],
            updatedAt: Math.max(session.updatedAt, existingDestination.updatedAt),
          };
        }
      } else {
        storeData.sessions[destinationKey] = {
          ...session,
          ...(session.queue
            ? { queue: session.queue.map((item) => this.bindOutboxScope(item, canonicalTarget)) }
            : {}),
        };
      }

      if (destinationKey !== key) {
        delete storeData.sessions[key];
      }
      hasMigratedAny = true;
    }

    return hasMigratedAny;
  }

  static parkRecoverySegment(
    store: StoredComposerState,
    id: string,
    sourceVersion: StoredComposerRecovery["sourceVersion"],
    sourceScopeKey: string,
    session: StoredComposerSession,
  ): void {
    const { queue, ...draft } = session;
    const scopeBuckets = new Map<string | undefined, ChatQueueItem[]>();

    if (this.hasActiveDraftInput(draft)) {
      scopeBuckets.set(undefined, []);
    }

    for (const item of queue ?? []) {
      const itemOwner = item.attachmentPayload?.recoveryScope;
      const list = scopeBuckets.get(itemOwner) ?? [];
      list.push(item);
      scopeBuckets.set(itemOwner, list);
    }

    for (const [ownerToken, itemList] of scopeBuckets) {
      store.recovery[`${id}:${JSON.stringify(ownerToken ?? null)}`] = {
        sourceVersion,
        sourceScopeKey,
        session: {
          ...(ownerToken === undefined
            ? draft
            : { updatedAt: session.updatedAt, draftRevision: session.draftRevision }),
          ...(itemList.length ? { queue: itemList } : {}),
        },
      };
    }
  }

  static migrateLegacyEntry(
    store: StoredComposerState,
    version: 1 | 2 | 3,
    sourceScopeKey: string,
    session: StoredComposerSession,
    scope: StoredChatOutboxScope | null,
    receiptToken: string,
  ): void {
    const canonicalKey = scope ? storedChatOutboxScopeKey(scope) : sourceScopeKey;
    const hasConflictingQueueItems = session.queue?.some(
      (item) =>
        (item.sessionKey && item.sessionKey !== scope?.sessionKey) ||
        (item.agentId && item.agentId !== scope?.agentId),
    );

    if (
      scope &&
      !hasConflictingQueueItems &&
      !store.sessions[canonicalKey] &&
      Object.keys(store.sessions).length < MAX_STORED_SESSIONS
    ) {
      store.sessions[canonicalKey] = {
        ...session,
        ...(session.queue ? { queue: session.queue.map((item) => ({ ...item, ...scope })) } : {}),
      };
    } else {
      this.parkRecoverySegment(
        store,
        `${version}:${receiptToken}:${sourceScopeKey}`,
        version,
        sourceScopeKey,
        session,
      );
    }
  }

  static readFromStorage(storageArea: Storage, targetSpec: ComposerStorageTarget): StoredComposerState {
    if (targetSpec.unavailable) {
      throw new Error("Offline account recovery is unavailable");
    }

    const rawPersisted = storageArea.getItem(targetSpec.key);
    const storeObj: StoredComposerState = rawPersisted
      ? JSON.parse(rawPersisted)
      : {
          version: 4,
          gatewayOwner: targetSpec.gatewayOwner,
          sessions: {},
          recovery: {},
        };

    if (rawPersisted) {
      if (
        storeObj.version !== 4 ||
        storeObj.gatewayOwner !== targetSpec.gatewayOwner ||
        !storeObj.sessions ||
        !storeObj.recovery
      ) {
        throw new Error("Chat outbox owner or version mismatch");
      }

      for (const [key, val] of Object.entries(storeObj.sessions)) {
        const parsed = normalizeStoredSession(val);
        if (!parsed) {
          throw new Error("Invalid chat outbox record");
        }
        storeObj.sessions[key] = parsed;
        observeDraftRevision(parsed.draftRevision);
        rememberDraftRevision(storageArea, targetSpec.key, key, parsed.draftRevision);
      }
    }

    if (targetSpec.recoveryScope) {
      return storeObj;
    }

    const legacyDescriptors: Array<{ key: string; raw: string }> = [];
    const candidateLegacyTargets = [
      [targetSpec.blobKey, 3 as const],
      [targetSpec.previousKey, 2 as const],
      ...(targetSpec.legacyOwnerIsUnambiguous ? [[targetSpec.legacyKey, 1 as const] as const] : []),
    ];

    for (const [legacyKey, versionNum] of candidateLegacyTargets) {
      const rawLegacy = storageArea.getItem(legacyKey);
      if (!rawLegacy) {
        if (rawLegacy === "") {
          legacyDescriptors.push({ key: legacyKey, raw: rawLegacy });
        }
        continue;
      }

      const receipt = bytesToHex(sha256(new TextEncoder().encode(rawLegacy)));
      if (storeObj.legacyReceipts?.[versionNum] === receipt) {
        legacyDescriptors.push({ key: legacyKey, raw: rawLegacy });
        continue;
      }

      const parsedLegacy = JSON.parse(rawLegacy) as {
        version: number;
        gatewayOwner?: string;
        mainAlias?: { key?: string };
        sessions: Record<string, unknown>;
      };

      if (
        parsedLegacy.version !== versionNum ||
        (versionNum !== 1 && parsedLegacy.gatewayOwner !== targetSpec.gatewayOwner) ||
        !parsedLegacy.sessions
      ) {
        throw new Error("Chat outbox legacy owner or version mismatch");
      }

      const backupSessions = { ...storeObj.sessions };
      const backupRecovery = { ...storeObj.recovery };
      let hadIncognitoRetirements = false;

      for (const [sourceScopeKey, val] of Object.entries(parsedLegacy.sessions)) {
        const session = normalizeStoredSession(val);
        const removed =
          isObjectDictionary(val) && Array.isArray(val.removedQueueItemIds)
            ? val.removedQueueItemIds
            : [];
        const filteredQueue =
          isObjectDictionary(val) && Array.isArray(val.queue)
            ? val.queue.filter((item) => !isObjectDictionary(item) || !removed.includes(item.id))
            : [];

        if (!session || filteredQueue.length !== (session.queue?.length ?? 0)) {
          throw new Error("Invalid legacy chat outbox record");
        }

        const scope = this.extractScopeFromKey(sourceScopeKey);
        if (isObjectDictionary(val) && isIncognitoSessionKey(scope?.sessionKey)) {
          hadIncognitoRetirements = this.eraseDraftFields(val) || hadIncognitoRetirements;
          this.eraseDraftFields(session);
          if (!normalizeStoredSession(val)) {
            delete parsedLegacy.sessions[sourceScopeKey];
          }
        }

        const isUnambiguous =
          scope &&
          (parseAgentSessionKey(scope.sessionKey) ||
            (versionNum === 1 && scope.sessionKey === "global" && scope.agentId) ||
            (scope.sessionKey !== "global" &&
              scope.sessionKey !== "main" &&
              scope.sessionKey !== parsedLegacy.mainAlias?.key));

        if (!rawPersisted && versionNum !== 1 && scope?.sessionKey === "global") {
          const segmentedRows = new Map<string, ChatQueueItem[]>();
          session.queue = session.queue?.filter((item) => {
            const parsedAgent = parseAgentSessionKey(item.sessionKey);
            if (!parsedAgent || (item.agentId && item.agentId !== parsedAgent.agentId)) {
              return true;
            }
            const mappedKey = storedChatOutboxScopeKey({
              sessionKey: item.sessionKey!,
              agentId: parsedAgent.agentId,
            });
            if (
              !segmentedRows.has(mappedKey) &&
              Object.keys(storeObj.sessions).length + segmentedRows.size >= MAX_STORED_SESSIONS
            ) {
              return true;
            }
            const list = segmentedRows.get(mappedKey) ?? [];
            list.push(item);
            segmentedRows.set(mappedKey, list);
            return false;
          });

          for (const [mappedKey, queueItems] of segmentedRows) {
            this.migrateLegacyEntry(
              storeObj,
              versionNum,
              `${sourceScopeKey}:${mappedKey}`,
              { queue: queueItems, updatedAt: session.updatedAt },
              this.extractScopeFromKey(mappedKey),
              receipt,
            );
          }
        }

        if (
          this.hasActiveDraftInput(session) ||
          session.draftRevision !== undefined ||
          session.queue?.length
        ) {
          this.migrateLegacyEntry(
            storeObj,
            versionNum,
            sourceScopeKey,
            session,
            !rawPersisted && isUnambiguous ? scope : null,
            receipt,
          );
        }
      }

      this.purgeVacuousRecoveryRows(storeObj);

      if (Object.keys(storeObj.recovery).length > MAX_RECOVERY_CACHE_ENTRIES) {
        storeObj.sessions = backupSessions;
        storeObj.recovery = backupRecovery;
        storeObj.recoveryBlocked = true;

        if (hadIncognitoRetirements && storageArea.getItem(legacyKey) === rawLegacy) {
          try {
            storageArea.setItem(legacyKey, JSON.stringify(parsedLegacy));
          } catch {
            // Tolerate quota limits
          }
        }
        continue;
      }

      storeObj.legacyReceipts = { ...storeObj.legacyReceipts, [versionNum]: receipt };
      legacyDescriptors.push({ key: legacyKey, raw: rawLegacy });
    }

    const retiredPrivate = this.purgeIncognitoDrafts(storeObj);
    if (legacyDescriptors.length || retiredPrivate) {
      if (legacyDescriptors.length) {
        pendingLegacyTransfers.set(storeObj, legacyDescriptors);
      }
      try {
        this.writeToStorage(storageArea, targetSpec, storeObj);
      } catch {
        // Source bytes remain durable
      }
    }

    return storeObj;
  }

  static readProjected(storageArea: Storage, targetSpec: ComposerStorageTarget): StoredComposerState {
    if (targetSpec.unavailable) {
      throw new Error("Offline account recovery is unavailable");
    }

    const storageMap = projectedStoreCache.get(storageArea);
    const memoized = storageMap?.get(targetSpec.key);
    if (memoized) {
      return memoized;
    }

    const freshlyRead = this.readFromStorage(storageArea, targetSpec);
    const nextMap = storageMap ?? new Map();
    nextMap.set(targetSpec.key, freshlyRead);
    projectedStoreCache.set(storageArea, nextMap);

    return freshlyRead;
  }

  static writeToStorage(
    storageArea: Storage,
    targetSpec: ComposerStorageTarget,
    storeState: StoredComposerState,
    mutationOpts: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
  ): void {
    if (targetSpec.unavailable) {
      throw new Error("Offline account recovery is unavailable");
    }

    this.purgeIncognitoDrafts(storeState);
    this.purgeVacuousRecoveryRows(storeState);

    const previousRawPayload = storageArea.getItem(targetSpec.key);
    projectedStoreCache.get(storageArea)?.delete(targetSpec.key);

    if (Object.keys(storeState.recovery).length > MAX_RECOVERY_CACHE_ENTRIES) {
      throw new Error("Chat outbox recovery limit reached; legacy source retained");
    }

    const allSessionPairs = Object.entries(storeState.sessions);
    const activeOutboxes = allSessionPairs.filter(([, s]) => s.queue?.length);

    if (activeOutboxes.length > MAX_STORED_SESSIONS) {
      throw new Error("Chat outbox session limit reached");
    }

    const activeDrafts = allSessionPairs.filter(([, s]) => !s.queue?.length);
    const unresolvedKey = `global\u0000agent:${UNRESOLVED_GLOBAL_AGENT_SCOPE}`;

    const comparatorByRecency = (a: (typeof allSessionPairs)[number], b: (typeof allSessionPairs)[number]) =>
      Number(b[1].awaitingDefaults === true && !parseAgentSessionKey(b[0])) -
        Number(a[1].awaitingDefaults === true && !parseAgentSessionKey(a[0])) ||
      b[1].updatedAt - a[1].updatedAt ||
      (b[1].draftRevision ?? 0) - (a[1].draftRevision ?? 0) ||
      a[0].localeCompare(b[0]);

    const unresolvedEntry = activeDrafts.find(([k]) => k === unresolvedKey);
    const protectedDraftEntries = [
      ...(unresolvedEntry ? [unresolvedEntry] : []),
      ...activeDrafts
        .filter(
          ([k, s]) =>
            k !== unresolvedKey && !this.hasActiveDraftInput(s) && s.draftRevision !== undefined,
        )
        .toSorted(comparatorByRecency),
    ].slice(0, MAX_STORED_SESSIONS);

    const retainedList = [
      ...[
        ...activeOutboxes.toSorted(comparatorByRecency),
        ...activeDrafts
          .filter(([k, s]) => k !== unresolvedKey && this.hasActiveDraftInput(s))
          .toSorted(comparatorByRecency),
      ].slice(0, MAX_STORED_SESSIONS),
      ...protectedDraftEntries,
    ];

    if (mutationOpts.requiredSessionKey !== undefined) {
      const retainedKeys = new Set(retainedList.map(([k]) => k));
      if (
        !retainedKeys.has(mutationOpts.requiredSessionKey) ||
        allSessionPairs.some(
          ([k, s]) => (s.queue?.length || this.hasActiveDraftInput(s)) && !retainedKeys.has(k),
        )
      ) {
        throw new Error("Required chat outbox destination exceeds retention; source retained");
      }
    }

    if (
      retainedList.length === 0 &&
      Object.keys(storeState.recovery).length === 0 &&
      !pendingLegacyTransfers.has(storeState) &&
      !storeState.legacyReceipts
    ) {
      mutationOpts.beforeCommit?.();
      storageArea.removeItem(targetSpec.key);
      retireRemovedOutboxPayloads(storageArea, targetSpec, previousRawPayload, null);
      return;
    }

    if (pendingLegacyTransfers.has(storeState) && retainedList.length < allSessionPairs.length) {
      throw new Error("Chat outbox migration exceeds retention; source retained");
    }

    const payloadStateToCommit: StoredComposerState = {
      version: 4,
      gatewayOwner: targetSpec.gatewayOwner,
      sessions: Object.fromEntries(retainedList),
      recovery: storeState.recovery,
      ...(storeState.legacyReceipts ? { legacyReceipts: storeState.legacyReceipts } : {}),
    };

    const finalJsonString = JSON.stringify(payloadStateToCommit);

    mutationOpts.beforeCommit?.();
    storageArea.setItem(targetSpec.key, finalJsonString);

    for (const pendingSrc of pendingLegacyTransfers.get(storeState) ?? []) {
      if (storageArea.getItem(pendingSrc.key) === pendingSrc.raw) {
        try {
          storageArea.removeItem(pendingSrc.key);
        } catch {
          // Keep receipt token
        }
        try {
          if (storageArea.getItem(pendingSrc.key) === pendingSrc.raw) {
            storageArea.setItem(pendingSrc.key, "");
          }
        } catch {
          // Tolerated
        }
      }
    }

    pendingLegacyTransfers.delete(storeState);
    retireRemovedOutboxPayloads(storageArea, targetSpec, previousRawPayload, payloadStateToCommit);
  }

  static bindOutboxScope(item: ChatQueueItem, scope: StoredChatOutboxScope): ChatQueueItem {
    const { agentId: _discarded, ...baseItem } = item;
    const targetAgentId = scope.agentId ?? parseAgentSessionKey(scope.sessionKey)?.agentId;
    return {
      ...baseItem,
      sessionKey: scope.sessionKey,
      ...(targetAgentId ? { agentId: targetAgentId } : {}),
    };
  }
}

export const hasStoredComposerDraftInput = SovereignChatOutboxStorageEngine.hasActiveDraftInput.bind(SovereignChatOutboxStorageEngine);
export const notifyDraftPresence = SovereignChatOutboxStorageEngine.signalDraftPresenceDifference.bind(SovereignChatOutboxStorageEngine);
export const clearStoredComposerDraftInput = SovereignChatOutboxStorageEngine.eraseDraftFields.bind(SovereignChatOutboxStorageEngine);
export const subscribeStoredChatOutboxChanges = SovereignChatOutboxStorageEngine.registerListener.bind(SovereignChatOutboxStorageEngine);
export const notifyStoredChatOutboxChanges = SovereignChatOutboxStorageEngine.broadcastOutboxStateMutation.bind(SovereignChatOutboxStorageEngine);
export const storageTargetForGateway = SovereignChatOutboxStorageEngine.resolveGatewayStorageTarget.bind(SovereignChatOutboxStorageEngine);
export const storageTargetForComposer = SovereignChatOutboxStorageEngine.resolveComposerStorageTarget.bind(SovereignChatOutboxStorageEngine);
export const parseStoredChatOutboxScope = SovereignChatOutboxStorageEngine.extractScopeFromKey.bind(SovereignChatOutboxStorageEngine);
export const resolvePendingComposerSessions = SovereignChatOutboxStorageEngine.reconcilePendingDefaults.bind(SovereignChatOutboxStorageEngine);
export const readStoredOutboxStore = SovereignChatOutboxStorageEngine.readFromStorage.bind(SovereignChatOutboxStorageEngine);
export const readProjectedOutboxStore = SovereignChatOutboxStorageEngine.readProjected.bind(SovereignChatOutboxStorageEngine);
export const writeStoredOutboxStore = SovereignChatOutboxStorageEngine.writeToStorage.bind(SovereignChatOutboxStorageEngine);
export const applyStoredChatOutboxScope = SovereignChatOutboxStorageEngine.bindOutboxScope.bind(SovereignChatOutboxStorageEngine);

export function captureChatOutboxAdmission(
  state: ChatComposerScope,
  sessionKey: string,
  agentId?: string,
) {
  return {
    owner: readOfflineStorageScope(state),
    gatewayOwner: storageTargetForGateway(state.settings?.gatewayUrl).gatewayOwner,
    scope: resolveUiConversationIdentity(state, sessionKey, agentId),
    awaitingDefaults: !hasUiSessionDefaults(state),
  };
}

export function chatOutboxDeliveryKey(
  host: ChatComposerScope,
  scope: StoredChatOutboxScope,
  runId = "",
): string {
  return (
    JSON.stringify([
      host.settings?.gatewayUrl,
      host.client?.recoveryScope,
      storedChatOutboxScopeKey(scope),
    ]) + runId
  );
}
