import { listen as bindEventListener } from "../reactive/listener.ts";
import type {
  ChatGoalDraftMode as IDomainGoalDraftMode,
  ChatReplyTarget as IDomainReplyTarget,
  DurableChatDraftPresence as IDomainDraftPresence,
  DurableComposerDraft as IDomainComposerDraft,
  DurableComposerDraftScope as IDomainDraftScope,
} from "./chat-types.ts";
import { notifyDurableComposerDraftChanges as broadcastDraftStoreMutation } from "./composer-draft-changes.ts";
import { parseStoredDraft as deserializeDraftRecord, type StoredDurableComposerDraft as IStoredDraftRecord } from "./composer-draft-store-codec.ts";
import {
  openControlUiDatabase as establishIndexedDbContext,
  requestResult as awaitIdbRequest,
  transactionComplete as awaitIdbTransaction,
} from "./control-ui-database.runtime.ts";
import { parseStoredChatOutboxScope as extractScopeFromKey, storedChatOutboxScopeKey as encodeOutboxScopeKey } from "./outbox-store.ts";

export type {
  DurableChatDraftPresence,
  DurableComposerDraft,
  DurableComposerDraftScope,
  DurableDraftModelSelection,
  DurableQuestionDraft,
} from "./chat-types.ts";

export { subscribeDurableComposerDraftChanges } from "./composer-draft-changes.ts";

const OBJECT_STORE_IDENTIFIER = "composerDrafts";
const INDEX_OWNER_LOOKUP = "ownerKey";
const V3_CHAT_SCOPE_TOKEN = "chat:v3:";
const MAX_EXPIRATION_LIFESPAN_MS = 7 * 24 * 60 * 60 * 1_000;
const RETENTION_QUOTA_PER_OWNER = 20;
const ATTACHMENT_BYTES_UPPER_BOUND = 25 * 1024 * 1024;

export type ReadDurableComposerDraft = IDomainComposerDraft & { writeId: string };

export type DurableComposerDraftReadResult =
  | { status: "found"; draft: ReadDurableComposerDraft }
  | { status: "not-found"; revision?: number; writeId?: string }
  | { status: "storage-failed" };

export type DurableComposerDraftWriteResult =
  | { status: "persisted"; revision?: number; writeId?: string }
  | { status: "conflict" }
  | { status: "payload-too-large"; revision?: number; writeId?: string }
  | { status: "storage-failed" };

export interface DurableComposerRecoveryEntry {
  owner: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">;
  scopeKey: string;
  revision: number;
  writeId: string;
  updatedAt: number;
  text: string;
  goalMode?: IDomainGoalDraftMode;
  replyTarget?: IDomainReplyTarget;
  attachmentNames: string[];
}

let activeFenceEpoch = 0;
let cachedDatabaseInstance: IDBDatabase | null = null;

async function getOrInitializeDraftDatabase(): Promise<IDBDatabase> {
  const instance = await establishIndexedDbContext();
  if (cachedDatabaseInstance !== instance) {
    cachedDatabaseInstance = instance;
    globalThis.setTimeout(() => void DraftJanitorService.executeSweeping(instance).catch(() => undefined), 0);
  }
  return instance;
}

async function performIdbStoreTransaction<const T extends { status: string }>(
  operation: (store: IDBObjectStore) => Promise<T>,
  shouldRollbackOnFailure = false,
): Promise<T | { status: "storage-failed" }> {
  let activeTx: IDBTransaction | undefined;
  try {
    const db = await getOrInitializeDraftDatabase();
    activeTx = db.transaction(OBJECT_STORE_IDENTIFIER, "readwrite");
    return await operation(activeTx.objectStore(OBJECT_STORE_IDENTIFIER));
  } catch {
    if (shouldRollbackOnFailure) {
      try {
        activeTx?.abort();
      } catch {
        // Silently tolerate
      }
    }
    return { status: "storage-failed" };
  }
}

/**
 * Domain entity coordinator managing draft serialization keys, revision fences, and tombstones.
 */
