import { listen } from "../reactive/listener.ts";
import type {
  ChatGoalDraftMode,
  ChatReplyTarget,
  DurableChatDraftPresence,
  DurableComposerDraft,
  DurableComposerDraftScope,
} from "./chat-types.ts";
import { notifyDurableComposerDraftChanges } from "./composer-draft-changes.ts";
import { parseStoredDraft, type StoredDurableComposerDraft } from "./composer-draft-store-codec.ts";
import {
  openControlUiDatabase,
  requestResult,
  transactionComplete,
} from "./control-ui-database.runtime.ts";
import { parseStoredChatOutboxScope, storedChatOutboxScopeKey } from "./outbox-store.ts";

export type {
  DurableChatDraftPresence,
  DurableComposerDraft,
  DurableComposerDraftScope,
  DurableDraftModelSelection,
  DurableQuestionDraft,
} from "./chat-types.ts";

export { subscribeDurableComposerDraftChanges } from "./composer-draft-changes.ts";

const IDB_STORE_NAME = "composerDrafts";
const IDB_OWNER_INDEX = "ownerKey";
const SCOPE_CHAT_V3_PREFIX = "chat:v3:";
const TIME_TO_LIVE_MS = 7 * 24 * 60 * 60 * 1_000;
const MAX_CONCURRENT_OWNER_DRAFTS = 20;
const MAX_TOTAL_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export type ReadDurableComposerDraft = DurableComposerDraft & { writeId: string };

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
  owner: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">;
  scopeKey: string;
  revision: number;
  writeId: string;
  updatedAt: number;
  text: string;
  goalMode?: ChatGoalDraftMode;
  replyTarget?: ChatReplyTarget;
  attachmentNames: string[];
}

let activeFenceRevision = 0;
let memoizedActiveDatabase: IDBDatabase | null = null;

async function acquireDraftDatabase(): Promise<IDBDatabase> {
  const db = await openControlUiDatabase();
  if (memoizedActiveDatabase !== db) {
    memoizedActiveDatabase = db;
    globalThis.setTimeout(() => void SovereignDurableComposerDraftEngine.sweepExpiredEntries(db).catch(() => undefined), 0);
  }
  return db;
}

async function executeInDraftContext<const T extends { status: string }>(
  task: (store: IDBObjectStore) => Promise<T>,
  abortOnException = false,
): Promise<T | { status: "storage-failed" }> {
  let activeTx: IDBTransaction | undefined;
  try {
    const db = await acquireDraftDatabase();
    activeTx = db.transaction(IDB_STORE_NAME, "readwrite");
    return await task(activeTx.objectStore(IDB_STORE_NAME));
  } catch {
    if (abortOnException) {
      try {
        activeTx?.abort();
      } catch {
        // Silently tolerate settled transaction aborts
      }
    }
    return { status: "storage-failed" };
  }
}

/**
 * SovereignDurableComposerDraftEngine coordinates all IndexedDB lifecycle operations,
 * cryptographic fence revisions, draft pruning, and legacy recovery for chat input composers.
 */
export class SovereignDurableComposerDraftEngine {
  static computeOwnerKey(scope: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">): string {
    return JSON.stringify([scope.gatewayOwner, scope.recoveryScope]);
  }

  static computeRecordKey(scope: DurableComposerDraftScope): string {
    return JSON.stringify([scope.gatewayOwner, scope.recoveryScope, scope.scopeKey]);
  }

  static allocateNextFence(baseline: number): number {
    const revision = Math.max(Date.now(), baseline + 1, activeFenceRevision + 1);
    activeFenceRevision = revision;
    return revision;
  }

