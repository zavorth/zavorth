import { isRecord } from "@zavorth/normalization-core/record-coerce";
import {
  createSqliteWorkerOperationAdmission,
  type SqliteWorkerOperationAdmission,
} from "../infra/sqlite-worker-operation-admission.js";
import { executeExistingZavorthStateRead } from "../state/zavorth-state-db-readonly.js";
import type { ZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.types.js";
import { runZavorthStateWorkerOperation } from "../state/zavorth-state-worker-store.js";
import { getMentionStoreHeadAdmission, type MentionStoreSnapshot } from "./mention-inbox-store.js";
import type { MentionMutation, MentionMutationResult } from "./mention-inbox.worker-contract.js";

export async function readMentionSnapshot(
  context: ZavorthStateWorkerContext,
  revision: number,
): Promise<MentionStoreSnapshot | undefined> {
  context.admission.assertCurrent();
  if (
    revision >= 0 &&
    getMentionStoreHeadAdmission(context.admission.databasePath)?.revision === revision
  ) {
    return undefined;
  }
  const reply = await executeExistingZavorthStateRead(
    { path: context.admission.databasePath, env: context.environment },
    { type: "mentions.snapshot", input: revision },
    { context, current: true },
  );
  context.admission.assertCurrent();
  if (!reply) {
    return revision === 0 ? undefined : { head: { revision: 0, nextSequence: 0 }, sources: [] };
  }
  return reply.snapshot;
}

export async function commitMentionChanges(
  context: ZavorthStateWorkerContext,
  input: MentionMutation,
  assertCurrent: () => void,
): Promise<MentionMutationResult> {
  const captured = structuredClone(input);
  let admission: SqliteWorkerOperationAdmission | undefined;
  try {
    return await runZavorthStateWorkerOperation(
      context,
      (scope) => scope.execute({ type: "mentions.mutate", input: captured }),
      {
        assertCurrent,
        createAdmission: () => {
          admission = createSqliteWorkerOperationAdmission((_request, grant) => {
            context.admission.assertCurrent();
            assertCurrent();
            grant();
          });
          return { admission, nativeLocations: [context.admission.databasePath] };
        },
      },
    );
  } catch (error) {
    // A lost ordinary reply cannot undo its native commit or justify replaying the mutation.
    const facts = admission?.committed?.facts;
    if (
      isRecord(facts) &&
      facts.kind === "committed" &&
      isRecord(facts.head) &&
      facts.head.revision === captured.expectedHead.revision + (captured.changes.length ? 1 : 0) &&
      facts.head.nextSequence === captured.nextSequence
    ) {
      return {
        kind: "committed",
        head: { revision: facts.head.revision, nextSequence: facts.head.nextSequence },
      };
    }
    throw error;
  }
}