class DraftLifecycleEntityCoordinator {
  static createOwnerPartitionKey(scope: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">): string {
    return JSON.stringify([scope.gatewayOwner, scope.recoveryScope]);
  }

  static createPrimaryStoreKey(scope: IDomainDraftScope): string {
    return JSON.stringify([scope.gatewayOwner, scope.recoveryScope, scope.scopeKey]);
  }

  static mintNextRevisionNumber(baselineRevision: number): number {
    const nextVal = Math.max(Date.now(), baselineRevision + 1, activeFenceEpoch + 1);
    activeFenceEpoch = nextVal;
    return nextVal;
  }

  static hasSubstantiveContent(record: IStoredDraftRecord): boolean {
    return Boolean(
      record.text ||
      record.goalMode ||
      record.replyTarget ||
      record.modelSelection ||
      record.permissionMode ||
      record.attachments.length > 0 ||
      record.questionDrafts?.length ||
      record.selectionAnnotations?.length,
    );
  }

  static generateTombstoneRecord(record: IStoredDraftRecord, timestamp: number): IStoredDraftRecord {
    const revision = this.mintNextRevisionNumber(record.revision);
    return {
      ...record,
      revision,
      text: "",
      mentions: undefined,
      goalMode: undefined,
      replyTarget: undefined,
      modelSelection: undefined,
      permissionMode: undefined,
      attachments: [],
      questionDrafts: undefined,
      updatedAt: timestamp,
      writeId: `fence:${revision}`,
      selectionAnnotations: undefined,
    };
  }

  static evaluateExpirationState(
    record: IStoredDraftRecord,
    timestamp: number,
  ): IStoredDraftRecord | null | undefined {
    if (this.isUnmigratedLegacyEntity(record) || record.updatedAt > timestamp - MAX_EXPIRATION_LIFESPAN_MS) {
      return undefined;
    }
    return this.hasSubstantiveContent(record) ? this.generateTombstoneRecord(record, timestamp) : null;
  }

  static isUnmigratedLegacyEntity(record: IStoredDraftRecord): boolean {
    return (
      !record.scopeKey.startsWith(V3_CHAT_SCOPE_TOKEN) &&
      !record.scopeKey.startsWith("questions:v1:") &&
      !record.scopeKey.startsWith("comments:v1:") &&
      record.scopeKey.includes("\u0000agent:") &&
      this.hasSubstantiveContent(record)
    );
  }
}

/**
 * Janitor service sweeping expired drafts and enforcing quota boundaries per workspace owner.
 */
class DraftJanitorService {
  static async executeSweeping(database: IDBDatabase): Promise<void> {
    const transaction = database.transaction(OBJECT_STORE_IDENTIFIER, "readwrite");
    const store = transaction.objectStore(OBJECT_STORE_IDENTIFIER);
    const nowEpoch = Date.now();
    const cursorStream = store.openCursor();
    let hasUpdatedRecords = false;

    bindEventListener(cursorStream, "success", () => {
      try {
        const cursor = cursorStream.result;
        if (!cursor) {
          return;
        }
        const parsed = deserializeDraftRecord(cursor.value);
        const action = parsed ? DraftLifecycleEntityCoordinator.evaluateExpirationState(parsed, nowEpoch) : undefined;

        if (action === null) {
          cursor.delete();
          hasUpdatedRecords = true;
        } else if (action) {
          cursor.update(action);
          hasUpdatedRecords = true;
        }
        cursor.continue();
      } catch {
        transaction.abort();
      }
    });

    await awaitIdbTransaction(transaction);
    if (hasUpdatedRecords) {
      broadcastDraftStoreMutation();
    }
  }