  static isDraftNonEmpty(record: StoredDurableComposerDraft): boolean {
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

  static createTombstone(record: StoredDurableComposerDraft, timestamp: number): StoredDurableComposerDraft {
    const revision = this.allocateNextFence(record.revision);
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

  static checkExpiration(
    record: StoredDurableComposerDraft,
    timestamp: number,
  ): StoredDurableComposerDraft | null | undefined {
    if (this.isLegacyStructure(record) || record.updatedAt > timestamp - TIME_TO_LIVE_MS) {
      return undefined;
    }
    return this.isDraftNonEmpty(record) ? this.createTombstone(record, timestamp) : null;
  }

  static isLegacyStructure(record: StoredDurableComposerDraft): boolean {
    return (
      !record.scopeKey.startsWith(SCOPE_CHAT_V3_PREFIX) &&
      !record.scopeKey.startsWith("questions:v1:") &&
      !record.scopeKey.startsWith("comments:v1:") &&
      record.scopeKey.includes("\u0000agent:") &&
      this.isDraftNonEmpty(record)
    );
  }

  static async sweepExpiredEntries(database: IDBDatabase): Promise<void> {
    const tx = database.transaction(IDB_STORE_NAME, "readwrite");
    const store = tx.objectStore(IDB_STORE_NAME);
    const now = Date.now();
    const cursorReq = store.openCursor();
    let hasAlteredState = false;

    listen(cursorReq, "success", () => {
      try {
        const cursor = cursorReq.result;
        if (!cursor) {
          return;
        }
        const record = parseStoredDraft(cursor.value);
        const expirationStatus = record ? this.checkExpiration(record, now) : undefined;

        if (expirationStatus === null) {
          cursor.delete();
          hasAlteredState = true;
        } else if (expirationStatus) {
          cursor.update(expirationStatus);
          hasAlteredState = true;
        }
        cursor.continue();
      } catch {
        tx.abort();
      }
    });

    await transactionComplete(tx);
    if (hasAlteredState) {
      notifyDurableComposerDraftChanges();
    }
  }

  static async pruneSurplusOwnerDrafts(
    store: IDBObjectStore,
    ownerHash: string,
    timestamp: number,
  ): Promise<void> {
    const rawItems: unknown[] = await requestResult(store.index(IDB_OWNER_INDEX).getAll(ownerHash));
    const validRecords = rawItems.map(parseStoredDraft).filter((r): r is StoredDurableComposerDraft => r !== null);
    const activeEntries: StoredDurableComposerDraft[] = [];

    for (const item of validRecords) {
      const expirationState = this.checkExpiration(item, timestamp);
      if (expirationState === null) {
        store.delete(item.key);
        continue;
      }
      if (expirationState) {
        store.put(expirationState);
        continue;
      }
      if (this.isDraftNonEmpty(item) && !this.isLegacyStructure(item)) {
        activeEntries.push(item);
      }
    }

    activeEntries.sort((a, b) => b.updatedAt - a.updatedAt);
    for (const excessiveDraft of activeEntries.slice(MAX_CONCURRENT_OWNER_DRAFTS)) {
      store.put(this.createTombstone(excessiveDraft, timestamp));
    }
  }

  static async inspectDraftPresence(
    ownerScope: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">,
  ): Promise<
    | { status: "ready"; presence: ReadonlyMap<string, DurableChatDraftPresence> }
    | { status: "storage-failed" }
  > {
    try {
      const db = await openControlUiDatabase();
      const tx = db.transaction(IDB_STORE_NAME, "readonly");
      const store = tx.objectStore(IDB_STORE_NAME);
      const queryResults: unknown[] = await requestResult(
        store.index(IDB_OWNER_INDEX).getAll(this.computeOwnerKey(ownerScope)),
      );
      const presenceCatalog = new Map<string, DurableChatDraftPresence>();

      for (const raw of queryResults) {
        const item = parseStoredDraft(raw);
        if (
          !item ||
          item.gatewayOwner !== ownerScope.gatewayOwner ||
          item.recoveryScope !== ownerScope.recoveryScope ||
          !item.scopeKey.startsWith(SCOPE_CHAT_V3_PREFIX)
        ) {
          continue;
        }

        const normalizedKey = item.scopeKey.slice(SCOPE_CHAT_V3_PREFIX.length);
        const isFresh = item.updatedAt > Date.now() - TIME_TO_LIVE_MS;

        presenceCatalog.set(
          normalizedKey,
          isFresh
            ? { revision: item.revision, active: this.isDraftNonEmpty(item) }
            : { revision: Number.MAX_SAFE_INTEGER, active: false },
        );
      }

      await transactionComplete(tx);
      return { status: "ready", presence: presenceCatalog };
    } catch {
      return { status: "storage-failed" };
    }
  }

  static async loadDraft(scope: DurableComposerDraftScope): Promise<DurableComposerDraftReadResult> {
    return executeInDraftContext(async (store) => {
      const primaryKey = this.computeRecordKey(scope);
      const rawPayload = await requestResult(store.get(primaryKey));
      const parsedRecord = parseStoredDraft(rawPayload);
      const now = Date.now();

      if (
        parsedRecord &&
        (parsedRecord.gatewayOwner !== scope.gatewayOwner ||
          parsedRecord.recoveryScope !== scope.recoveryScope ||
          parsedRecord.scopeKey !== scope.scopeKey)
      ) {
        store.transaction.abort();
        return { status: "storage-failed" };
      }

      const expiration = parsedRecord ? this.checkExpiration(parsedRecord, now) : undefined;
      const activeRecord = expiration === undefined ? parsedRecord : expiration;

      if (expiration === null || (!parsedRecord && rawPayload !== undefined)) {
        store.delete(parsedRecord?.key ?? primaryKey);
      } else if (expiration) {
        store.put(expiration);
      }

      await transactionComplete(store.transaction);
      if (expiration !== undefined) {
        notifyDurableComposerDraftChanges();
      }

      if (!activeRecord || !this.isDraftNonEmpty(activeRecord)) {
        return {
          status: "not-found",
          ...(activeRecord ? { revision: activeRecord.revision, writeId: activeRecord.writeId } : {}),
        };
      }

      return {
        status: "found",
        draft: {
          revision: activeRecord.revision,
          writeId: activeRecord.writeId,
          text: activeRecord.text,
          ...(activeRecord.mentions?.length ? { mentions: activeRecord.mentions } : {}),
          ...(activeRecord.goalMode ? { goalMode: activeRecord.goalMode } : {}),
          ...(activeRecord.replyTarget ? { replyTarget: activeRecord.replyTarget } : {}),
          ...(activeRecord.modelSelection ? { modelSelection: activeRecord.modelSelection } : {}),
          ...(activeRecord.permissionMode ? { permissionMode: activeRecord.permissionMode } : {}),
          attachments: activeRecord.attachments,
          ...(activeRecord.questionDrafts?.length ? { questionDrafts: activeRecord.questionDrafts } : {}),
          ...(activeRecord.selectionAnnotations?.length
            ? { selectionAnnotations: activeRecord.selectionAnnotations }
            : {}),
        },
      };
    });
  }

  static async persistDraft(
    scope: DurableComposerDraftScope,
    content: DurableComposerDraft,
    concurrencySpec: {
      expectedRevision: number;
      expectedWriteId?: string;
      expectedWriteIds?: readonly string[];
      writeId: string;
    },
  ): Promise<DurableComposerDraftWriteResult> {
    const aggregateBlobSize = content.attachments.reduce((sum, item) => sum + item.blob.size, 0);

    if (aggregateBlobSize > MAX_TOTAL_ATTACHMENT_BYTES) {
      const strippedFallback = await this.persistDraft(
        scope,
        { ...content, attachments: [] },
        concurrencySpec,
      );

      return strippedFallback.status === "persisted"
        ? {
            status: "payload-too-large",
            revision: strippedFallback.revision,
            writeId: strippedFallback.writeId,
          }
        : strippedFallback;
    }

    return executeInDraftContext(async (store) => {
      const recordIdentifier = this.computeRecordKey(scope);
      const existing = parseStoredDraft(await requestResult(store.get(recordIdentifier)));

      if (existing?.revision === content.revision) {
        store.transaction.abort();
        return existing.writeId === concurrencySpec.writeId
          ? { status: "persisted", revision: existing.revision, writeId: existing.writeId }
          : { status: "conflict" };
      }

      const matchesExpectedRevision = existing
        ? (existing.revision === concurrencySpec.expectedRevision &&
            (concurrencySpec.expectedWriteId === undefined ||
              existing.writeId === concurrencySpec.expectedWriteId)) ||
          concurrencySpec.expectedWriteIds?.includes(existing.writeId) === true
        : concurrencySpec.expectedRevision === 0 && concurrencySpec.expectedWriteId === undefined;

      if (!matchesExpectedRevision || (existing?.revision ?? 0) > content.revision) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      const now = Date.now();
      const updatedModel: StoredDurableComposerDraft = {
        key: recordIdentifier,
        ownerKey: this.computeOwnerKey(scope),
        gatewayOwner: scope.gatewayOwner,
        recoveryScope: scope.recoveryScope,
        scopeKey: scope.scopeKey,
        revision: content.revision,
        text: content.text,
        ...(content.mentions?.length ? { mentions: content.mentions } : {}),
        ...(content.goalMode ? { goalMode: content.goalMode } : {}),
        ...(content.replyTarget ? { replyTarget: content.replyTarget } : {}),
        ...(content.modelSelection ? { modelSelection: content.modelSelection } : {}),
        ...(content.permissionMode ? { permissionMode: content.permissionMode } : {}),
        attachments: content.attachments,
        ...(content.questionDrafts?.length ? { questionDrafts: content.questionDrafts } : {}),
        ...(content.selectionAnnotations?.length
          ? { selectionAnnotations: content.selectionAnnotations }
          : {}),
        updatedAt: now,
        writeId: concurrencySpec.writeId,
      };

      store.put(updatedModel);
      await this.pruneSurplusOwnerDrafts(store, updatedModel.ownerKey, now);
      await transactionComplete(store.transaction);
      notifyDurableComposerDraftChanges();

      return { status: "persisted", revision: content.revision, writeId: concurrencySpec.writeId };
    });
  }

  static async retireDraftInStore(
    store: IDBObjectStore,
    scope: DurableComposerDraftScope,
    minRevision: number,
    retireBeforeRev: number | undefined,
    timestamp: number,
  ): Promise<DurableComposerDraftWriteResult> {
    if (scope.scopeKey.startsWith(SCOPE_CHAT_V3_PREFIX)) {
      await this.retireDraftInStore(
        store,
        { ...scope, scopeKey: `questions:v1:${scope.scopeKey}` },
        minRevision,
        retireBeforeRev,
        timestamp,
      );
      await this.retireDraftInStore(
        store,
        { ...scope, scopeKey: `comments:v1:${scope.scopeKey}` },
        minRevision,
        retireBeforeRev,
        timestamp,
      );
    }

    const key = this.computeRecordKey(scope);
    const current = parseStoredDraft(await requestResult(store.get(key)));

    if (retireBeforeRev !== undefined && (current?.revision ?? 0) >= retireBeforeRev) {
      return { status: "conflict" };
    }

    const targetRevision = this.allocateNextFence(Math.max(minRevision, current?.revision ?? 0));
    const token = `retired:${targetRevision}`;

    store.put({
      key,
      ownerKey: this.computeOwnerKey(scope),
      gatewayOwner: scope.gatewayOwner,
      recoveryScope: scope.recoveryScope,
      scopeKey: scope.scopeKey,
      revision: targetRevision,
      text: "",
      attachments: [],
      questionDrafts: undefined,
      updatedAt: timestamp,
      writeId: token,
    } satisfies StoredDurableComposerDraft);

    return { status: "persisted", revision: targetRevision, writeId: token };
  }

  static async retireSingleDraft(
    scope: DurableComposerDraftScope,
    minRevision = 0,
    retireBeforeRev?: number,
  ): Promise<DurableComposerDraftWriteResult> {
    return executeInDraftContext(async (store) => {
      const now = Date.now();
      const opResult = await this.retireDraftInStore(store, scope, minRevision, retireBeforeRev, now);

      if (opResult.status === "conflict") {
        store.transaction.abort();
        return opResult;
      }

      await this.pruneSurplusOwnerDrafts(store, this.computeOwnerKey(scope), now);
      await transactionComplete(store.transaction);
      notifyDurableComposerDraftChanges();
      return opResult;
    });
  }

  static async retireDraftCollection(
    owner: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">,
    directives: readonly {
      scopeKey: string;
      minimumRevision: number;
      retireBeforeRevision: number;
    }[],
  ): Promise<"completed" | "storage-failed"> {
    const outcome = await executeInDraftContext(async (store) => {
      const now = Date.now();
      for (const item of directives) {
        await this.retireDraftInStore(
          store,
          { ...owner, scopeKey: item.scopeKey },
          item.minimumRevision,
          item.retireBeforeRevision,
          now,
        );
      }
      await this.pruneSurplusOwnerDrafts(store, this.computeOwnerKey(owner), now);
      await transactionComplete(store.transaction);
      notifyDurableComposerDraftChanges();
      return { status: "completed" };
    });

    return outcome.status;
  }

  static async prepareLegacyRecovery(
    owner: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">,
  ): Promise<
    { status: "ready"; entries: DurableComposerRecoveryEntry[] } | { status: "storage-failed" }
  > {
    return executeInDraftContext(async (store) => {
      const rawRecords: unknown[] = await requestResult(
        store.index(IDB_OWNER_INDEX).getAll(this.computeOwnerKey(owner)),
      );
      const parsedItems = rawRecords.map(parseStoredDraft).filter((r): r is StoredDurableComposerDraft => r !== null);
      const recoveredEntries: DurableComposerRecoveryEntry[] = [];
      let stateChanged = false;
      let activeTally = parsedItems.filter(
        (rec) => this.isDraftNonEmpty(rec) && !this.isLegacyStructure(rec),
      ).length;

      for (const record of parsedItems) {
        if (!this.isLegacyStructure(record)) {
          continue;
        }

        if (record.gatewayOwner !== owner.gatewayOwner || record.recoveryScope !== owner.recoveryScope) {
          throw new Error("Composer recovery owner mismatch");
        }

        const parsedScope = parseStoredChatOutboxScope(record.scopeKey);
        const isIdentifiable = parsedScope && !["global", "main"].includes(parsedScope.sessionKey);
        const resolvedScope = {
          ...owner,
          scopeKey: `${SCOPE_CHAT_V3_PREFIX}${parsedScope ? storedChatOutboxScopeKey(parsedScope) : record.scopeKey}`,
        };

        const targetDestination = isIdentifiable
          ? await requestResult(store.get(this.computeRecordKey(resolvedScope)))
          : undefined;
        const retiredEntry = parseStoredDraft(targetDestination);

        if (isIdentifiable && retiredEntry && !this.isDraftNonEmpty(retiredEntry) && retiredEntry.revision > record.revision) {
          store.put(this.createTombstone(record, Date.now()));
        } else if (isIdentifiable && activeTally < MAX_CONCURRENT_OWNER_DRAFTS && targetDestination === undefined) {
          store.put({
            ...record,
            key: this.computeRecordKey(resolvedScope),
            scopeKey: resolvedScope.scopeKey,
            updatedAt: Date.now(),
          });
          activeTally++;
          store.put(this.createTombstone(record, Date.now()));
          stateChanged = true;
        } else {
          recoveredEntries.push({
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

      await transactionComplete(store.transaction);
      if (stateChanged) {
        notifyDurableComposerDraftChanges();
      }
      return { status: "ready", entries: recoveredEntries };
    }, true);
  }

  static async discardLegacyEntry(
    owner: Pick<DurableComposerDraftScope, "gatewayOwner" | "recoveryScope">,
    source: DurableComposerRecoveryEntry,
    isCurrentFn: () => boolean,
  ): Promise<{ status: "discarded" | "conflict" | "storage-failed" }> {
    try {
      if (
        !isCurrentFn() ||
        source.owner.gatewayOwner !== owner.gatewayOwner ||
        source.owner.recoveryScope !== owner.recoveryScope
      ) {
        return { status: "conflict" };
      }
    } catch {
      return { status: "storage-failed" };
    }

    return executeInDraftContext(async (store) => {
      const scope = { ...owner, scopeKey: source.scopeKey };
      const originalRecord = parseStoredDraft(await requestResult(store.get(this.computeRecordKey(scope))));

      if (
        !originalRecord ||
        !this.isLegacyStructure(originalRecord) ||
        originalRecord.gatewayOwner !== owner.gatewayOwner ||
        originalRecord.recoveryScope !== owner.recoveryScope ||
        originalRecord.scopeKey !== source.scopeKey ||
        originalRecord.key !== this.computeRecordKey(scope) ||
        originalRecord.ownerKey !== this.computeOwnerKey(owner) ||
        originalRecord.revision !== source.revision ||
        originalRecord.writeId !== source.writeId ||
        !isCurrentFn()
      ) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      store.put(this.createTombstone(originalRecord, Date.now()));
      await transactionComplete(store.transaction);
      notifyDurableComposerDraftChanges();
      return { status: "discarded" };
    }, true);
  }

  static async restoreLegacyEntry(
    destination: DurableComposerDraftScope,
    source: DurableComposerRecoveryEntry,
    expectedRevision: number,
    expectedWriteId: string | undefined,
    isCurrentFn: () => boolean,
    minRevision: number,
  ): Promise<DurableComposerDraftWriteResult> {
    return executeInDraftContext(async (store) => {
      const original = parseStoredDraft(
        await requestResult(store.get(this.computeRecordKey({ ...destination, scopeKey: source.scopeKey }))),
      );
      const current = parseStoredDraft(await requestResult(store.get(this.computeRecordKey(destination))));

      if (
        !isCurrentFn() ||
        !original ||
        !this.isLegacyStructure(original) ||
        original.gatewayOwner !== destination.gatewayOwner ||
        original.recoveryScope !== destination.recoveryScope ||
        original.revision !== source.revision ||
        original.writeId !== source.writeId ||
        (current?.revision ?? 0) !== expectedRevision ||
        current?.writeId !== expectedWriteId ||
        (current && this.isDraftNonEmpty(current))
      ) {
        store.transaction.abort();
        return { status: "conflict" };
      }

      const revision = this.allocateNextFence(
        Math.max(minRevision, original.revision, current?.revision ?? 0),
      );

      store.put({
        ...original,
        key: this.computeRecordKey(destination),
        scopeKey: destination.scopeKey,
        revision,
        writeId: `recovered:${revision}`,
        updatedAt: Date.now(),
      });
      store.put(this.createTombstone(original, Date.now()));
      await transactionComplete(store.transaction);
      notifyDurableComposerDraftChanges();

      return { status: "persisted", revision };
    }, true);
  }
}

export const listDurableChatDraftPresence = SovereignDurableComposerDraftEngine.inspectDraftPresence.bind(SovereignDurableComposerDraftEngine);
export const prepareDurableComposerRecovery = SovereignDurableComposerDraftEngine.prepareLegacyRecovery.bind(SovereignDurableComposerDraftEngine);
export const discardDurableComposerRecovery = SovereignDurableComposerDraftEngine.discardLegacyEntry.bind(SovereignDurableComposerDraftEngine);
export const restoreDurableComposerRecovery = SovereignDurableComposerDraftEngine.restoreLegacyEntry.bind(SovereignDurableComposerDraftEngine);
export const readDurableComposerDraft = SovereignDurableComposerDraftEngine.loadDraft.bind(SovereignDurableComposerDraftEngine);
export const writeDurableComposerDraft = SovereignDurableComposerDraftEngine.persistDraft.bind(SovereignDurableComposerDraftEngine);
export const retireDurableComposerDraft = SovereignDurableComposerDraftEngine.retireSingleDraft.bind(SovereignDurableComposerDraftEngine);
export const retireDurableComposerDrafts = SovereignDurableComposerDraftEngine.retireDraftCollection.bind(SovereignDurableComposerDraftEngine);
