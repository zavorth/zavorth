import {
  SESSION_ROW_DELTA_MAX_ENTRIES,
  sessionRowIdentity,
} from "@zavorth/gateway-protocol/session-row-deltas";
import { asNullableRecord } from "@zavorth/normalization-core/record-coerce";

export type RetainedRowBaseline = {
  version: number;
  row: Record<string, unknown>;
};

export type SessionRowEventEnvelope = {
  event: string;
  payload?: unknown;
};

class SovereignRowTransaction {
  private readonly deltaChanges = new Map<string, RetainedRowBaseline | undefined>();
  private readonly touchedBaselines = new Map<string, RetainedRowBaseline>();
  private readonly baselineKeyIterator: IterableIterator<string>;
  private trackedEntryCount: number;

  constructor(private readonly persistentStore: Map<string, RetainedRowBaseline>) {
    this.baselineKeyIterator = persistentStore.keys();
    this.trackedEntryCount = persistentStore.size;
  }

  public get(targetIdentity: string): RetainedRowBaseline | undefined {
    return this.deltaChanges.has(targetIdentity)
      ? this.deltaChanges.get(targetIdentity)
      : this.persistentStore.get(targetIdentity);
  }

  public set(targetIdentity: string, rowValue: RetainedRowBaseline | undefined): void {
    if (this.get(targetIdentity)) {
      this.trackedEntryCount--;
    }
    this.deltaChanges.set(targetIdentity, rowValue);
    this.touchedBaselines.delete(targetIdentity);

    if (rowValue) {
      this.trackedEntryCount++;
      this.touchedBaselines.set(targetIdentity, rowValue);
    }

    while (this.trackedEntryCount > SESSION_ROW_DELTA_MAX_ENTRIES) {
      let candidateKey = this.baselineKeyIterator.next();
      while (!candidateKey.done && this.deltaChanges.has(candidateKey.value)) {
        candidateKey = this.baselineKeyIterator.next();
      }
      const evictKey = candidateKey.done
        ? this.touchedBaselines.keys().next().value
        : candidateKey.value;

      if (evictKey === undefined) {
        break;
      }
      this.deltaChanges.set(evictKey, undefined);
      this.touchedBaselines.delete(evictKey);
      this.trackedEntryCount--;
    }
  }

  public commit(): void {
    for (const evictedIdentity of this.deltaChanges.keys()) {
      this.persistentStore.delete(evictedIdentity);
    }
    for (const [activeIdentity, persistedRow] of this.touchedBaselines) {
      this.persistentStore.set(activeIdentity, persistedRow);
    }
  }
}

function isValidVersionInteger(versionCandidate: unknown): versionCandidate is number {
  return typeof versionCandidate === "number" && Number.isSafeInteger(versionCandidate) && versionCandidate > 0;
}

function decodeWireRowDelta(encodedValue: unknown, rowTx: SovereignRowTransaction): unknown {
  const wireRecord = asNullableRecord(encodedValue);
  if (
    !wireRecord ||
    !("full" in wireRecord || "base" in wireRecord || "set" in wireRecord || "remove" in wireRecord || "retain" in wireRecord)
  ) {
    return encodedValue;
  }

  if (
    typeof wireRecord.key !== "string" ||
    (wireRecord.agentId !== undefined && typeof wireRecord.agentId !== "string") ||
    !isValidVersionInteger(wireRecord.version)
  ) {
    throw new Error("invalid session row");
  }

  const rowIdentityKey = sessionRowIdentity(wireRecord.key, wireRecord.agentId);
  let resolvedRowData: Record<string, unknown>;

  if ("full" in wireRecord) {
    const fullPayload = asNullableRecord(wireRecord.full);
    if (
      !fullPayload ||
      fullPayload.key !== wireRecord.key ||
      fullPayload.agentId !== wireRecord.agentId ||
      (wireRecord.retain !== undefined && wireRecord.retain !== false) ||
      "base" in wireRecord ||
      "set" in wireRecord ||
      "remove" in wireRecord
    ) {
      throw new Error("invalid session row");
    }
    resolvedRowData = fullPayload;
  } else {
    const precedingRow = rowTx.get(rowIdentityKey);
    const updatedFields = asNullableRecord(wireRecord.set);

    if (
      !isValidVersionInteger(wireRecord.base) ||
      wireRecord.version <= wireRecord.base ||
      !precedingRow ||
      precedingRow.version !== wireRecord.base ||
      !updatedFields ||
      !Array.isArray(wireRecord.remove) ||
      wireRecord.remove.some(
        (field) =>
          typeof field !== "string" ||
          field === "key" ||
          field === "agentId" ||
          Object.hasOwn(updatedFields, field),
      ) ||
      (Object.hasOwn(updatedFields, "key") && updatedFields.key !== wireRecord.key) ||
      (Object.hasOwn(updatedFields, "agentId") && updatedFields.agentId !== wireRecord.agentId) ||
      "retain" in wireRecord
    ) {
      throw new Error("invalid session row");
    }

    resolvedRowData = { ...precedingRow.row, ...updatedFields };
    for (const fieldToRemove of wireRecord.remove) {
      delete resolvedRowData[fieldToRemove];
    }
  }

  rowTx.set(
    rowIdentityKey,
    wireRecord.retain === false ? undefined : { version: wireRecord.version, row: resolvedRowData },
  );
  return resolvedRowData;
}