  static async enforceRetentionQuota(
    store: IDBObjectStore,
    ownerHash: string,
    nowEpoch: number,
  ): Promise<void> {
    const rawEntities: unknown[] = await awaitIdbRequest(store.index(INDEX_OWNER_LOOKUP).getAll(ownerHash));
    const entityCollection = rawEntities
      .map(deserializeDraftRecord)
      .filter((rec): rec is IStoredDraftRecord => rec !== null);

    const activeList: IStoredDraftRecord[] = [];

    for (const item of entityCollection) {
      const expirationState = DraftLifecycleEntityCoordinator.evaluateExpirationState(item, nowEpoch);
      if (expirationState === null) {
        store.delete(item.key);
        continue;
      }
      if (expirationState) {
        store.put(expirationState);
        continue;
      }
      if (DraftLifecycleEntityCoordinator.hasSubstantiveContent(item) && !DraftLifecycleEntityCoordinator.isUnmigratedLegacyEntity(item)) {
        activeList.push(item);
      }
    }

    activeList.sort((a, b) => b.updatedAt - a.updatedAt);
    for (const surplusItem of activeList.slice(RETENTION_QUOTA_PER_OWNER)) {
      store.put(DraftLifecycleEntityCoordinator.generateTombstoneRecord(surplusItem, nowEpoch));
    }
  }
}

/**
 * Domain Query and Command Service orchestrating client CRUD operations on drafts.
 */
class DurableDraftDomainService {
  static async queryActivePresence(
    scopeOwner: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">,
  ): Promise<
    | { status: "ready"; presence: ReadonlyMap<string, IDomainDraftPresence> }
    | { status: "storage-failed" }
  > {
    try {
      const db = await establishIndexedDbContext();
      const tx = db.transaction(OBJECT_STORE_IDENTIFIER, "readonly");
      const store = tx.objectStore(OBJECT_STORE_IDENTIFIER);
      const items: unknown[] = await awaitIdbRequest(
        store.index(INDEX_OWNER_LOOKUP).getAll(DraftLifecycleEntityCoordinator.createOwnerPartitionKey(scopeOwner)),
      );
      const directory = new Map<string, IDomainDraftPresence>();

      for (const raw of items) {
        const entity = deserializeDraftRecord(raw);
        if (
          !entity ||
          entity.gatewayOwner !== scopeOwner.gatewayOwner ||
          entity.recoveryScope !== scopeOwner.recoveryScope ||
          !entity.scopeKey.startsWith(V3_CHAT_SCOPE_TOKEN)
        ) {
          continue;
        }

        const normalizedSessionId = entity.scopeKey.slice(V3_CHAT_SCOPE_TOKEN.length);
        const isWithinLifespan = entity.updatedAt > Date.now() - MAX_EXPIRATION_LIFESPAN_MS;

        directory.set(
          normalizedSessionId,
          isWithinLifespan
            ? { revision: entity.revision, active: DraftLifecycleEntityCoordinator.hasSubstantiveContent(entity) }
            : { revision: Number.MAX_SAFE_INTEGER, active: false },
        );
      }

      await awaitIdbTransaction(tx);
      return { status: "ready", presence: directory };
    } catch {
      return { status: "storage-failed" };
    }
  }

  static async retrieveDraft(scope: IDomainDraftScope): Promise<DurableComposerDraftReadResult> {
    return performIdbStoreTransaction(async (store) => {
      const primaryKey = DraftLifecycleEntityCoordinator.createPrimaryStoreKey(scope);
      const rawResult = await awaitIdbRequest(store.get(primaryKey));
      const record = deserializeDraftRecord(rawResult);
      const nowEpoch = Date.now();

      if (
        record &&
        (record.gatewayOwner !== scope.gatewayOwner ||
          record.recoveryScope !== scope.recoveryScope ||
          record.scopeKey !== scope.scopeKey)
      ) {
        store.transaction.abort();
        return { status: "storage-failed" };
      }

      const expiration = record ? DraftLifecycleEntityCoordinator.evaluateExpirationState(record, nowEpoch) : undefined;
      const current = expiration === undefined ? record : expiration;

      if (expiration === null || (!record && rawResult !== undefined)) {
        store.delete(record?.key ?? primaryKey);
      } else if (expiration) {
        store.put(expiration);
      }

      await awaitIdbTransaction(store.transaction);
      if (expiration !== undefined) {
        broadcastDraftStoreMutation();
      }

      if (!current || !DraftLifecycleEntityCoordinator.hasSubstantiveContent(current)) {
        return {
          status: "not-found",
          ...(current ? { revision: current.revision, writeId: current.writeId } : {}),
        };
      }

      return {
        status: "found",
        draft: {
          revision: current.revision,
          writeId: current.writeId,
          text: current.text,
          ...(current.mentions?.length ? { mentions: current.mentions } : {}),
          ...(current.goalMode ? { goalMode: current.goalMode } : {}),
          ...(current.replyTarget ? { replyTarget: current.replyTarget } : {}),
          ...(current.modelSelection ? { modelSelection: current.modelSelection } : {}),
          ...(current.permissionMode ? { permissionMode: current.permissionMode } : {}),
          attachments: current.attachments,
          ...(current.questionDrafts?.length ? { questionDrafts: current.questionDrafts } : {}),
          ...(current.selectionAnnotations?.length
            ? { selectionAnnotations: current.selectionAnnotations }
            : {}),
        },
      };
    });
  }

