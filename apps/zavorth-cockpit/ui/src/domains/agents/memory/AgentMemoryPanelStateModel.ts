import { asOptionalObjectRecord as extractOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { normalizeOptionalString as sanitizeOptionalText } from "@zavorth/normalization-core/string-coerce";
import { createDeferred } from "@solidjs/signals";
import { action, createMemo, createOptimistic, createStore, onSettled } from "solid-js";
import type { ApplicationContext, ApplicationGateway } from "../../../app/context.ts";
import { hasOperatorReadAccess } from "../../../app/operator-access.ts";
import {
  showConfirmDialog,
  type ConfirmDialogOptions,
} from "../../../components/confirm-dialog.ts";
import { t } from "../../../i18n/index.ts";
import { registerDreamingEnglish } from "../../../i18n/locales/en-dreaming.ts";
import { currentConfigObject } from "../../../lib/config/config-state-model.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { formatTimeMs } from "../../../lib/format.ts";
import { GatewayPageBinding, type GatewayPageChange } from "../../../lib/gateway-page-binding.ts";
import { pathDisplayName } from "../../../lib/path-display.ts";
import { isPluginEnabledInConfigSnapshot } from "../../../lib/plugin-activation.ts";
import { projectOwner, projectMutableSource } from "../../../lib/reactive/projection.ts";
import { showToast } from "../../../lib/toast.ts";
import {
  createAgentDreamingState,
  duplicateDreamingArchivePath,
  evaluateConfiguredDreamingMode,
  executeDreamDiaryOperation,
  fetchDreamingResource,
  initializeDreamingViewState,
  mutateDreamingEnabledState,
  releaseSettledDreamingRead,
  verifyDreamingMethodAccess,
  AGENT_DREAM_CONSOLIDATION_KEYS,
  type DreamDiaryActionMethod,
  type DreamingResourceKey,
  type DreamingStateModel,
  type DreamingViewPersistenceState,
  type WikiPreviewDocument,
} from "./AgentDreamingService.ts";
import type { AgentMemoryToggleConfirmationProps } from "./AgentMemoryToggleConfirmationDialog.tsx";

registerDreamingEnglish();

type WikiDocumentInspectionTask = {
  page: WikiPreviewDocument;
  source: { read: WikiPreviewDocument | Promise<WikiPreviewDocument> };
};

type ActiveMemoryTaskEpoch = {
  gateway: ApplicationGateway;
  epoch: number;
  state: DreamingStateModel;
};

function calculateNextDreamingCycle(status: DreamingStateModel["dreamingStatus"]): string | null {
  const futureExecutionTimestamps = Object.values(status?.phases ?? {})
    .flatMap((phaseDescriptor) =>
      phaseDescriptor.enabled && typeof phaseDescriptor.nextRunAtMs === "number"
        ? [phaseDescriptor.nextRunAtMs]
        : [],
    )
    .toSorted((leftMs, rightMs) => leftMs - rightMs);

  const nearestCycleMs = futureExecutionTimestamps[0];
  return formatTimeMs(nearestCycleMs, { hour: "numeric", minute: "2-digit" }, "") || null;
}

export type AgentMemoryDomainModel = ReturnType<typeof createAgentMemoryDomainStore>;

export type AgentMemoryTargetContract = {
  read(): string | null;
  subscribe(notifyCallback: () => void): () => void;
};

export function createAgentMemoryDomainStore(
  appContext: ApplicationContext,
  resolveAgentTargetDelegate: () => AgentMemoryTargetContract,
) {
  const configurationProjection = projectOwner(
    appContext.runtimeConfig,
    (sourceInstance) => sourceInstance.state,
  );
  let isStoreActive = false;
  let triggerStatePublication = () => {};
  let currentDreamingModel = createAgentDreamingState();

  let activeToggleOperation:
    | (ReturnType<typeof Promise.withResolvers<void>> & { pending: boolean })
    | undefined;
  let targetPendingEnabledState: boolean | null = null;
  let activeWikiInspection: WikiDocumentInspectionTask | null = null;
  let ongoingWikiFetchTask: { request: WikiDocumentInspectionTask } | null = null;

  const [activeConfigInspectionEpoch, setConfigInspectionEpoch] =
    createOptimistic<DreamingStateModel>();
  const [isConfigDrawerOpening, setConfigDrawerOpening] = createOptimistic(false);
  const [activeDiaryActionEpoch, setDiaryActionEpoch] =
    createOptimistic<DreamingStateModel>();
  const [isDiaryOperationInProgress, setDiaryOperationInProgress] = createOptimistic(false);

  let diaryLifecycleResolver = Promise.withResolvers<void>();
  const [viewPersistenceStore, setViewPersistenceStore] = createStore(
    initializeDreamingViewState(),
  );

  function mutateViewPersistenceState(
    producer: (draft: DreamingViewPersistenceState) => void,
  ): void {
    const currentClockMs = Date.now();
    setViewPersistenceStore((draft) => {
      producer(draft);
      if (currentClockMs - draft.dreamLastSwap > 6_000) {
        draft.dreamLastSwap = currentClockMs;
        draft.dreamIndex = (draft.dreamIndex + 1) % AGENT_DREAM_CONSOLIDATION_KEYS.length;
      }
    });
  }

  function broadcastStateChange(): void {
    if (!isStoreActive) {
      return;
    }
    mutateViewPersistenceState(() => {});
    triggerStatePublication();
  }

  const gatewayBindingManager = new GatewayPageBinding(broadcastStateChange, {
    getGateway: () => appContext.gateway,
    invalidateRequests: ({ identityChanged }) => {
      terminateDiaryLifecycle();
      currentDreamingModel = {
        ...currentDreamingModel,
        resourceReads: {},
        get configSnapshot() {
          return appContext.runtimeConfig.state.configSnapshot;
        },
      };
      if (
        !identityChanged &&
        currentDreamingModel.dreamDiaryActionLoading &&
        !currentDreamingModel.dreamDiaryActionMessage
      ) {
        currentDreamingModel.dreamDiaryActionMessage = {
          kind: "error",
          text: t("dreaming.actions.actionInterrupted"),
        };
      }
      currentDreamingModel.dreamDiaryActionLoading = false;
      currentDreamingModel.dreamingModeSaving = false;
      releasePendingToggleOperation();
    },
    onSnapshot: handleGatewaySnapshotUpdate,
    ensureInitialData: ({ snapshot }) => {
      if (activeAgentIdentifier && hasOperatorReadAccess(snapshot.hello?.auth ?? null)) {
        void refreshDomainResources();
        if (
          activeWikiInspection &&
          ongoingWikiFetchTask?.request === activeWikiInspection
        ) {
          void initiateWikiDocumentFetch(activeWikiInspection);
        }
      }
    },
  });

  let activeAgentIdentifier: string | null = null;

  function captureTaskScope(): ActiveMemoryTaskEpoch | null {
    const rawGateway = gatewayBindingManager.gateway;
    if (!rawGateway) {
      return null;
    }
    return {
      gateway: rawGateway,
      epoch: gatewayBindingManager.epoch,
      state: currentDreamingModel,
    };
  }

  function isScopeActiveAndConsistent(scope: ActiveMemoryTaskEpoch): boolean {
    return (
      isStoreActive &&
      gatewayBindingManager.gateway === scope.gateway &&
      gatewayBindingManager.epoch === scope.epoch &&
      appContext.gateway === scope.gateway &&
      currentDreamingModel === scope.state
    );
  }

  function clearAllVolatileState(): void {
    terminateDiaryLifecycle();
    activeWikiInspection = null;
    ongoingWikiFetchTask = null;
    releasePendingToggleOperation();
    targetPendingEnabledState = null;
  }

  function terminateDiaryLifecycle(): void {
    diaryLifecycleResolver.resolve();
    diaryLifecycleResolver = Promise.withResolvers<void>();
  }

  const launchConfigFileEditor = async () => {
    const taskEpoch = captureTaskScope();
    if (!taskEpoch || !isScopeActiveAndConsistent(taskEpoch)) {
      return;
    }
    const lifecycleCancellation = diaryLifecycleResolver.promise;
    const openingPromise = Promise.race([
      appContext.runtimeConfig.openFile(),
      lifecycleCancellation,
    ]);
    await Promise.resolve();
    await executeConfigPresentationAction(taskEpoch, openingPromise);
  };

  const executeConfigPresentationAction = action(function* (
    taskEpoch: ActiveMemoryTaskEpoch,
    asyncTask: Promise<unknown>,
  ) {
    try {
      if (isScopeActiveAndConsistent(taskEpoch)) {
        setConfigInspectionEpoch(taskEpoch.state);
        setConfigDrawerOpening(true);
      }
      yield asyncTask;
    } catch (failureReason) {
      if (isScopeActiveAndConsistent(taskEpoch)) {
        showToast({ severity: "error", message: formatUiError(failureReason) });
      }
    }
  });

  function assembleGatewayDomainState(
    snapshot = appContext.gateway.snapshot,
  ): DreamingStateModel {
    return {
      ...createAgentDreamingState({
        client: snapshot.client,
        connected: snapshot.phase === "connected",
        hello: snapshot.hello,
        selectedAgentId: activeAgentIdentifier,
      }),
      get configSnapshot() {
        return appContext.runtimeConfig.state.configSnapshot;
      },
    };
  }

  function handleGatewaySnapshotUpdate({
    snapshot,
    initial,
    identityChanged,
  }: GatewayPageChange): void {
    if (
      initial ||
      identityChanged ||
      (snapshot.phase === "connected" && !hasOperatorReadAccess(snapshot.hello?.auth ?? null))
    ) {
      currentDreamingModel = assembleGatewayDomainState(snapshot);
      if (!initial) {
        clearAllVolatileState();
      }
    } else {
      currentDreamingModel.connected = snapshot.phase === "connected";
      currentDreamingModel.hello = snapshot.hello;
    }
    broadcastStateChange();
  }

  function assignSelectedAgent(rawAgentName: string): void {
    const normalizedAgentId = rawAgentName.trim() || null;
    if (activeAgentIdentifier === normalizedAgentId) {
      return;
    }
    activeAgentIdentifier = normalizedAgentId;
    if (!isStoreActive) {
      return;
    }
    gatewayBindingManager.invalidate();
    clearAllVolatileState();
    currentDreamingModel = assembleGatewayDomainState();
    if (normalizedAgentId && currentDreamingModel.connected) {
      void refreshDomainResources();
    }
    broadcastStateChange();
  }

  async function executeScopedDreamingTask<T>(
    workerCallback: (state: DreamingStateModel) => Promise<T>,
    taskEpoch = captureTaskScope(),
  ): Promise<T | undefined> {
    if (!taskEpoch || !isScopeActiveAndConsistent(taskEpoch)) {
      return undefined;
    }
    const executionPromise = workerCallback(taskEpoch.state);
    broadcastStateChange();
    try {
      const outcomeValue = await executionPromise;
      return isScopeActiveAndConsistent(taskEpoch) ? outcomeValue : undefined;
    } finally {
      if (isScopeActiveAndConsistent(taskEpoch)) {
        broadcastStateChange();
      }
    }
  }

  async function requestUserTaskConfirmation(
    actionMethod: DreamDiaryActionMethod,
    confirmationOptions: ConfirmDialogOptions,
  ): Promise<void> {
    const taskEpoch = captureTaskScope();
    if (
      !taskEpoch ||
      !(await showConfirmDialog(confirmationOptions)) ||
      !isScopeActiveAndConsistent(taskEpoch)
    ) {
      return;
    }
    await triggerDiaryActionExecution(actionMethod, taskEpoch);
  }

  async function triggerDiaryActionExecution(
    actionMethod: DreamDiaryActionMethod,
    taskEpoch = captureTaskScope(),
  ): Promise<void> {
    if (
      !taskEpoch ||
      !isScopeActiveAndConsistent(taskEpoch) ||
      taskEpoch.state.dreamDiaryActionLoading
    ) {
      return;
    }
    const lifecyclePromise = diaryLifecycleResolver.promise;
    const taskExecutionPromise = executeScopedDreamingTask(
      (currentState) =>
        executeDreamDiaryOperation(currentState, actionMethod, () =>
          isScopeActiveAndConsistent(taskEpoch),
        ),
      taskEpoch,
    );
    await Promise.resolve();
    await executeDiaryPresentationAction(taskEpoch, taskExecutionPromise, lifecyclePromise);
  }

  const executeDiaryPresentationAction = action(function* (
    taskEpoch: ActiveMemoryTaskEpoch,
    taskPromise: Promise<unknown>,
    cancellationPromise: Promise<void>,
  ) {
    if (isScopeActiveAndConsistent(taskEpoch)) {
      setDiaryActionEpoch(taskEpoch.state);
      setDiaryOperationInProgress(true);
    }
    yield Promise.race([taskPromise, cancellationPromise]);
  });

  async function refreshDomainResources(
    targetCategory: DreamingResourceKey | "all" = "all",
    shouldForceConfigReload = targetCategory !== "all",
  ): Promise<void> {
    const taskEpoch = captureTaskScope();
    if (
      !taskEpoch?.state.selectedAgentId ||
      (targetCategory === "all" && (!taskEpoch.state.client || !taskEpoch.state.connected))
    ) {
      return;
    }
    const configService = appContext.runtimeConfig;
    await (shouldForceConfigReload
      ? configService.refresh()
      : configService.ensureLoaded());

    if (!isScopeActiveAndConsistent(taskEpoch) || appContext.runtimeConfig !== configService) {
      return;
    }

    if (targetCategory === "all") {
      const allResourceKeys: DreamingResourceKey[] = [
        "dreamingStatus",
        "dreamDiary",
        "wikiImportInsights",
        "wikiOverview",
      ];
      await Promise.all(
        allResourceKeys.map((key) =>
          executeScopedDreamingTask(
            (currentState) => fetchDreamingResource(currentState, key),
            taskEpoch,
          ),
        ),
      );
    } else {
      await executeScopedDreamingTask(
        (currentState) => fetchDreamingResource(currentState, targetCategory),
        taskEpoch,
      );
    }
  }

  function stageEnabledStateTransition(enableFlag: boolean): void {
    if (
      !verifyDreamingMethodAccess(currentDreamingModel, "config.patch", "operator.admin") ||
      currentDreamingModel.dreamingModeSaving ||
      activeToggleOperation?.pending ||
      targetPendingEnabledState !== null
    ) {
      return;
    }
    targetPendingEnabledState = enableFlag;
    currentDreamingModel.dreamingStatusError = null;
    releaseSettledDreamingRead(currentDreamingModel, "dreamingStatus");
    broadcastStateChange();
  }

  function abortPendingStateTransition(): void {
    if (activeToggleOperation?.pending) {
      return;
    }
    targetPendingEnabledState = null;
    releasePendingToggleOperation();
    currentDreamingModel.dreamingStatusError = null;
    releaseSettledDreamingRead(currentDreamingModel, "dreamingStatus");
    broadcastStateChange();
  }

  function releasePendingToggleOperation(): void {
    activeToggleOperation?.resolve();
    activeToggleOperation = undefined;
  }

  function commitStagedEnabledState(): Promise<void> | undefined {
    const targetFlag = targetPendingEnabledState;
    if (
      targetFlag == null ||
      activeToggleOperation?.pending ||
      !verifyDreamingMethodAccess(currentDreamingModel, "config.patch", "operator.admin")
    ) {
      return undefined;
    }
    const taskEpoch = captureTaskScope();
    if (!taskEpoch) {
      return undefined;
    }
    const taskResolvers = { ...Promise.withResolvers<void>(), pending: true };
    activeToggleOperation = taskResolvers;
    currentDreamingModel.dreamingStatusError = null;
    releaseSettledDreamingRead(currentDreamingModel, "dreamingStatus");
    void taskResolvers.promise.catch(() => undefined);

    void executeToggleUpdate(taskEpoch, targetFlag)
      .then(taskResolvers.resolve, taskResolvers.reject)
      .finally(() => {
        if (activeToggleOperation === taskResolvers) {
          taskResolvers.pending = false;
          broadcastStateChange();
        }
      });

    return taskResolvers.promise;
  }

  async function executeToggleUpdate(
    taskEpoch: ActiveMemoryTaskEpoch,
    desiredEnabledState: boolean,
  ): Promise<void> {
    const runtimeConfig = appContext.runtimeConfig;
    const canDispatchEvaluation = () =>
      isScopeActiveAndConsistent(taskEpoch) &&
      appContext.runtimeConfig === runtimeConfig &&
      verifyDreamingMethodAccess(taskEpoch.state, "config.patch", "operator.admin");

    const patchSuccess = await executeScopedDreamingTask(
      (currentState) =>
        mutateDreamingEnabledState(
          currentState,
          runtimeConfig,
          desiredEnabledState,
          canDispatchEvaluation,
        ),
      taskEpoch,
    );

    if (!isScopeActiveAndConsistent(taskEpoch) || appContext.runtimeConfig !== runtimeConfig) {
      return;
    }

    if (!patchSuccess) {
      throw new Error(
        currentDreamingModel.dreamingStatusError ?? t("dreaming.toggleConfirmation.failed"),
      );
    }

    await runtimeConfig.refresh();
    if (!isScopeActiveAndConsistent(taskEpoch) || appContext.runtimeConfig !== runtimeConfig) {
      return;
    }

    await executeScopedDreamingTask(
      (currentState) => fetchDreamingResource(currentState, "dreamingStatus"),
      taskEpoch,
    );

    if (!isScopeActiveAndConsistent(taskEpoch)) {
      return;
    }
    targetPendingEnabledState = null;
  }

  async function fetchWikiDocumentByPath(documentLookupKey: string): Promise<WikiPreviewDocument | null> {
    const taskEpoch = captureTaskScope();
    const transportClient = taskEpoch?.state.client;
    const activeAgent = taskEpoch?.state.selectedAgentId;

    if (!taskEpoch || !transportClient || !taskEpoch.state.connected || !activeAgent) {
      return null;
    }

    const rawResponse = await transportClient.request("wiki.get", {
      lookup: documentLookupKey,
      fromLine: 1,
      lineCount: 5000,
      agentId: activeAgent,
    });

    if (!isScopeActiveAndConsistent(taskEpoch) || taskEpoch.state.selectedAgentId !== activeAgent) {
      return null;
    }

    const payloadObject = extractOptionalRecord(rawResponse);
    const contentString =
      typeof payloadObject?.content === "string" && payloadObject.content.length > 0
        ? payloadObject.content
        : t("dreaming.wiki.noContent");

    const modifiedIso = sanitizeOptionalText(payloadObject?.updatedAt);
    const totalLinesCount =
      typeof payloadObject?.totalLines === "number" && Number.isFinite(payloadObject.totalLines)
        ? Math.max(0, Math.floor(payloadObject.totalLines))
        : undefined;

    return {
      title: sanitizeOptionalText(payloadObject?.title) ?? documentLookupKey,
      path: sanitizeOptionalText(payloadObject?.path) ?? documentLookupKey,
      content: contentString,
      ...(totalLinesCount === undefined ? {} : { totalLines: totalLinesCount }),
      ...(payloadObject?.truncated === true ? { truncated: true } : {}),
      ...(modifiedIso ? { updatedAt: modifiedIso } : {}),
    };
  }

  function assembleDomainProjection() {
    const currentConfigState = appContext.runtimeConfig.state;
    const dreamingConfiguration = evaluateConfiguredDreamingMode(
      currentConfigObject(currentConfigState),
    );

    const activeDreamingStatus = dreamingConfiguration.engineOff
      ? null
      : currentDreamingModel.dreamingStatus;
    const isDreamingActive = activeDreamingStatus?.enabled ?? dreamingConfiguration.enabled;
    const isDreamingStatusLoading =
      (currentDreamingModel.resourceReads.dreamingStatus?.pending ?? false) ||
      currentDreamingModel.dreamingModeSaving;
    const hasAdminConfigPermission = verifyDreamingMethodAccess(
      currentDreamingModel,
      "config.patch",
      "operator.admin",
    );
    const canInvokeActionMethod = (method: DreamDiaryActionMethod) =>
      verifyDreamingMethodAccess(currentDreamingModel, method, "operator.write");

    const isRefreshActionLoading =
      (currentDreamingModel.resourceReads.dreamingStatus?.pending ?? false) ||
      (currentDreamingModel.resourceReads.dreamDiary?.pending ?? false);

    return {
      header: {
        configuredDreaming: dreamingConfiguration,
        dreamingOn: isDreamingActive,
        loading: isDreamingStatusLoading,
        canUpdateConfig: hasAdminConfigPermission,
        refreshLoading: isRefreshActionLoading,
      },
      dreaming: {
        access: {
          canOpenConfig: verifyDreamingMethodAccess(
            currentDreamingModel,
            "config.openFile",
            "operator.admin",
            { requireAdvertisement: false },
          ),
          canBackfillDiary: canInvokeActionMethod("doctor.memory.backfillDreamDiary"),
          canDedupeDreamDiary: canInvokeActionMethod("doctor.memory.dedupeDreamDiary"),
          canResetDiary: canInvokeActionMethod("doctor.memory.resetDreamDiary"),
          canResetGroundedShortTerm: canInvokeActionMethod("doctor.memory.resetGroundedShortTerm"),
          canRepairDreamingArtifacts: canInvokeActionMethod("doctor.memory.repairDreamingArtifacts"),
        },
        active: isDreamingActive,
        selectedAgentId: currentDreamingModel.selectedAgentId ?? "",
        statusError: currentDreamingModel.dreamingStatusError,
        readStatus: () => extractResourceSnapshot(reactiveResourceReads.dreamingStatus()),
        readStatusData: () => reactiveStatusSummaryRead(),
        readDiary: () => extractResourceSnapshot(reactiveResourceReads.dreamDiary()),
        readImports: () => extractResourceSnapshot(reactiveResourceReads.wikiImportInsights()),
        readOverview: () => extractResourceSnapshot(reactiveResourceReads.wikiOverview()),
        modeSaving: currentDreamingModel.dreamingModeSaving,
        dreamDiaryLoading: currentDreamingModel.resourceReads.dreamDiary?.pending ?? false,
        dreamDiaryActionMessage: currentDreamingModel.dreamDiaryActionMessage,
        dreamDiaryActionArchivePath: currentDreamingModel.dreamDiaryActionArchivePath,
        dreamDiaryContent: currentDreamingModel.dreamDiaryContent,
        memoryWikiEnabled: isPluginEnabledInConfigSnapshot(
          currentConfigState.configSnapshot,
          "memory-wiki",
          { enabledByDefault: false },
        ),
        wikiImportInsightsLoading:
          currentDreamingModel.resourceReads.wikiImportInsights?.pending ?? false,
        wikiImportInsights: currentDreamingModel.wikiImportInsights,
        wikiOverviewLoading:
          currentDreamingModel.resourceReads.wikiOverview?.pending ?? false,
        wikiOverview: currentDreamingModel.wikiOverview,
        onRefreshDiary: () =>
          void executeScopedDreamingTask((curr) => fetchDreamingResource(curr, "dreamDiary")),
        onRefreshImports: () => void refreshDomainResources("wikiImportInsights"),
        onRefreshWikiOverview: () => void refreshDomainResources("wikiOverview"),
        onOpenConfig: launchConfigFileEditor,
        onOpenWikiPage: launchWikiDocumentInspection,
        onCloseWikiPreview: () => {
          activeWikiInspection = null;
          ongoingWikiFetchTask = null;
          broadcastStateChange();
        },
        wikiPreview: activeWikiInspection
          ? {
              request: activeWikiInspection,
              page: activeWikiInspection.page,
              readKey: activeWikiInspection.source,
              readPage: reactiveWikiPageContent,
            }
          : null,
        onBackfillDiary: () => void triggerDiaryActionExecution("doctor.memory.backfillDreamDiary"),
        onCopyDreamingArchivePath: () =>
          void executeScopedDreamingTask(duplicateDreamingArchivePath),
        onDedupeDreamDiary: () =>
          void requestUserTaskConfirmation("doctor.memory.dedupeDreamDiary", {
            title: t("dreaming.scene.dedupeDiary"),
            message: t("dreaming.actions.confirmDedupeDescription"),
            confirmLabel: t("dreaming.scene.dedupeDiary"),
            danger: true,
          }),
        onResetDiary: () => void triggerDiaryActionExecution("doctor.memory.resetDreamDiary"),
        onResetGroundedShortTerm: () =>
          void triggerDiaryActionExecution("doctor.memory.resetGroundedShortTerm"),
        onRepairDreamingArtifacts: () =>
          void requestUserTaskConfirmation("doctor.memory.repairDreamingArtifacts", {
            title: t("dreaming.scene.repairCache"),
            message: t("dreaming.actions.confirmRepairDescription"),
            confirmLabel: t("dreaming.scene.repairCache"),
          }),
      },
      toggle: {
        open: targetPendingEnabledState !== null,
        enabling: targetPendingEnabledState === true,
        disabled: !hasAdminConfigPermission,
        onConfirm: commitStagedEnabledState,
        onCancel: abortPendingStateTransition,
        completion: activeToggleOperation?.pending
          ? undefined
          : activeToggleOperation?.promise,
      } satisfies AgentMemoryToggleConfirmationProps,
    };
  }

  function launchWikiDocumentInspection(pathLookup: string): Promise<void> {
    const taskEpoch = captureTaskScope();
    if (!taskEpoch || !taskEpoch.state.connected) {
      return Promise.resolve();
    }
    const initialDocument: WikiPreviewDocument = {
      title: pathDisplayName(pathLookup),
      path: pathLookup,
      content: "",
    };
    const taskInstance: WikiDocumentInspectionTask = {
      page: initialDocument,
      source: { read: initialDocument },
    };
    activeWikiInspection = taskInstance;
    return initiateWikiDocumentFetch(taskInstance);
  }

  async function initiateWikiDocumentFetch(taskInstance: WikiDocumentInspectionTask): Promise<void> {
    const taskEpoch = captureTaskScope();
    if (!taskEpoch) {
      return;
    }
    const documentPromiseHarness = Promise.withResolvers<WikiPreviewDocument>();
    const pendingInspectionRecord = { request: taskInstance };
    ongoingWikiFetchTask = pendingInspectionRecord;
    taskInstance.source = { read: documentPromiseHarness.promise };
    void documentPromiseHarness.promise.catch(() => undefined);
    broadcastStateChange();

    const isFetchTaskStillValid = () =>
      activeWikiInspection === taskInstance &&
      ongoingWikiFetchTask === pendingInspectionRecord &&
      isScopeActiveAndConsistent(taskEpoch);

    try {
      const documentPayload = await fetchWikiDocumentByPath(taskInstance.page.path);
      if (!isFetchTaskStillValid()) {
        return;
      }
      if (documentPayload) {
        taskInstance.page = documentPayload;
        documentPromiseHarness.resolve(documentPayload);
      } else {
        documentPromiseHarness.reject(
          new Error(t("dreaming.wiki.pageNotFound", { lookup: taskInstance.page.path })),
        );
      }
    } catch (networkError) {
      if (isFetchTaskStillValid()) {
        documentPromiseHarness.reject(networkError);
      }
    } finally {
      if (isFetchTaskStillValid()) {
        ongoingWikiFetchTask = null;
        broadcastStateChange();
      }
    }
  }

  const mutableDomainProjection = projectMutableSource(appContext, assembleDomainProjection);

  const evaluateDiaryActionBusy = () => {
    mutableDomainProjection.revision();
    return activeDiaryActionEpoch() === currentDreamingModel && isDiaryOperationInProgress();
  };

  const reactiveDiaryOutcome = createMemo(() => {
    mutableDomainProjection.revision();
    return {
      message: currentDreamingModel.dreamDiaryActionMessage,
      archivePath: currentDreamingModel.dreamDiaryActionArchivePath,
    };
  });

  function bindResourceReader<T>(
    resourceId: DreamingResourceKey,
    selector: (state: DreamingStateModel) => T,
  ) {
    const scopeSignal = createMemo(() => {
      mutableDomainProjection.revision();
      return currentDreamingModel.resourceReads[resourceId] ? currentDreamingModel : null;
    });

    const evaluatedComputation = createMemo(() => {
      const activeState = scopeSignal();
      if (!activeState) {
        return () => ({ value: selector(currentDreamingModel) });
      }
      const activeTaskRecord = createMemo(() => {
        mutableDomainProjection.revision();
        return activeState.resourceReads[resourceId];
      });

      const executeRead = ():
        | { value: T; error?: unknown }
        | Promise<{ value: T; error?: unknown }> => {
        const activeRecord = activeTaskRecord();
        return activeRecord
          ? activeRecord.promise.then(
              () => ({ value: selector(activeState) }),
              (err: unknown) => ({ value: selector(activeState), error: err }),
            )
          : { value: selector(activeState) };
      };

      const currentValue = selector(activeState);
      return currentValue === null
        ? createDeferred(executeRead)
        : createDeferred(executeRead, { loadingValue: { value: currentValue } });
    });

    return () => evaluatedComputation()();
  }

  function extractResourceSnapshot<T>(container: { value: T; error?: unknown }): T {
    if ("error" in container) {
      throw container.error;
    }
    return container.value;
  }

  const reactiveResourceReads = {
    dreamingStatus: bindResourceReader(
      "dreamingStatus",
      (state) => state.dreamingStatus,
    ),
    dreamDiary: bindResourceReader(
      "dreamDiary",
      (state) => state.dreamDiaryContent,
    ),
    wikiImportInsights: bindResourceReader(
      "wikiImportInsights",
      (state) => state.wikiImportInsights,
    ),
    wikiOverview: bindResourceReader(
      "wikiOverview",
      (state) => state.wikiOverview,
    ),
  };

  const reactiveStatusSummaryRead = createMemo(() => {
    configurationProjection.read();
    const configSnapshot = evaluateConfiguredDreamingMode(
      currentConfigObject(appContext.runtimeConfig.state),
    );
    const resolvedStatus = configSnapshot.engineOff
      ? null
      : reactiveResourceReads.dreamingStatus().value;

    return {
      shortTermCount: resolvedStatus?.shortTermCount ?? 0,
      promotedCount: resolvedStatus?.promotedToday ?? 0,
      phases: resolvedStatus?.phases,
      shortTermEntries: resolvedStatus?.shortTermEntries ?? [],
      promotedEntries: resolvedStatus?.promotedEntries ?? [],
      nextCycle: calculateNextDreamingCycle(resolvedStatus),
      timezone: resolvedStatus?.timezone ?? null,
    };
  });

  const activeWikiInspectionSource = createMemo(() => {
    mutableDomainProjection.revision();
    return activeWikiInspection?.source ?? null;
  });

  const reactiveWikiPageContent: () => WikiPreviewDocument | null = createMemo(
    () => activeWikiInspectionSource()?.read ?? null,
  );

  triggerStatePublication = mutableDomainProjection.publish;

  onSettled(() => {
    const targetDelegate = resolveAgentTargetDelegate();
    const synchronizeAgentBinding = () =>
      assignSelectedAgent(targetDelegate.read() ?? "");

    const unsubscribeAgentDelegate =
      targetDelegate.subscribe(synchronizeAgentBinding);
    synchronizeAgentBinding();

    isStoreActive = true;
    gatewayBindingManager.connect();

    return () => {
      unsubscribeAgentDelegate();
      isStoreActive = false;
      triggerStatePublication = () => {};
      clearAllVolatileState();
      currentDreamingModel = createAgentDreamingState();
      gatewayBindingManager.dispose();
    };
  });

  return {
    configOpening: () => {
      mutableDomainProjection.revision();
      return isConfigDrawerOpening() && activeConfigInspectionEpoch() === currentDreamingModel;
    },
    diaryActionBusy: evaluateDiaryActionBusy,
    diaryOutcome: reactiveDiaryOutcome,
    loadResources: refreshDomainResources,
    setEnabled: stageEnabledStateTransition,
    view() {
      configurationProjection.read();
      const currentModel = mutableDomainProjection.read();
      return {
        ...currentModel,
        dreaming: {
          ...currentModel.dreaming,
          viewState: viewPersistenceStore,
          onViewStateChange: mutateViewPersistenceState,
        },
      };
    },
  };
}
