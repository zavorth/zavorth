import { isRecord } from "@zavorth/normalization-core/record-coerce";
import { GatewayRequestError } from "../../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type {
  AgentsFilesGetResult,
  AgentsFilesSetResult,
} from "../../../api/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import type {
  AgentFileEditor,
  AgentFileOperationDescriptor,
  AgentFileOutcome,
  AgentFilesState,
  AgentFilesViewState,
  AgentFileVersion,
  RetainedAgentFileDrafts,
} from "./AgentFilesContracts.ts";

export function hasAgentFileContent(
  stateModel: Pick<AgentFilesState, "agentFileEditors">,
  documentPath: string,
): boolean {
  const targetDescriptor = stateModel.agentFileEditors[documentPath];
  if (!targetDescriptor) {
    return false;
  }
  return Object.hasOwn(targetDescriptor, "content") || Object.hasOwn(targetDescriptor, "draft");
}

export function isAgentFileDirty(editorDescriptor: AgentFileEditor | undefined): boolean {
  if (!editorDescriptor || !Object.hasOwn(editorDescriptor, "draft")) {
    return false;
  }
  const contentAltered = editorDescriptor.draft !== editorDescriptor.content;
  const workspaceDiverged = editorDescriptor.workspace !== editorDescriptor.baseWorkspace;
  return contentAltered || workspaceDiverged;
}

export function retainAgentFileDrafts(
  stateModel: AgentFilesState & { agentFileActive: string | null },
): RetainedAgentFileDrafts | null {
  const uncommittedEntries = Object.entries(stateModel.agentFileEditors).filter(
    ([entryKey, descriptor]) =>
      isAgentFileDirty(descriptor) || stateModel.agentFileConflict === entryKey,
  );
  if (uncommittedEntries.length === 0) {
    return null;
  }
  return {
    editors: Object.fromEntries(
      uncommittedEntries.map(([key, { draft, version, workspace }]) => [
        key,
        { draft, version, workspace },
      ]),
    ),
    active: stateModel.agentFileActive,
    conflict: stateModel.agentFileConflict,
  };
}

export async function requestAgentFile(
  stateModel: AgentFilesState,
  targetAgentId: string,
  documentName: string,
  operationDescriptor: AgentFileOperationDescriptor,
): Promise<boolean> {
  const isWriteOperation = operationDescriptor.kind === "write";
  const busyPropertyKey = isWriteOperation ? "agentFileSaving" : "agentFilesLoading";
  const activeClient = stateModel.client;
  const agentsRoster = stateModel.agents;

  if (
    !activeClient ||
    !stateModel.connected ||
    stateModel[busyPropertyKey] ||
    (isWriteOperation && !hasAgentFileContent(stateModel, documentName))
  ) {
    return false;
  }

  if (
    operationDescriptor.kind === "read" &&
    !operationDescriptor.force &&
    Object.hasOwn(stateModel.agentFileEditors[documentName] ?? {}, "content")
  ) {
    return true;
  }

  const captureGeneration = stateModel.requestGeneration;
  const verifyConnectionSovereignty = () =>
    stateModel.client === activeClient &&
    stateModel.agents === agentsRoster &&
    stateModel.connected &&
    stateModel.requestGeneration === captureGeneration;

  const incrementRevisionToken = () => {
    const priorToken = stateModel.agentFileWriteRevisions.get(documentName) ?? 0;
    stateModel.agentFileWriteRevisions.set(documentName, priorToken + 1);
  };

  if (isWriteOperation) {
    incrementRevisionToken();
  }

  const activeRevisionMarker = stateModel.agentFileWriteRevisions.get(documentName);
  const verifyRequestFreshness = () =>
    verifyConnectionSovereignty() &&
    (isWriteOperation || stateModel.agentFileWriteRevisions.get(documentName) === activeRevisionMarker);

  const { version: targetVersion, workspace: targetWorkspace } =
    stateModel.agentFileEditors[documentName] ?? {};
  const requestedResolution =
    operationDescriptor.kind === "read" ? operationDescriptor.resolution : undefined;

  const taskDeferred = Promise.withResolvers<AgentFileOutcome>();
  stateModel.agentFileOutcome = taskDeferred.promise;
  if (!isWriteOperation) {
    stateModel.agentFileRead = taskDeferred.promise;
  }
  stateModel[busyPropertyKey] = true;

  try {
    const remoteResponse = await activeClient.request<
      AgentsFilesGetResult | AgentsFilesSetResult | null
    >(isWriteOperation ? "agents.files.set" : "agents.files.get", {
      agentId: targetAgentId,
      name: documentName,
      ...(isWriteOperation
        ? {
            content: operationDescriptor.content,
            ...(targetWorkspace ? { expectedWorkspace: targetWorkspace } : {}),
            ...(targetVersion &&
              ("hash" in targetVersion
                ? { expectedHash: targetVersion.hash }
                : { expectedMissing: true })),
          }
        : {}),
    });

    if (remoteResponse?.file && verifyRequestFreshness()) {
      const resolvedContent = isWriteOperation
        ? operationDescriptor.content
        : (remoteResponse.file.content ?? "");
      const existingEditorState = stateModel.agentFileEditors[documentName] ?? {};
      const calculatedVersion: AgentFileVersion | undefined = remoteResponse.file.missing
        ? { missing: true }
        : remoteResponse.file.hash
          ? { hash: remoteResponse.file.hash }
          : undefined;

      const shouldRebaseDraft =
        requestedResolution === "draft" ||
        !Object.hasOwn(existingEditorState, "draft") ||
        (existingEditorState.workspace === remoteResponse.workspace &&
          existingEditorState.draft === resolvedContent) ||
        (!isWriteOperation && !isAgentFileDirty(existingEditorState));

      const shouldRebaseVersion =
        isWriteOperation || requestedResolution !== undefined || shouldRebaseDraft;

      stateModel.agentFileEditors = {
        ...stateModel.agentFileEditors,
        [documentName]: {
          content: resolvedContent,
          baseWorkspace: remoteResponse.workspace,
          workspace: shouldRebaseVersion
            ? remoteResponse.workspace
            : existingEditorState.workspace,
          draft: shouldRebaseDraft ? resolvedContent : existingEditorState.draft,
          baseVersion: calculatedVersion,
          version: shouldRebaseVersion ? calculatedVersion : existingEditorState.version,
        },
      };

      if (shouldRebaseVersion && stateModel.agentFileConflict === documentName) {
        stateModel.agentFileConflict = null;
      }

      stateModel.agentFileOutcome = taskDeferred.promise;
      agentsRoster.recordFile(remoteResponse);
      taskDeferred.resolve({ result: true });
      return true;
    }
  } catch (caughtExecutionError) {
    if (verifyRequestFreshness()) {
      stateModel.agentFileOutcome = taskDeferred.promise;
      taskDeferred.resolve({ error: formatUiError(caughtExecutionError) });
      if (
        caughtExecutionError instanceof GatewayRequestError &&
        isRecord(caughtExecutionError.details) &&
        caughtExecutionError.details.type === "agent_file_conflict"
      ) {
        stateModel.agentFileConflict = documentName;
      }
    }
    return false;
  } finally {
    taskDeferred.resolve({ result: false });
    if (verifyConnectionSovereignty()) {
      if (isWriteOperation) {
        incrementRevisionToken();
      }
      stateModel[busyPropertyKey] = false;
    }
  }
  return false;
}