  static async commitDraft(
    scope: IDomainDraftScope,
    payload: IDomainComposerDraft,
    concurrencyOptions: {
      expectedRevision: number;
      expectedWriteId?: string;
      expectedWriteIds?: readonly string[];
      writeId: string;
    },
  ): Promise<DurableComposerDraftWriteResult> {
    const totalBlobBytes = payload.attachments.reduce((sum, item) => sum + item.blob.size, 0);

    if (totalBlobBytes > ATTACHMENT_BYTES_UPPER_BOUND) {
      const strippedAttempt = await this.commitDraft(
        scope,
        { ...payload, attachments: [] },
        concurrencyOptions,
      );
      return strippedAttempt.status === "persisted"
        ? {
            status: "payload-too-large",
            revision: strippedAttempt.revision,
            writeId: strippedAttempt.writeId,
          }
        : strippedAttempt;
    }

    return performIdbStoreTransaction(async (store) => {
      const key = DraftLifecycleEntityCoordinator.createPrimaryStoreKey(scope);
      const existing = deserializeDraftRecord(await awaitIdbRequest(store.get(key)));

      if (existing?.revision === payload.revision) {
        store.transaction.abort();
        return existing.writeId === concurrencyOptions.writeId
          ? { status: "persisted", revision: existing.revision, writeId: existing.writeId }
          : { status: "conflict" };
      }

      const matchesConcurrencySpec = existing
        ? (existing.revision === concurrencyOptions.expectedRevision &&
            (concurrencyOptions.expectedWriteId === undefined ||
              existing.writeId === concurrencyOptions.expectedWriteId)) ||
          concurrencyOptions.expectedWriteIds?.includes(existing.writeId) === true
        : concurrencyOptions.expectedRevision === 0 && concurrencyOptions.expectedWriteId === undefined;

      if (!matchesConcurrencySpec || (existing?.revision ?? 0) > payload.revision) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      const nowEpoch = Date.now();
      const updatedEntity: IStoredDraftRecord = {
        key,
        ownerKey: DraftLifecycleEntityCoordinator.createOwnerPartitionKey(scope),
        gatewayOwner: scope.gatewayOwner,
        recoveryScope: scope.recoveryScope,
        scopeKey: scope.scopeKey,
        revision: payload.revision,
        text: payload.text,
        ...(payload.mentions?.length ? { mentions: payload.mentions } : {}),
        ...(payload.goalMode ? { goalMode: payload.goalMode } : {}),
        ...(payload.replyTarget ? { replyTarget: payload.replyTarget } : {}),
        ...(payload.modelSelection ? { modelSelection: payload.modelSelection } : {}),
        ...(payload.permissionMode ? { permissionMode: payload.permissionMode } : {}),
        attachments: payload.attachments,
        ...(payload.questionDrafts?.length ? { questionDrafts: payload.questionDrafts } : {}),
        ...(payload.selectionAnnotations?.length
          ? { selectionAnnotations: payload.selectionAnnotations }
          : {}),
        updatedAt: nowEpoch,
        writeId: concurrencyOptions.writeId,
      };

      store.put(updatedEntity);
      await DraftJanitorService.enforceRetentionQuota(store, updatedEntity.ownerKey, nowEpoch);
      await awaitIdbTransaction(store.transaction);
      broadcastDraftStoreMutation();

      return { status: "persisted", revision: payload.revision, writeId: concurrencyOptions.writeId };
    });
  }

