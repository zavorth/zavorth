import {
  action,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  isPending,
  Loading,
  onSettled,
  Show,
} from "solid-js";
import type {
  UsersPersonalFileGetResult,
  UsersPersonalFileSetResult,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { ApplicationContext } from "../../../../app/context-types.ts";
import { hasOperatorSelfReadAccess } from "../../../../app/operator-access.ts";
import { showConfirmDialog } from "../../../../components/confirm-dialog.ts";
import { SettingsEmpty, SettingsSection } from "../../../../components/solid/settings-ui.tsx";
import { registerPersonalInstructionsEnglish } from "../../../../i18n/locales/en-personal-instructions.ts";
import { formatUiError } from "../../../../lib/format-error.ts";
import { useApplication } from "../../../../lib/reactive/context.ts";
import { registerEnglishCatalog, t } from "../../../../lib/reactive/i18n.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "../../../../pages/config/settings-targets.ts";

registerEnglishCatalog(registerPersonalInstructionsEnglish);

export type SovereignPersonalFileResult = UsersPersonalFileGetResult | null;

export class PersonalInstructionsState {
  public agentId = "";
  public file: UsersPersonalFileGetResult | null = null;
  public draft = "";
  private busy = false;
  public saved = false;
  public client: GatewayBrowserClient | null = null;
  public profileId: string | null = null;
  public connectionId: string | null = null;
  public gatewayUrl: string | null = null;
  public available = false;
  public multipleProfiles = false;
  public drafts = new Map<string, { file: UsersPersonalFileGetResult; content: string }>();

  public constructor(
    public readonly context: ApplicationContext,
    public readonly publish: () => void,
    public readonly presentFile: (result: SovereignPersonalFileResult | Promise<SovereignPersonalFileResult>) => void,
  ) {}

  public get agents() {
    return this.context.agents.state?.agentsList?.agents ?? [];
  }

  public get dirty(): boolean {
    return this.file !== null && this.draft !== this.file.content;
  }

  public get unavailableMessage(): string {
    const activeSnapshot = this.context.gateway.snapshot;
    return activeSnapshot.phase !== "connected"
      ? t("profilePage.personalInstructions.offline")
      : !this.multipleProfiles || !activeSnapshot.selfUser?.id
        ? t("profilePage.personalInstructions.signIn")
        : t("profilePage.personalInstructions.accessRequired");
  }

  public dispose(): void {
    this.client = null;
    this.available = false;
  }

  public syncContext(): void {
    const activeSnapshot = this.context.gateway.snapshot;
    const isNetworkConnected = activeSnapshot.phase === "connected";
    const resolvedProfileId = activeSnapshot.selfUser?.id ?? this.profileId;
    const currentGatewayUrl = this.context.gateway.connection.gatewayUrl;
    const currentConnectionId = activeSnapshot.hello?.server?.connId ?? null;

    this.multipleProfiles = activeSnapshot.hello?.policy?.hasMultipleSessionSharingIdentities === true;
    const isActionAvailable =
      isNetworkConnected &&
      this.multipleProfiles &&
      Boolean(activeSnapshot.selfUser?.id) &&
      hasOperatorSelfReadAccess(activeSnapshot.hello?.auth ?? null);

    const hasIdentityMutated =
      resolvedProfileId !== this.profileId || currentGatewayUrl !== this.gatewayUrl;
    const hasSourceMutated =
      hasIdentityMutated ||
      activeSnapshot.client !== this.client ||
      currentConnectionId !== this.connectionId ||
      isActionAvailable !== this.available;

    if (hasSourceMutated) {
      this.client = activeSnapshot.client;
      this.connectionId = currentConnectionId;
      this.gatewayUrl = currentGatewayUrl;
      this.profileId = resolvedProfileId;
      this.available = isActionAvailable;

      if (hasIdentityMutated) {
        this.file = null;
        this.draft = "";
        this.agentId = "";
        this.drafts.clear();
      }
    }

    const currentSelectionId = this.context.settingsAgentSelection.state.selectedId;
    const targetAgentId = this.agents.some((candidate) => candidate.id === currentSelectionId)
      ? currentSelectionId!
      : "";
    const hasAgentMutated = targetAgentId !== this.agentId;

    if (hasAgentMutated) {
      if (this.dirty && this.file) {
        this.drafts.set(this.agentId, { file: this.file, content: this.draft });
      } else {
        this.drafts.delete(this.agentId);
      }
      this.agentId = targetAgentId;
      const cachedDraft = this.drafts.get(targetAgentId);
      this.drafts.delete(targetAgentId);
      this.file = cachedDraft?.file ?? null;
      this.draft = cachedDraft?.content ?? "";
    }

    if (hasSourceMutated || hasAgentMutated) {
      this.busy = false;
      this.saved = false;
      this.presentFile(this.file);
    }

    if (this.available && this.agentId && !this.dirty && (hasSourceMutated || hasAgentMutated)) {
      this.load();
    }
    this.publish();
  }

  public load(): void {
    const activeClient = this.client;
    const targetAgentId = this.agentId;
    const targetProfileId = this.profileId;

    if (!activeClient || !this.available || !targetAgentId || this.busy) {
      return;
    }

    void this.requestFile("load", { agentId: targetAgentId, profileId: targetProfileId }, () =>
      activeClient.request<UsersPersonalFileGetResult>("users.personalFile.get", { agentId: targetAgentId }),
    );
  }

  public save() {
    const activeClient = this.client;
    const activeFile = this.file;

    if (
      !activeClient ||
      !activeFile ||
      !this.available ||
      this.busy ||
      !this.dirty ||
      activeFile.agentId !== this.agentId ||
      this.draft.length > 4000 ||
      !this.agents.some((candidate) => candidate.id === activeFile.agentId)
    ) {
      return undefined;
    }

    const payloadContent = this.draft;
    return this.requestFile("save", activeFile, () =>
      activeClient.request<UsersPersonalFileSetResult>("users.personalFile.set", {
        agentId: activeFile.agentId,
        content: payloadContent,
        expectedHash: activeFile.hash,
      }),
    );
  }

  private requestFile(
    operationType: "load" | "save",
    operationTarget: { agentId: string; profileId: string | null },
    performRpc: () => Promise<UsersPersonalFileGetResult>,
  ) {
    const scopedClient = this.client;
    const scopedConnectionId = this.connectionId;
    const baselineDraft = this.draft;

    const isContextCurrent = () =>
      this.available &&
      this.client === scopedClient &&
      this.connectionId === scopedConnectionId &&
      this.agentId === operationTarget.agentId &&
      this.profileId === operationTarget.profileId;

    this.busy = true;
    this.saved = false;

    const rpcPromise = (async () => {
      try {
        const fileResponse = await performRpc();
        if (!isContextCurrent()) {
          return null;
        }

        if (
          fileResponse.agentId !== operationTarget.agentId ||
          fileResponse.profileId !== operationTarget.profileId
        ) {
          throw new Error(t("profilePage.personalInstructions.contextChanged"));
        }

        this.file = fileResponse;
        if (this.draft === baselineDraft) {
          this.busy = false;
          this.draft = fileResponse.content;
        }

        this.drafts.delete(fileResponse.agentId);
        this.saved = operationType === "save" && this.draft === fileResponse.content;
        return fileResponse;
      } catch (failure) {
        if (isContextCurrent()) {
          throw failure;
        }
        return null;
      } finally {
        if (isContextCurrent()) {
          if (this.draft === baselineDraft) {
            this.busy = false;
          }
          this.publish();
        }
      }
    })();

    void rpcPromise.catch(() => {
      if (isContextCurrent()) {
        this.presentFile(rpcPromise);
      }
    });

    this.presentFile(rpcPromise);
    this.publish();
    return rpcPromise;
  }

  public async reload(): Promise<void> {
    if (
      this.dirty &&
      !(await showConfirmDialog({
        title: t("profilePage.personalInstructions.discard"),
        message: t("profilePage.personalInstructions.discardBody"),
        confirmLabel: t("profilePage.personalInstructions.discardAction"),
        danger: true,
      }))
    ) {
      return;
    }
    this.load();
  }
}

export function PersonalInstructions(props: { readonly hidden?: boolean }) {
  const applicationContext = useApplication();
  const [revisionCounter, setRevisionCounter] = createSignal(0, { ownedWrite: true });
  const [activeFileRequest, setActiveFileRequest] = createSignal<
    SovereignPersonalFileResult | Promise<SovereignPersonalFileResult>
  >(null, { ownedWrite: true });

  const resolvedLoadedFile = createMemo(() => Promise.resolve(activeFileRequest()));
  const [savingState, setSavingState] = createOptimistic<Promise<SovereignPersonalFileResult>>();

  const presentSaveOperation = action(function* (completionPromise: Promise<SovereignPersonalFileResult>) {
    void setSavingState(completionPromise);
    yield completionPromise;
  });

  const reactiveState = new PersonalInstructionsState(
    applicationContext,
    () => setRevisionCounter((counter) => counter + 1),
    (resultOutcome) => {
      void setActiveFileRequest(resultOutcome);
    },
  );

  const executeSave = () => {
    const savePromise = reactiveState.save();
    if (!savePromise) {
      return;
    }
    setTimeout(() => {
      if (reactiveState.available && activeFileRequest() === savePromise) {
        void presentSaveOperation(savePromise).catch(() => {});
      }
    }, 0);
  };

  const currentView = () => {
    revisionCounter();
    return reactiveState;
  };

  onSettled(() => {
    const syncState = () => reactiveState.syncContext();
    const tearDownSubscriptions = [
      applicationContext.gateway.subscribe(syncState),
      applicationContext.agents.subscribe(syncState),
      applicationContext.settingsAgentSelection.subscribe(syncState),
    ];

    reactiveState.syncContext();
    void applicationContext.agents.ensureList();

    return () => {
      tearDownSubscriptions.forEach((unsubscribe) => unsubscribe());
      reactiveState.dispose();
    };
  });

  function EditorPane(editorProps: {
    readonly file: SovereignPersonalFileResult;
    readonly pending?: boolean;
    readonly error?: string;
  }) {
    return (
      <div class="personal-instructions" aria-busy={editorProps.pending ? "true" : "false"}>
        <Show when={editorProps.file && currentView().file}>
          <textarea
            id="personal-instructions-content"
            class="settings-input personal-instructions__editor"
            rows={7}
            value={currentView().draft}
            disabled={editorProps.pending}
            aria-label={t("profilePage.personalInstructions.title")}
            aria-describedby="personal-instructions-guidance"
            onInput={(evt) => {
              reactiveState.draft = evt.currentTarget.value;
              reactiveState.saved = false;
              reactiveState.publish();
            }}
          />
          <div id="personal-instructions-guidance" class="settings-row__desc">
            {t("profilePage.personalInstructions.guidance", {
              count: String(currentView().draft.length),
            })}
            {currentView().file?.missing ? ` ${t("profilePage.personalInstructions.missing")}` : null}
          </div>
          <Show when={currentView().draft.length > 4000}>
            <div role="alert">{t("profilePage.personalInstructions.tooLong")}</div>
          </Show>
        </Show>
        <Show when={editorProps.error}>
          <div class="personal-instructions__error" role="alert">
            {editorProps.error} {t("profilePage.personalInstructions.failureHint")}
          </div>
        </Show>
        <div class="personal-instructions__actions">
          <button
            class="btn"
            disabled={
              !currentView().file ||
              !currentView().dirty ||
              editorProps.pending ||
              currentView().draft.length > 4000 ||
              !currentView().agents.some((candidate) => candidate.id === currentView().agentId)
            }
            onClick={executeSave}
          >
            {savingState() === activeFileRequest() ? t("common.saving") : t("common.save")}
          </button>
          <Show when={editorProps.error}>
            <button class="btn" disabled={editorProps.pending} onClick={() => void reactiveState.reload()}>
              {t("profilePage.personalInstructions.reload")}
            </button>
          </Show>
          <span class="settings-row__desc" role="status">
            {currentView().dirty
              ? t("profilePage.personalInstructions.dirty")
              : currentView().saved
                ? t("profilePage.personalInstructions.saved")
                : null}
          </span>
        </div>
      </div>
    );
  }

  return (
    <zavorth-personal-instructions hidden={props.hidden}>
      <Show when={currentView().multipleProfiles}>
        <div id={PROFILE_SETTINGS_TARGET_IDS.personalInstructions}>
          <SettingsSection
            title={t("profilePage.personalInstructions.title")}
            description={t("profilePage.personalInstructions.description")}
          >
            <Show
              when={currentView().available}
              fallback={<SettingsEmpty message={currentView().unavailableMessage} />}
            >
              <Show
                when={currentView().agents.length}
                fallback={<SettingsEmpty message={t("profilePage.personalInstructions.noAgents")} />}
              >
                <Loading on={activeFileRequest()} fallback={<EditorPane file={currentView().file} pending />}>
                  <Errored
                    fallback={(caughtError) => (
                      <EditorPane file={currentView().file} error={formatUiError(caughtError())} />
                    )}
                  >
                    <EditorPane file={resolvedLoadedFile()} pending={isPending(resolvedLoadedFile)} />
                  </Errored>
                </Loading>
              </Show>
            </Show>
          </SettingsSection>
        </div>
      </Show>
    </zavorth-personal-instructions>
  );
}
