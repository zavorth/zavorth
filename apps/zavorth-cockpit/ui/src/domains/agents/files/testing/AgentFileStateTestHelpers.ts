import type { AgentFilesState } from "../AgentFilesContracts.ts";

type EditorEntry = AgentFilesState["agentFileEditors"][string];
type FileStateSubset = Pick<AgentFilesState, "agentFileEditors">;

export function createAgentFileEditors(fieldDefinitions: {
  content?: Record<string, string>;
  draft?: Record<string, string>;
}): AgentFilesState["agentFileEditors"] {
  const editorCollection: AgentFilesState["agentFileEditors"] = {};
  for (const fieldName of ["content", "draft"] as const) {
    for (const [docName, textValue] of Object.entries(fieldDefinitions[fieldName] ?? {})) {
      editorCollection[docName] = { ...editorCollection[docName], [fieldName]: textValue };
    }
  }
  return editorCollection;
}

export function setAgentFileValues<FieldKey extends "content" | "draft" | "version">(
  stateSubset: FileStateSubset,
  targetField: FieldKey,
  valuesMap: Record<string, EditorEntry[FieldKey]>,
): void {
  const aggregatedDocNames = new Set([
    ...Object.keys(stateSubset.agentFileEditors),
    ...Object.keys(valuesMap),
  ]);
  stateSubset.agentFileEditors = Object.fromEntries(
    [...aggregatedDocNames].map((docName) => {
      const editorRecord = { ...stateSubset.agentFileEditors[docName] };
      delete editorRecord[targetField];
      if (Object.hasOwn(valuesMap, docName)) {
        editorRecord[targetField] = valuesMap[docName];
      }
      return [docName, editorRecord];
    }),
  );
}

export function agentFileValues(
  stateSubset: FileStateSubset,
  targetField: "content" | "draft",
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(stateSubset.agentFileEditors).flatMap(([docName, editorRecord]) =>
      editorRecord[targetField] === undefined ? [] : [[docName, editorRecord[targetField]]],
    ),
  );
}