  static async retireDraftInternal(
    store: IDBObjectStore,
    scope: IDomainDraftScope,
    minRevision: number,
    retireBeforeRev: number | undefined,
    nowEpoch: number,
  ): Promise<DurableComposerDraftWriteResult> {
    if (scope.scopeKey.startsWith(V3_CHAT_SCOPE_TOKEN)) {
      await this.retireDraftInternal(
        store,
        { ...scope, scopeKey: `questions:v1:${scope.scopeKey}` },
        minRevision,
        retireBeforeRev,
        nowEpoch,
      );
      await this.retireDraftInternal(
        store,
        { ...scope, scopeKey: `comments:v1:${scope.scopeKey}` },
        minRevision,
        retireBeforeRev,
        nowEpoch,
      );
    }

    const key = DraftLifecycleEntityCoordinator.createPrimaryStoreKey(scope);
    const existing = deserializeDraftRecord(await awaitIdbRequest(store.get(key)));

    if (retireBeforeRev !== undefined && (existing?.revision ?? 0) >= retireBeforeRev) {
      return { status: "conflict" };
    }

    const assignedRevision = DraftLifecycleEntityCoordinator.mintNextRevisionNumber(
      Math.max(minRevision, existing?.revision ?? 0),
    );
    const writeToken = `retired:${assignedRevision}`;

    store.put({
      key,
      ownerKey: DraftLifecycleEntityCoordinator.createOwnerPartitionKey(scope),
      gatewayOwner: scope.gatewayOwner,
      recoveryScope: scope.recoveryScope,
      scopeKey: scope.scopeKey,
      revision: assignedRevision,
      text: "",
      attachments: [],
      questionDrafts: undefined,
      updatedAt: nowEpoch,
      writeId: writeToken,
    } satisfies IStoredDraftRecord);

    return { status: "persisted", revision: assignedRevision, writeId: writeToken };
  }

  static async retireSingleDraft(
    scope: IDomainDraftScope,
    minRevision = 0,
    retireBeforeRev?: number,
  ): Promise<DurableComposerDraftWriteResult> {
    return performIdbStoreTransaction(async (store) => {
      const nowEpoch = Date.now();
      const res = await this.retireDraftInternal(store, scope, minRevision, retireBeforeRev, nowEpoch);
      if (res.status === "conflict") {
        store.transaction.abort();
        return res;
      }
      await DraftJanitorService.enforceRetentionQuota(
        store,
        DraftLifecycleEntityCoordinator.createOwnerPartitionKey(scope),
        nowEpoch,
      );
      await awaitIdbTransaction(store.transaction);
      broadcastDraftStoreMutation();
      return res;
    });
  }

  static async retireBatch(
    owner: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">,
    items: readonly {
      scopeKey: string;
      minimumRevision: number;
      retireBeforeRevision: number;
    }[],
  ): Promise<"completed" | "storage-failed"> {
    const outcome = await performIdbStoreTransaction(async (store) => {
      const nowEpoch = Date.now();
      for (const item of items) {
        await this.retireDraftInternal(
          store,
          { ...owner, scopeKey: item.scopeKey },
          item.minimumRevision,
          item.retireBeforeRevision,
          nowEpoch,
        );
      }
      await DraftJanitorService.enforceRetentionQuota(
        store,
        DraftLifecycleEntityCoordinator.createOwnerPartitionKey(owner),
        nowEpoch,
      );
      await awaitIdbTransaction(store.transaction);
      broadcastDraftStoreMutation();
      return { status: "completed" };
    });
    return outcome.status;
  }