export function loadAgentFileContent(
  stateModel: AgentFilesState,
  targetAgentId: string,
  fileName: string,
  options?: { force?: boolean },
): Promise<boolean> {
  return requestAgentFile(stateModel, targetAgentId, fileName, {
    kind: "read",
    force: options?.force,
  });
}

export function resetAgentFile(stateModel: AgentFilesState, fileName: string): void {
  const targetDescriptor = stateModel.agentFileEditors[fileName];
  if (!targetDescriptor || !Object.hasOwn(targetDescriptor, "content")) {
    return;
  }
  stateModel.agentFileEditors = {
    ...stateModel.agentFileEditors,
    [fileName]: {
      ...targetDescriptor,
      draft: targetDescriptor.content ?? "",
      version: targetDescriptor.baseVersion,
      workspace: targetDescriptor.baseWorkspace,
    },
  };
  if (stateModel.agentFileConflict === fileName) {
    stateModel.agentFileConflict = null;
    stateModel.agentFileOutcome = null;
  }
}

export async function overwriteAgentFile(
  stateModel: AgentFilesState,
  targetAgentId: string,
  fileName: string,
  serializedContent: string,
): Promise<boolean> {
  const clientSnapshot = stateModel.client;
  const agentsSnapshot = stateModel.agents;
  const epochGeneration = stateModel.requestGeneration;
  const rebaseSucceeded = await requestAgentFile(stateModel, targetAgentId, fileName, {
    kind: "read",
    force: true,
    resolution: "hash",
  });

  if (
    !rebaseSucceeded ||
    !stateModel.connected ||
    stateModel.client !== clientSnapshot ||
    stateModel.agents !== agentsSnapshot ||
    stateModel.requestGeneration !== epochGeneration
  ) {
    return false;
  }

  return await requestAgentFile(stateModel, targetAgentId, fileName, {
    kind: "write",
    content: serializedContent,
  });
}