export class GatewaySessionRowEvents {
  private readonly rowBaselines = new Map<string, RetainedRowBaseline>();

  public clear(): void {
    this.rowBaselines.clear();
  }

  public project<TEvent extends SessionRowEventEnvelope>(incomingEvent: TEvent): {
    event: TEvent;
    missingBaseline: boolean;
  } {
    if (incomingEvent.event !== "sessions.changed" && incomingEvent.event !== "session.message") {
      return { event: incomingEvent, missingBaseline: false };
    }

    const eventPayload = asNullableRecord(incomingEvent.payload);
    if (!eventPayload) {
      return { event: incomingEvent, missingBaseline: false };
    }

    const transactionInstance = new SovereignRowTransaction(this.rowBaselines);

    try {
      const decodedSessionRow = decodeWireRowDelta(eventPayload.session, transactionInstance);
      const rawAncestors = eventPayload.ancestorSessions;
      const decodedAncestorSessions = Array.isArray(rawAncestors)
        ? rawAncestors.map((ancestorRow) => decodeWireRowDelta(ancestorRow, transactionInstance))
        : rawAncestors;

      let transformedEnvelope = eventPayload;

      if (Array.isArray(decodedAncestorSessions) && Array.isArray(eventPayload.ancestorSessionRefs)) {
        const unresolvedReferences: unknown[] = [];

        for (const candidateRef of eventPayload.ancestorSessionRefs) {
          const parsedReference = asNullableRecord(candidateRef);
          const cachedSession =
            parsedReference &&
            typeof parsedReference.key === "string" &&
            (parsedReference.agentId === undefined || typeof parsedReference.agentId === "string")
              ? transactionInstance.get(sessionRowIdentity(parsedReference.key, parsedReference.agentId))?.row
              : undefined;

          if (
            !parsedReference ||
            !cachedSession ||
            (parsedReference.sessionId !== undefined && typeof parsedReference.sessionId !== "string") ||
            parsedReference.sessionId !== cachedSession.sessionId ||
            typeof parsedReference.revision !== "string" ||
            parsedReference.revision !== cachedSession.ancestorRevision ||
            typeof parsedReference.snapshotAt !== "number" ||
            !Number.isFinite(parsedReference.snapshotAt)
          ) {
            unresolvedReferences.push(candidateRef);
            continue;
          }

          decodedAncestorSessions.push({ ...cachedSession, snapshotAt: parsedReference.snapshotAt });
        }

        if (unresolvedReferences.length !== eventPayload.ancestorSessionRefs.length) {
          transformedEnvelope = { ...eventPayload };
          if (unresolvedReferences.length) {
            transformedEnvelope.ancestorSessionRefs = unresolvedReferences;
          } else {
            delete transformedEnvelope.ancestorSessionRefs;
          }
        }
      }

      if (Object.hasOwn(eventPayload, "sessionFieldRefs")) {
        const primaryRowRecord = asNullableRecord(decodedSessionRow);
        if (!primaryRowRecord || !Array.isArray(eventPayload.sessionFieldRefs)) {
          throw new Error("invalid session row");
        }
        const sortedFieldKeys = Object.keys(primaryRowRecord).toSorted();
        const rehydratedAttributes: Record<string, unknown> = Object.create(null);

        for (const fieldIndex of eventPayload.sessionFieldRefs) {
          const targetFieldName = sortedFieldKeys[fieldIndex];
          if (
            !Number.isInteger(fieldIndex) ||
            targetFieldName === undefined ||
            Object.hasOwn(eventPayload, targetFieldName)
          ) {
            throw new Error("invalid session row");
          }
          rehydratedAttributes[targetFieldName] = primaryRowRecord[targetFieldName];
        }

        transformedEnvelope = { ...transformedEnvelope, ...rehydratedAttributes };
        delete transformedEnvelope.sessionFieldRefs;
      }

      transactionInstance.commit();

      const hasStructuralModifications =
        decodedSessionRow !== eventPayload.session ||
        decodedAncestorSessions !== rawAncestors ||
        transformedEnvelope !== eventPayload;

      return {
        event: hasStructuralModifications
          ? {
              ...incomingEvent,
              payload: {
                ...transformedEnvelope,
                ...(Object.hasOwn(eventPayload, "session") ? { session: decodedSessionRow } : {}),
                ...(Object.hasOwn(eventPayload, "ancestorSessions") ? { ancestorSessions: decodedAncestorSessions } : {}),
              },
            }
          : incomingEvent,
        missingBaseline: false,
      };
    } catch {
      return { event: incomingEvent, missingBaseline: true };
    }
  }
}