  static async prepareRecovery(
    owner: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">,
  ): Promise<
    { status: "ready"; entries: DurableComposerRecoveryEntry[] } | { status: "storage-failed" }
  > {
    return performIdbStoreTransaction(async (store) => {
      const rawRecords: unknown[] = await awaitIdbRequest(
        store.index(INDEX_OWNER_LOOKUP).getAll(DraftLifecycleEntityCoordinator.createOwnerPartitionKey(owner)),
      );
      const parsedItems = rawRecords
        .map(deserializeDraftRecord)
        .filter((r): r is IStoredDraftRecord => r !== null);

      const entries: DurableComposerRecoveryEntry[] = [];
      let hadAlterations = false;
      let activeCount = parsedItems.filter(
        (rec) =>
          DraftLifecycleEntityCoordinator.hasSubstantiveContent(rec) &&
          !DraftLifecycleEntityCoordinator.isUnmigratedLegacyEntity(rec),
      ).length;

      for (const record of parsedItems) {
        if (!DraftLifecycleEntityCoordinator.isUnmigratedLegacyEntity(record)) {
          continue;
        }

        if (record.gatewayOwner !== owner.gatewayOwner || record.recoveryScope !== owner.recoveryScope) {
          throw new Error("Composer recovery owner mismatch");
        }

        const parsedScope = extractScopeFromKey(record.scopeKey);
        const isIdentifiable = parsedScope && !["global", "main"].includes(parsedScope.sessionKey);
        const mappedTargetScope = {
          ...owner,
          scopeKey: `${V3_CHAT_SCOPE_TOKEN}${parsedScope ? encodeOutboxScopeKey(parsedScope) : record.scopeKey}`,
        };

        const targetDestination = isIdentifiable
          ? await awaitIdbRequest(store.get(DraftLifecycleEntityCoordinator.createPrimaryStoreKey(mappedTargetScope)))
          : undefined;
        const retiredEntry = deserializeDraftRecord(targetDestination);

        if (
          isIdentifiable &&
          retiredEntry &&
          !DraftLifecycleEntityCoordinator.hasSubstantiveContent(retiredEntry) &&
          retiredEntry.revision > record.revision
        ) {
          store.put(DraftLifecycleEntityCoordinator.generateTombstoneRecord(record, Date.now()));
        } else if (isIdentifiable && activeCount < RETENTION_QUOTA_PER_OWNER && targetDestination === undefined) {
          store.put({
            ...record,
            key: DraftLifecycleEntityCoordinator.createPrimaryStoreKey(mappedTargetScope),
            scopeKey: mappedTargetScope.scopeKey,
            updatedAt: Date.now(),
          });
          activeCount++;
          store.put(DraftLifecycleEntityCoordinator.generateTombstoneRecord(record, Date.now()));
          hadAlterations = true;
        } else {
          entries.push({
            owner: { gatewayOwner: record.gatewayOwner, recoveryScope: record.recoveryScope },
            scopeKey: record.scopeKey,
            revision: record.revision,
            writeId: record.writeId,
            updatedAt: record.updatedAt,
            text: record.text,
            ...(record.goalMode ? { goalMode: record.goalMode } : {}),
            ...(record.replyTarget ? { replyTarget: record.replyTarget } : {}),
            attachmentNames: record.attachments.map((a) => a.fileName ?? a.mimeType),
          });
        }
      }

      await awaitIdbTransaction(store.transaction);
      if (hadAlterations) {
        broadcastDraftStoreMutation();
      }
      return { status: "ready", entries };
    }, true);
  }