export function createAgentFilePanel(
  compositeState: AgentFilesState &
    AgentFilesViewState & {
      agentsSelectedId: string | null;
      agentsPanel: string;
    },
  policyOptions: {
    canWrite: () => boolean;
    isCurrent: (client: GatewayBrowserClient, generationIndex: number, agentId: string) => boolean;
  },
) {
  async function selectDefaultActiveFile(agentIdentifier: string, forceRefresh = false): Promise<void> {
    const declaredInventory = compositeState.agentFilesList?.files ?? [];
    const isActiveNameValid =
      compositeState.agentFileActive &&
      declaredInventory.some((entry) => entry.name === compositeState.agentFileActive);

    if (!isActiveNameValid) {
      compositeState.agentFileActive =
        declaredInventory.find((entry) => entry.name === "AGENTS.md")?.name ?? null;
    }

    if (compositeState.agentFileActive && !compositeState.agents.files(agentIdentifier).loading) {
      await loadAgentFileContent(compositeState, agentIdentifier, compositeState.agentFileActive, {
        force: forceRefresh,
      });
    }
  }

  function synchronizeFilesState(agentsAuthority = compositeState.agents): void {
    const selectedAgentId = compositeState.agentsSelectedId;
    if (!selectedAgentId || compositeState.agentsPanel !== "files") {
      return;
    }
    const cachedFilesStatus = agentsAuthority.files(selectedAgentId);
    if (cachedFilesStatus.list) {
      compositeState.agentFilesList = cachedFilesStatus.list;
      void selectDefaultActiveFile(selectedAgentId);
    }
  }

  async function loadFilesRoster(agentIdentifier: string, force = false): Promise<void> {
    const { client, agents } = compositeState;
    const inventorySnapshot = agents.files(agentIdentifier);

    if (
      !client ||
      !compositeState.connected ||
      compositeState.agentFilesLoading ||
      inventorySnapshot.loading
    ) {
      return;
    }

    if (inventorySnapshot.list && !force) {
      synchronizeFilesState(agents);
      return;
    }

    if (inventorySnapshot.read && !force) {
      return;
    }

    const currentGeneration = compositeState.requestGeneration;
    compositeState.agentFileOutcome = null;
    const fetchedList = force
      ? await agents.refreshFiles(agentIdentifier)
      : await agents.ensureFiles(agentIdentifier);

    if (
      compositeState.agents !== agents ||
      !policyOptions.isCurrent(client, currentGeneration, agentIdentifier)
    ) {
      return;
    }

    compositeState.agentFilesList = fetchedList ?? agents.files(agentIdentifier).list;
    if (fetchedList) {
      await selectDefaultActiveFile(agentIdentifier, force);
    }
  }

  function invalidateSessionMetrics(): void {
    compositeState.agentFilesLoading = false;
    compositeState.agentFileRead = null;
    compositeState.agentFileOutcome = null;
    compositeState.agentFileSaving = false;
  }

  return {
    sync: synchronizeFilesState,
    load: loadFilesRoster,
    invalidate: invalidateSessionMetrics,
    reset() {
      invalidateSessionMetrics();
      compositeState.agentFilesList = null;
      compositeState.agentFileActive = null;
      compositeState.agentFileEditors = {};
      compositeState.agentFileConflict = null;
      compositeState.agentFileWriteRevisions.clear();
    },
    forAgent(scopedAgentIdentifier: string | null) {
      function persistDocument(fileName: string, allowOverwrite = false) {
        if (
          !scopedAgentIdentifier ||
          scopedAgentIdentifier !== compositeState.agentsSelectedId ||
          !policyOptions.canWrite()
        ) {
          return undefined;
        }
        const fileContentPayload =
          compositeState.agentFileEditors[fileName]?.draft ??
          compositeState.agentFileEditors[fileName]?.content ??
          "";
        return allowOverwrite
          ? overwriteAgentFile(compositeState, scopedAgentIdentifier, fileName, fileContentPayload)
          : requestAgentFile(compositeState, scopedAgentIdentifier, fileName, {
              kind: "write",
              content: fileContentPayload,
            });
      }

      return {
        listRead: compositeState.agents.files(scopedAgentIdentifier).read,
        onLoadFiles: (agentId: string) => void loadFilesRoster(agentId, true),
        onSelectFile(this: void, targetFileName: string) {
          compositeState.agentFileActive = targetFileName;
          return scopedAgentIdentifier
            ? loadAgentFileContent(compositeState, scopedAgentIdentifier, targetFileName)
            : undefined;
        },
        onFileDraftChange(targetFileName: string, updatedText: string) {
          if (scopedAgentIdentifier !== compositeState.agentsSelectedId) {
            return;
          }
          compositeState.agentFileEditors = {
            ...compositeState.agentFileEditors,
            [targetFileName]: {
              ...compositeState.agentFileEditors[targetFileName],
              draft: updatedText,
            },
          };
        },
        onFileReset(targetFileName: string) {
          if (scopedAgentIdentifier === compositeState.agentsSelectedId) {
            resetAgentFile(compositeState, targetFileName);
          }
        },
        onFileSave: (targetFileName: string) => persistDocument(targetFileName),
        onFileReload: (targetFileName: string) =>
          scopedAgentIdentifier
            ? requestAgentFile(compositeState, scopedAgentIdentifier, targetFileName, {
                kind: "read",
                force: true,
                resolution: "draft",
              })
            : undefined,
        onFileOverwrite: (targetFileName: string) => persistDocument(targetFileName, true),
      };
    },
  };
}
