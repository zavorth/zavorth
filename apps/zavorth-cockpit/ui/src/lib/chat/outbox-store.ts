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

const NS_PREFIX_V1 = "zavorth.control.chatComposer.v1:";
const NS_PREFIX_V2 = "zavorth.control.chatComposer.v2:";
const NS_PREFIX_V3 = "zavorth.control.chatComposer.v3:";
const NS_CANONICAL = "zavorth.control.chatComposer.v4:";
const RECOVERY_STORAGE_CEILING = 80;

export interface ChatComposerScope {
  client?: OfflineStorageClient | null;
  connected?: boolean;
  selectedChatSessionIncognito?: boolean;
  settings?: { gatewayUrl?: string | null };
  assistantAgentId?: string | null;
  agentsList?: { defaultId?: string | null; mainKey?: string | null; scope?: string | null } | null;
  hello?: Pick<GatewayHelloOk, "snapshot"> | null;
}

const activeObserverRegistry = new Set<() => void>();
let broadcastCancellationHook: (() => void) | undefined;
const stagingBufferTransactions = new WeakMap<StoredComposerState, Array<{ key: string; raw: string }>>();
const memorySnapshotLedger = new WeakMap<Storage, Map<string, StoredComposerState>>();

function verifyObjectEntity(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Domain Aggregate coordinating session recovery buckets and draft serialization.
 */
class OutboxSessionAggregate {
  static inspectDraftActivity(data: { draft?: string; goalMode?: unknown; replyTarget?: unknown }): boolean {
    return Boolean(data.draft || data.goalMode || data.replyTarget);
  }

  static wipeSessionInputs(session: {
    draft?: unknown;
    draftMentions?: unknown;
    goalMode?: unknown;
    replyTarget?: unknown;
  }): boolean {
    const hasAny = Boolean(session.draft || session.draftMentions || session.goalMode || session.replyTarget);
    if (!hasAny) return false;
    delete session.draft;
    delete session.draftMentions;
    delete session.goalMode;
    delete session.replyTarget;
    return true;
  }

  static scrubIncognitoDrafts(state: StoredComposerState): boolean {
    let mutated = false;
    const combinedSessionRecords = [
      ...Object.entries(state.sessions),
      ...Object.values(state.recovery).map((r) => [r.sourceScopeKey, r.session] as const),
    ];

    for (const [scopeToken, targetSession] of combinedSessionRecords) {
      const parsedScope = OutboxScopeParser.decodeScopeString(scopeToken);
      if (isIncognitoSessionKey(parsedScope?.sessionKey)) {
        mutated = this.wipeSessionInputs(targetSession) || mutated;
      }
    }
    return mutated;
  }

  static pruneDefunctRecoveryRecords(state: StoredComposerState): void {
    for (const [recoveryId, record] of Object.entries(state.recovery)) {
      const isDefunct =
        !this.inspectDraftActivity(record.session) &&
        !record.session.queue?.length &&
        record.session.draftRevision !== undefined;
      if (isDefunct) {
        delete state.recovery[recoveryId];
      }
    }
  }
}

/**
 * Domain entity parser for namespaced chat outbox session keys.
 */
class OutboxScopeParser {
  private static readonly AGENT_TAG = "\u0000agent:";

  static decodeScopeString(compositeKey: string): StoredChatOutboxScope | null {
    const tagIndex = compositeKey.lastIndexOf(this.AGENT_TAG);
    if (tagIndex < 1) {
      return null;
    }

    const sessionPart = compositeKey.slice(0, tagIndex);
    const agentSegment = compositeKey.slice(tagIndex + this.AGENT_TAG.length);
    const sessionParsedAgent = parseAgentSessionKey(sessionPart)?.agentId;

    if (sessionParsedAgent && normalizeAgentId(agentSegment) !== normalizeAgentId(sessionParsedAgent)) {
      return null;
    }

    const assignedAgent =
      sessionParsedAgent ??
      (sessionPart === "global" && agentSegment !== UNRESOLVED_GLOBAL_AGENT_SCOPE
        ? agentSegment
        : undefined);

    return {
      sessionKey: sessionPart,
      ...(assignedAgent ? { agentId: normalizeAgentId(assignedAgent) } : {}),
    };
  }

  static bindScopeToMessage(message: ChatQueueItem, scope: StoredChatOutboxScope): ChatQueueItem {
    const { agentId: _, ...stripped } = message;
    const resolvedAgent = scope.agentId ?? parseAgentSessionKey(scope.sessionKey)?.agentId;
    return {
      ...stripped,
      sessionKey: scope.sessionKey,
      ...(resolvedAgent ? { agentId: resolvedAgent } : {}),
    };
  }
}

/**
 * Sovereign Repository orchestrating atomic persistence, migration passes, and change subscriptions.
 */
class OutboxStorageRepository {
  static subscribe(callback: () => void): () => void {
    activeObserverRegistry.add(callback);
    if (!broadcastCancellationHook && typeof window !== "undefined") {
      broadcastCancellationHook = listen(window, "storage", (ev) => this.onSystemStorageChange(ev));
    }
    return () => {
      activeObserverRegistry.delete(callback);
      if (activeObserverRegistry.size === 0) {
        broadcastCancellationHook?.();
        broadcastCancellationHook = undefined;
      }
    };
  }

  static notify(): void {
    notifyListeners(activeObserverRegistry, undefined, (err) =>
      console.error("[zavorth] Outbox persistence notification dispatch failed:", err),
    );
  }

  private static onSystemStorageChange(ev: StorageEvent): void {
    const matchesPrefix =
      (ev.key === null && ev.storageArea) ||
      ev.key?.startsWith(NS_CANONICAL) ||
      ev.key?.startsWith(NS_PREFIX_V1) ||
      ev.key?.startsWith(NS_PREFIX_V2) ||
      ev.key?.startsWith(NS_PREFIX_V3);

    if (matchesPrefix) {
      if (ev.storageArea) {
        memorySnapshotLedger.get(ev.storageArea)?.clear();
      }
      this.notify();
    }
  }

  static computeTargetDescriptors(gatewayUrl: string | null | undefined, recoveryToken?: string): ComposerStorageTarget {
    const ownerId = gatewayUrl?.trim() || "default";
    const encoded = encodeURIComponent(ownerId);

    return {
      key: `${NS_CANONICAL}${encoded}${recoveryToken ? `:account:${encodeURIComponent(recoveryToken)}` : ""}`,
      unscopedKey: `${NS_CANONICAL}${encoded}`,
      recoveryScope: recoveryToken,
      legacyKey: `${NS_PREFIX_V1}${encoded.slice(0, 240)}`,
      previousKey: `${NS_PREFIX_V2}${encoded}`,
      blobKey: `${NS_PREFIX_V3}${encoded}`,
      gatewayOwner: ownerId,
      legacyOwnerIsUnambiguous: encoded.length < 240,
    };
  }

  static loadStoreSnapshot(storage: Storage, target: ComposerStorageTarget): StoredComposerState {
    if (target.unavailable) {
      throw new Error("Offline account recovery is unavailable");
    }

    const rawPayload = storage.getItem(target.key);
    const store: StoredComposerState = rawPayload
      ? JSON.parse(rawPayload)
      : {
          version: 4,
          gatewayOwner: target.gatewayOwner,
          sessions: {},
          recovery: {},
        };

    if (rawPayload) {
      if (store.version !== 4 || store.gatewayOwner !== target.gatewayOwner || !store.sessions || !store.recovery) {
        throw new Error("Chat outbox owner or version mismatch");
      }
      for (const [key, value] of Object.entries(store.sessions)) {
        const normalized = normalizeStoredSession(value);
        if (!normalized) {
          throw new Error("Invalid chat outbox record");
        }
        store.sessions[key] = normalized;
        observeDraftRevision(normalized.draftRevision);
        rememberDraftRevision(storage, target.key, key, normalized.draftRevision);
      }
    }

    if (target.recoveryScope) {
      return store;
    }

    this.runLegacyMigrationRounds(storage, target, store, Boolean(rawPayload));
    return store;
  }

  private static runLegacyMigrationRounds(
    storage: Storage,
    target: ComposerStorageTarget,
    store: StoredComposerState,
    hasExistingV4: boolean,
  ): void {
    const pendingTransfers: Array<{ key: string; raw: string }> = [];
    const sourceCandidates = [
      [target.blobKey, 3 as const],
      [target.previousKey, 2 as const],
      ...(target.legacyOwnerIsUnambiguous ? [[target.legacyKey, 1 as const] as const] : []),
    ];

    for (const [srcKey, vNumber] of sourceCandidates) {
      const srcRaw = storage.getItem(srcKey);
      if (!srcRaw) {
        if (srcRaw === "") pendingTransfers.push({ key: srcKey, raw: srcRaw });
        continue;
      }

      const receiptChecksum = bytesToHex(sha256(new TextEncoder().encode(srcRaw)));
      if (store.legacyReceipts?.[vNumber] === receiptChecksum) {
        pendingTransfers.push({ key: srcKey, raw: srcRaw });
        continue;
      }

      const parsedLegacy = JSON.parse(srcRaw) as {
        version: number;
        gatewayOwner?: string;
        mainAlias?: { key?: string };
        sessions: Record<string, unknown>;
      };

      if (
        parsedLegacy.version !== vNumber ||
        (vNumber !== 1 && parsedLegacy.gatewayOwner !== target.gatewayOwner) ||
        !parsedLegacy.sessions
      ) {
        throw new Error("Chat outbox legacy owner or version mismatch");
      }

      const snapshotSessions = { ...store.sessions };
      const snapshotRecovery = { ...store.recovery };
      let hadIncognitoRetirements = false;

      for (const [srcScopeKey, val] of Object.entries(parsedLegacy.sessions)) {
        const sessionRecord = normalizeStoredSession(val);
        const removed = verifyObjectEntity(val) && Array.isArray(val.removedQueueItemIds)
          ? val.removedQueueItemIds
          : [];
        const queueEntries = verifyObjectEntity(val) && Array.isArray(val.queue)
          ? val.queue.filter((item) => !verifyObjectEntity(item) || !removed.includes(item.id))
          : [];

        if (!sessionRecord || queueEntries.length !== (sessionRecord.queue?.length ?? 0)) {
          throw new Error("Invalid legacy chat outbox record");
        }

        const scope = OutboxScopeParser.decodeScopeString(srcScopeKey);
        if (verifyObjectEntity(val) && isIncognitoSessionKey(scope?.sessionKey)) {
          hadIncognitoRetirements = OutboxSessionAggregate.wipeSessionInputs(val) || hadIncognitoRetirements;
          OutboxSessionAggregate.wipeSessionInputs(sessionRecord);
          if (!normalizeStoredSession(val)) {
            delete parsedLegacy.sessions[srcScopeKey];
          }
        }

        const isUnambiguous =
          scope &&
          (parseAgentSessionKey(scope.sessionKey) ||
            (vNumber === 1 && scope.sessionKey === "global" && scope.agentId) ||
            (scope.sessionKey !== "global" &&
              scope.sessionKey !== "main" &&
              scope.sessionKey !== parsedLegacy.mainAlias?.key));

        if (!hasExistingV4 && vNumber !== 1 && scope?.sessionKey === "global") {
          const categorized = new Map<string, ChatQueueItem[]>();
          sessionRecord.queue = sessionRecord.queue?.filter((item) => {
            const parsed = parseAgentSessionKey(item.sessionKey);
            if (!parsed || (item.agentId && item.agentId !== parsed.agentId)) {
              return true;
            }
            const identKey = storedChatOutboxScopeKey({
              sessionKey: item.sessionKey!,
              agentId: parsed.agentId,
            });
            if (!categorized.has(identKey) && Object.keys(store.sessions).length + categorized.size >= MAX_STORED_SESSIONS) {
              return true;
            }
            const list = categorized.get(identKey) ?? [];
            list.push(item);
            categorized.set(identKey, list);
            return false;
          });

          for (const [identKey, rows] of categorized) {
            this.admitLegacyRow(
              store,
              vNumber,
              `${srcScopeKey}:${identKey}`,
              { queue: rows, updatedAt: sessionRecord.updatedAt },
              OutboxScopeParser.decodeScopeString(identKey),
              receiptChecksum,
            );
          }
        }

        if (
          OutboxSessionAggregate.inspectDraftActivity(sessionRecord) ||
          sessionRecord.draftRevision !== undefined ||
          sessionRecord.queue?.length
        ) {
          this.admitLegacyRow(
            store,
            vNumber,
            srcScopeKey,
            sessionRecord,
            !hasExistingV4 && isUnambiguous ? scope : null,
            receiptChecksum,
          );
        }
      }

      OutboxSessionAggregate.pruneDefunctRecoveryRecords(store);

      if (Object.keys(store.recovery).length > RECOVERY_STORAGE_CEILING) {
        store.sessions = snapshotSessions;
        store.recovery = snapshotRecovery;
        store.recoveryBlocked = true;
        if (hadIncognitoRetirements && storage.getItem(srcKey) === srcRaw) {
          try {
            storage.setItem(srcKey, JSON.stringify(parsedLegacy));
          } catch {
            // Tolerated
          }
        }
        continue;
      }

      store.legacyReceipts = { ...store.legacyReceipts, [vNumber]: receiptChecksum };
      pendingTransfers.push({ key: srcKey, raw: srcRaw });
    }

    const hadScrubbed = OutboxSessionAggregate.scrubIncognitoDrafts(store);
    if (pendingTransfers.length || hadScrubbed) {
      if (pendingTransfers.length) {
        stagingBufferTransactions.set(store, pendingTransfers);
      }
      try {
        this.commitStoreSnapshot(storage, target, store);
      } catch {
        // Tolerated
      }
    }
  }

  private static admitLegacyRow(
    store: StoredComposerState,
    v: 1 | 2 | 3,
    sourceKey: string,
    session: StoredComposerSession,
    scope: StoredChatOutboxScope | null,
    receiptChecksum: string,
  ): void {
    const canonicalKey = scope ? storedChatOutboxScopeKey(scope) : sourceKey;
    const hasDiscrepancy = session.queue?.some(
      (item) =>
        (item.sessionKey && item.sessionKey !== scope?.sessionKey) ||
        (item.agentId && item.agentId !== scope?.agentId),
    );

    if (scope && !hasDiscrepancy && !store.sessions[canonicalKey] && Object.keys(store.sessions).length < MAX_STORED_SESSIONS) {
      store.sessions[canonicalKey] = {
        ...session,
        ...(session.queue ? { queue: session.queue.map((q) => ({ ...q, ...scope })) } : {}),
      };
    } else {
      this.quarantineRecoverySegment(store, `${v}:${receiptChecksum}:${sourceKey}`, v, sourceKey, session);
    }
  }

  static quarantineRecoverySegment(
    store: StoredComposerState,
    uid: string,
    v: StoredComposerRecovery["sourceVersion"],
    srcKey: string,
    session: StoredComposerSession,
  ): void {
    const { queue, ...draft } = session;
    const segregated = new Map<string | undefined, ChatQueueItem[]>();

    if (OutboxSessionAggregate.inspectDraftActivity(draft)) {
      segregated.set(undefined, []);
    }

    for (const item of queue ?? []) {
      const recoveryOwner = item.attachmentPayload?.recoveryScope;
      const list = segregated.get(recoveryOwner) ?? [];
      list.push(item);
      segregated.set(recoveryOwner, list);
    }

    for (const [ownerToken, items] of segregated) {
      store.recovery[`${uid}:${JSON.stringify(ownerToken ?? null)}`] = {
        sourceVersion: v,
        sourceScopeKey: srcKey,
        session: {
          ...(ownerToken === undefined
            ? draft
            : { updatedAt: session.updatedAt, draftRevision: session.draftRevision }),
          ...(items.length ? { queue: items } : {}),
        },
      };
    }
  }

  static commitStoreSnapshot(
    storage: Storage,
    target: ComposerStorageTarget,
    store: StoredComposerState,
    options: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
  ): void {
    if (target.unavailable) {
      throw new Error("Offline account recovery is unavailable");
    }

    OutboxSessionAggregate.scrubIncognitoDrafts(store);
    OutboxSessionAggregate.pruneDefunctRecoveryRecords(store);

    const prevRaw = storage.getItem(target.key);
    memorySnapshotLedger.get(storage)?.delete(target.key);

    if (Object.keys(store.recovery).length > RECOVERY_STORAGE_CEILING) {
      throw new Error("Chat outbox recovery limit reached; legacy source retained");
    }

    const allSessionPairs = Object.entries(store.sessions);
    const activeOutboxList = allSessionPairs.filter(([, s]) => s.queue?.length);

    if (activeOutboxList.length > MAX_STORED_SESSIONS) {
      throw new Error("Chat outbox session limit reached");
    }

    const activeDraftList = allSessionPairs.filter(([, s]) => !s.queue?.length);
    const unresolvedTokenKey = `global\u0000agent:${UNRESOLVED_GLOBAL_AGENT_SCOPE}`;

    const comparatorByRecency = (a: (typeof allSessionPairs)[number], b: (typeof allSessionPairs)[number]) =>
      Number(b[1].awaitingDefaults === true && !parseAgentSessionKey(b[0])) -
        Number(a[1].awaitingDefaults === true && !parseAgentSessionKey(a[0])) ||
      b[1].updatedAt - a[1].updatedAt ||
      (b[1].draftRevision ?? 0) - (a[1].draftRevision ?? 0) ||
      a[0].localeCompare(b[0]);

    const unresolvedEntry = activeDraftList.find(([k]) => k === unresolvedTokenKey);
    const protectedDraftEntries = [
      ...(unresolvedEntry ? [unresolvedEntry] : []),
      ...activeDraftList
        .filter(
          ([k, s]) =>
            k !== unresolvedTokenKey &&
            !OutboxSessionAggregate.inspectDraftActivity(s) &&
            s.draftRevision !== undefined,
        )
        .toSorted(comparatorByRecency),
    ].slice(0, MAX_STORED_SESSIONS);

    const retainedFinalList = [
      ...[
        ...activeOutboxList.toSorted(comparatorByRecency),
        ...activeDraftList
          .filter(([k, s]) => k !== unresolvedTokenKey && OutboxSessionAggregate.inspectDraftActivity(s))
          .toSorted(comparatorByRecency),
      ].slice(0, MAX_STORED_SESSIONS),
      ...protectedDraftEntries,
    ];

    if (options.requiredSessionKey !== undefined) {
      const retainedKeySet = new Set(retainedFinalList.map(([k]) => k));
      if (
        !retainedKeySet.has(options.requiredSessionKey) ||
        allSessionPairs.some(
          ([k, s]) => (s.queue?.length || OutboxSessionAggregate.inspectDraftActivity(s)) && !retainedKeySet.has(k),
        )
      ) {
        throw new Error("Required chat outbox destination exceeds retention; source retained");
      }
    }

    if (
      retainedFinalList.length === 0 &&
      Object.keys(store.recovery).length === 0 &&
      !stagingBufferTransactions.has(store) &&
      !store.legacyReceipts
    ) {
      options.beforeCommit?.();
      storage.removeItem(target.key);
      retireRemovedOutboxPayloads(storage, target, prevRaw, null);
      return;
    }

    if (stagingBufferTransactions.has(store) && retainedFinalList.length < allSessionPairs.length) {
      throw new Error("Chat outbox migration exceeds retention; source retained");
    }

    const finalizedStateObject: StoredComposerState = {
      version: 4,
      gatewayOwner: target.gatewayOwner,
      sessions: Object.fromEntries(retainedFinalList),
      recovery: store.recovery,
      ...(store.legacyReceipts ? { legacyReceipts: store.legacyReceipts } : {}),
    };

    const finalSerialized = JSON.stringify(finalizedStateObject);
    options.beforeCommit?.();
    storage.setItem(target.key, finalSerialized);

    for (const stagingSrc of stagingBufferTransactions.get(store) ?? []) {
      if (storage.getItem(stagingSrc.key) === stagingSrc.raw) {
        try {
          storage.removeItem(stagingSrc.key);
        } catch {
          // Tolerated
        }
        try {
          if (storage.getItem(stagingSrc.key) === stagingSrc.raw) {
            storage.setItem(stagingSrc.key, "");
          }
        } catch {
          // Tolerated
        }
      }
    }

    stagingBufferTransactions.delete(store);
    retireRemovedOutboxPayloads(storage, target, prevRaw, finalizedStateObject);
  }
}

export function hasStoredComposerDraftInput(session: { draft?: string; goalMode?: unknown; replyTarget?: unknown }): boolean {
  return OutboxSessionAggregate.inspectDraftActivity(session);
}

export function notifyDraftPresence(
  before: Parameters<typeof hasStoredComposerDraftInput>[0],
  after: Parameters<typeof hasStoredComposerDraftInput>[0],
): void {
  if (hasStoredComposerDraftInput(before) !== hasStoredComposerDraftInput(after)) {
    OutboxStorageRepository.notify();
  }
}

export function clearStoredComposerDraftInput(session: { draft?: unknown; draftMentions?: unknown; goalMode?: unknown; replyTarget?: unknown }): boolean {
  return OutboxSessionAggregate.wipeSessionInputs(session);
}

export function subscribeStoredChatOutboxChanges(listener: () => void): () => void {
  return OutboxStorageRepository.subscribe(listener);
}

export function notifyStoredChatOutboxChanges(): void {
  OutboxStorageRepository.notify();
}

export function storageTargetForGateway(gatewayUrl: string | null | undefined, recoveryScope?: string): ComposerStorageTarget {
  return OutboxStorageRepository.computeTargetDescriptors(gatewayUrl, recoveryScope);
}

export function storageTargetForComposer(state: ChatComposerScope): ComposerStorageTarget {
  const scopeToken = readOfflineStorageScope(state);
  return {
    ...storageTargetForGateway(state.settings?.gatewayUrl, scopeToken),
    unavailable: Boolean(state.client && !scopeToken),
  };
}

export function parseStoredChatOutboxScope(key: string): StoredChatOutboxScope | null {
  return OutboxScopeParser.decodeScopeString(key);
}

export function resolvePendingComposerSessions(store: StoredComposerState, state: ChatComposerScope): boolean {
  let migrated = false;
  for (const [key, pending] of Object.entries(store.sessions)) {
    if (!pending.awaitingDefaults || !hasUiSessionDefaults(state)) {
      continue;
    }
    const source = parseStoredChatOutboxScope(key);
    if (!source) {
      continue;
    }
    const resolved = resolveUiConversationIdentity(state, source.sessionKey, source.agentId);
    const nextKey = storedChatOutboxScopeKey(resolved);
    const { awaitingDefaults: _, ...session } = pending;
    const destination = store.sessions[nextKey];

    if (nextKey !== key && destination) {
      const existingIds = new Set(destination.queue?.map((item) => item.id));
      const conflict = session.queue?.some((item) => existingIds.has(item.id));
      const sourceNewer = (session.draftRevision ?? 0) > (destination.draftRevision ?? 0);
      if (conflict || (hasStoredComposerDraftInput(session) && !sourceNewer)) {
        OutboxStorageRepository.quarantineRecoverySegment(store, `pending:${key}`, 4, key, session);
      } else {
        const draftOwner = sourceNewer ? session : destination;
        store.sessions[nextKey] = {
          ...draftOwner,
          queue: [
            ...(destination.queue ?? []),
            ...(session.queue ?? []).map((item) => applyStoredChatOutboxScope(item, resolved)),
          ],
          updatedAt: Math.max(session.updatedAt, destination.updatedAt),
        };
      }
    } else {
      store.sessions[nextKey] = {
        ...session,
        ...(session.queue
          ? { queue: session.queue.map((item) => applyStoredChatOutboxScope(item, resolved)) }
          : {}),
      };
    }
    if (nextKey !== key) {
      delete store.sessions[key];
    }
    migrated = true;
  }
  return migrated;
}

export function captureChatOutboxAdmission(state: ChatComposerScope, sessionKey: string, agentId?: string) {
  return {
    owner: readOfflineStorageScope(state),
    gatewayOwner: storageTargetForGateway(state.settings?.gatewayUrl).gatewayOwner,
    scope: resolveUiConversationIdentity(state, sessionKey, agentId),
    awaitingDefaults: !hasUiSessionDefaults(state),
  };
}

export function chatOutboxDeliveryKey(host: ChatComposerScope, scope: StoredChatOutboxScope, runId = ""): string {
  return (
    JSON.stringify([
      host.settings?.gatewayUrl,
      host.client?.recoveryScope,
      storedChatOutboxScopeKey(scope),
    ]) + runId
  );
}

export function readStoredOutboxStore(storage: Storage, target: ComposerStorageTarget): StoredComposerState {
  return OutboxStorageRepository.loadStoreSnapshot(storage, target);
}

export function readProjectedOutboxStore(storage: Storage, target: ComposerStorageTarget): StoredComposerState {
  if (target.unavailable) {
    throw new Error("Offline account recovery is unavailable");
  }
  const byKey = memorySnapshotLedger.get(storage);
  const cached = byKey?.get(target.key);
  if (cached) {
    return cached;
  }
  const store = readStoredOutboxStore(storage, target);
  const nextByKey = byKey ?? new Map();
  nextByKey.set(target.key, store);
  memorySnapshotLedger.set(storage, nextByKey);
  return store;
}

export function writeStoredOutboxStore(
  storage: Storage,
  target: ComposerStorageTarget,
  store: StoredComposerState,
  options: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
): void {
  OutboxStorageRepository.commitStoreSnapshot(storage, target, store, options);
}

export function applyStoredChatOutboxScope(item: ChatQueueItem, scope: StoredChatOutboxScope): ChatQueueItem {
  return OutboxScopeParser.bindScopeToMessage(item, scope);
}