  static async discardRecovery(
    owner: Pick<IDomainDraftScope, "gatewayOwner" | "recoveryScope">,
    source: DurableComposerRecoveryEntry,
    isCurrentGuard: () => boolean,
  ): Promise<{ status: "discarded" | "conflict" | "storage-failed" }> {
    try {
      if (
        !isCurrentGuard() ||
        source.owner.gatewayOwner !== owner.gatewayOwner ||
        source.owner.recoveryScope !== owner.recoveryScope
      ) {
        return { status: "conflict" };
      }
    } catch {
      return { status: "storage-failed" };
    }

    return performIdbStoreTransaction(async (store) => {
      const scope = { ...owner, scopeKey: source.scopeKey };
      const originalRecord = deserializeDraftRecord(
        await awaitIdbRequest(store.get(DraftLifecycleEntityCoordinator.createPrimaryStoreKey(scope))),
      );

      if (
        !originalRecord ||
        !DraftLifecycleEntityCoordinator.isUnmigratedLegacyEntity(originalRecord) ||
        originalRecord.gatewayOwner !== owner.gatewayOwner ||
        originalRecord.recoveryScope !== owner.recoveryScope ||
        originalRecord.scopeKey !== source.scopeKey ||
        originalRecord.key !== DraftLifecycleEntityCoordinator.createPrimaryStoreKey(scope) ||
        originalRecord.ownerKey !== DraftLifecycleEntityCoordinator.createOwnerPartitionKey(owner) ||
        originalRecord.revision !== source.revision ||
        originalRecord.writeId !== source.writeId ||
        !isCurrentGuard()
      ) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      store.put(DraftLifecycleEntityCoordinator.generateTombstoneRecord(originalRecord, Date.now()));
      await awaitIdbTransaction(store.transaction);
      broadcastDraftStoreMutation();
      return { status: "discarded" };
    }, true);
  }

  static async restoreRecovery(
    destination: IDomainDraftScope,
    source: DurableComposerRecoveryEntry,
    expectedRev: number,
    expectedWId: string | undefined,
    isCurrentGuard: () => boolean,
    minimumRev: number,
  ): Promise<DurableComposerDraftWriteResult> {
    return performIdbStoreTransaction(async (store) => {
      const orig = deserializeDraftRecord(
        await awaitIdbRequest(
          store.get(
            DraftLifecycleEntityCoordinator.createPrimaryStoreKey({ ...destination, scopeKey: source.scopeKey }),
          ),
        ),
      );
      const curr = deserializeDraftRecord(
        await awaitIdbRequest(store.get(DraftLifecycleEntityCoordinator.createPrimaryStoreKey(destination))),
      );

      if (
        !isCurrentGuard() ||
        !orig ||
        !DraftLifecycleEntityCoordinator.isUnmigratedLegacyEntity(orig) ||
        orig.gatewayOwner !== destination.gatewayOwner ||
        orig.recoveryScope !== destination.recoveryScope ||
        orig.revision !== source.revision ||
        orig.writeId !== source.writeId ||
        (curr?.revision ?? 0) !== expectedRev ||
        curr?.writeId !== expectedWId ||
        (curr && DraftLifecycleEntityCoordinator.hasSubstantiveContent(curr))
      ) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      const nextRev = DraftLifecycleEntityCoordinator.mintNextRevisionNumber(
        Math.max(minimumRev, orig.revision, curr?.revision ?? 0),
      );

      store.put({
        ...orig,
        key: DraftLifecycleEntityCoordinator.createPrimaryStoreKey(destination),
        scopeKey: destination.scopeKey,
        revision: nextRev,
        writeId: `recovered:${nextRev}`,
        updatedAt: Date.now(),
      });
      store.put(DraftLifecycleEntityCoordinator.generateTombstoneRecord(orig, Date.now()));
      await awaitIdbTransaction(store.transaction);
      broadcastDraftStoreMutation();

      return { status: "persisted", revision: nextRev };
    }, true);
  }
}

export const listDurableChatDraftPresence = DurableDraftDomainService.queryActivePresence.bind(DurableDraftDomainService);
export const prepareDurableComposerRecovery = DurableDraftDomainService.prepareRecovery.bind(DurableDraftDomainService);
export const discardDurableComposerRecovery = DurableDraftDomainService.discardRecovery.bind(DurableDraftDomainService);
export const restoreDurableComposerRecovery = DurableDraftDomainService.restoreRecovery.bind(DurableDraftDomainService);
export const readDurableComposerDraft = DurableDraftDomainService.retrieveDraft.bind(DurableDraftDomainService);
export const writeDurableComposerDraft = DurableDraftDomainService.commitDraft.bind(DurableDraftDomainService);
export const retireDurableComposerDraft = DurableDraftDomainService.retireSingleDraft.bind(DurableDraftDomainService);
export const retireDurableComposerDrafts = DurableDraftDomainService.retireBatch.bind(DurableDraftDomainService);
