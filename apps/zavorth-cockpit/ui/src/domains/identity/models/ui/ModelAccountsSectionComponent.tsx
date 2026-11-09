import type { JSX } from "@solidjs/web";
import { createDeferred, createMemo, Errored, For, isPending, Loading, Show } from "solid-js";
import type { UserModelAccount } from "../../../../../../packages/gateway-protocol/src/index.ts";
import { hasOperatorWriteAccess } from "../../../../app/operator-access.ts";
import { Picker } from "../../../../components/select-picker.ts";
import { SettingsSectionHelp } from "../../../../components/solid/settings-section-help.tsx";
import {
  LearnMoreLink,
  SettingsEmpty,
  SettingsLoadingSkeleton,
  SettingsRow,
  SettingsSection,
  SettingsValue,
} from "../../../../components/solid/settings-ui.tsx";
import { WizardStepControls } from "../../../../components/wizard-step-controls.tsx";
import { registerModelAccountsEnglish } from "../../../../i18n/locales/en-model-accounts.ts";
import { registerEnglishCatalog, t } from "../../../../lib/reactive/i18n.ts";
import {
  ModelProviderIcon,
  useProviderDisplayLabel,
} from "../../../../lib/reactive/provider-presentation.tsx";
import type { ModelAccountsActions } from "../ModelAccountsActions.ts";
import type { ModelAccountsState } from "../ModelAccountsStateModel.ts";

registerEnglishCatalog(registerModelAccountsEnglish);

export interface SovereignStateProps {
  readonly readState: () => ModelAccountsState;
  readonly actions: ModelAccountsActions;
}

function resolveGatewayEndpointText(gatewayAddress: string): string {
  const parsedEndpoint = URL.parse(gatewayAddress);
  return parsedEndpoint
    ? `${parsedEndpoint.origin}${parsedEndpoint.pathname}`
    : t("profilePage.modelAccounts.gatewayUnavailable");
}

const GATEWAY_DEFAULT_FALLBACK_KEY = "gateway-default";
const SOVEREIGN_PICKER_STANDARD_STYLE = "width:340px;max-width:100%;min-width:0";

function ProviderRow(
  rowProps: SovereignStateProps & {
    readonly pending: boolean;
    readonly provider: string;
    readonly accounts: readonly UserModelAccount[];
    readonly linkedId: string | undefined;
  },
) {
  const resolveProviderLabel = useProviderDisplayLabel();
  const currentState = () => rowProps.readState();
  const providerTitle = () => resolveProviderLabel(rowProps.provider);

  const accountOptions = createMemo(() => {
    const existingLabels = rowProps.accounts.map((acc) => acc.label);
    return [
      ...rowProps.accounts.map((acc) => {
        const typeKind = t(`profilePage.modelAccounts.authTypes.${acc.authType}`);
        return {
          value: acc.authProfileId,
          label: acc.label,
          description:
            existingLabels.indexOf(acc.label) === existingLabels.lastIndexOf(acc.label)
              ? typeKind
              : `${typeKind} · ${acc.authProfileId}`,
        };
      }),
      ...(rowProps.linkedId &&
      !rowProps.accounts.some((acc) => acc.authProfileId === rowProps.linkedId)
        ? [{ value: rowProps.linkedId, label: t("profilePage.modelAccounts.gatewayAccount") }]
        : []),
      { value: GATEWAY_DEFAULT_FALLBACK_KEY, label: t("profilePage.modelAccounts.unlinkAction") },
    ];
  });

  return (
    <SettingsRow
      title={providerTitle()}
      control={
        <Picker
          style={SOVEREIGN_PICKER_STANDARD_STYLE}
          params={{
            label: `${providerTitle()}: ${t("profilePage.modelAccounts.linkedStatus")}`,
            className: "profile-auth-account-picker",
            value: rowProps.linkedId ?? GATEWAY_DEFAULT_FALLBACK_KEY,
            options: accountOptions(),
            disabled: rowProps.pending || rowProps.actions.saving() || currentState().busy,
            onChange: (chosenValue) => {
              void (chosenValue === GATEWAY_DEFAULT_FALLBACK_KEY
                ? rowProps.actions.updateAccount("unlink", rowProps.provider)
                : rowProps.actions.updateAccount("select", chosenValue));
            },
          }}
        />
      }
    />
  );
}

function SignInChoice(choiceProps: SovereignStateProps & { readonly pending: boolean; readonly cancel: JSX.Element }) {
  const currentState = () => choiceProps.readState();
  const activeSelection = () => currentState().signIn;
  const targetProviderRecord = () =>
    activeSelection()?.providers.find((p) => p.id === activeSelection()?.provider);

  return (
    <div class="model-accounts-choice">
      <SettingsRow
        title={t("profilePage.modelAccounts.provider")}
        stackedOnNarrow
        control={
          <Picker
            style={SOVEREIGN_PICKER_STANDARD_STYLE}
            params={{
              label: t("profilePage.modelAccounts.provider"),
              className: "profile-auth-provider",
              value: activeSelection()?.provider || null,
              options:
                activeSelection()?.providers.map((entry) => ({
                  value: entry.id,
                  label: entry.label,
                })) ?? [],
              disabled: choiceProps.pending || currentState().busy,
              renderLeading: (entry) => <ModelProviderIcon provider={entry.value} />,
              onChange: (providerId) => currentState().selectProvider(providerId),
            }}
          />
        }
      />
      <Show when={targetProviderRecord()}>
        <SettingsRow
          title={t("profilePage.modelAccounts.method")}
          stackedOnNarrow
          control={
            <Picker
              style={SOVEREIGN_PICKER_STANDARD_STYLE}
              params={{
                label: t("profilePage.modelAccounts.method"),
                className: "profile-auth-method",
                value: activeSelection()?.method || null,
                options:
                  targetProviderRecord()?.methods.map((method) => ({
                    value: method.id,
                    label: method.label,
                    description: method.hint,
                  })) ?? [],
                disabled: choiceProps.pending || currentState().busy,
                onChange: (chosenMethod) => currentState().selectMethod(chosenMethod),
              }}
            />
          }
        />
      </Show>
      <Show
        when={!choiceProps.pending && !currentState().busy && !currentState().error && activeSelection()?.providers.length === 0}
      >
        <SettingsRow title={t("profilePage.modelAccounts.noMethods")} />
      </Show>
      <div class="settings-row settings-row--actions">
        <div class="settings-row__control">
          {choiceProps.cancel}
          <button
            type="button"
            class="btn btn--sm primary profile-auth-connect-start"
            disabled={choiceProps.pending || currentState().busy || !activeSelection()?.method}
            onClick={() => void choiceProps.actions.startConnect()}
          >
            {t("profilePage.modelAccounts.connectAction")}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusCheck(statusProps: SovereignStateProps & { readonly pending: boolean; readonly onCheck: () => void }) {
  const currentState = () => statusProps.readState();
  return (
    <Show when={currentState().statusUnavailable || statusProps.pending}>
      <button
        type="button"
        class="btn btn--sm profile-auth-connect-check"
        disabled={statusProps.pending || currentState().cancelBusy}
        onClick={() => statusProps.onCheck()}
      >
        {t("profilePage.modelAccounts.checkStatusAction")}
      </button>
    </Show>
  );
}

function SignInContext(contextProps: { readonly readState: () => ModelAccountsState }) {
  const currentState = () => contextProps.readState();
  const activeSnapshot = () => currentState().props.target.read().gateway;
  const currentPersonUser = () =>
    activeSnapshot().selfUser?.id === currentState().props.target.read().identityId
      ? activeSnapshot().selfUser
      : null;
  const computedPersonLabel = () =>
    currentPersonUser() || currentState().target
      ? currentState().props.personLabel ||
        currentPersonUser()?.name ||
        currentPersonUser()?.email ||
        t("profilePage.modelAccounts.currentPerson")
      : null;

  return (
    <>
      <SettingsRow
        title={t("profilePage.modelAccounts.gateway")}
        control={
          <SettingsValue
            mono
            value={resolveGatewayEndpointText(
              (currentState().target?.client ?? activeSnapshot().client!).gatewayUrl,
            )}
          />
        }
      />
      <SettingsRow
        title={t("profilePage.modelAccounts.person")}
        control={
          <SettingsValue value={computedPersonLabel() ?? t("profilePage.modelAccounts.noPerson")} />
        }
      />
    </>
  );
}

function SignIn(signInProps: SovereignStateProps) {
  const currentState = () => signInProps.readState();
  const activeSelection = () => currentState().signIn;
  const targetProviderRecord = () =>
    activeSelection()?.providers.find((entry) => entry.id === activeSelection()?.provider);
  const activeConnectFlow = () => signInProps.actions.flow();

  const memoizedCatalogReceipt = createMemo(() => currentState().catalogReceipt);
  const catalogDeferredRead = createDeferred(() =>
    memoizedCatalogReceipt().result.then((errorMessage) => {
      if (errorMessage) {
        throw new Error(errorMessage);
      }
    }),
  );

  const memoizedStatusReceipt = createMemo(() => currentState().statusReceipt);
  const statusDeferredRead = createDeferred(() =>
    memoizedStatusReceipt().result.then((errorMessage) => {
      if (errorMessage) {
        throw new Error(errorMessage);
      }
    }),
  );

  const triggerReadCatalog = () => {
    catalogDeferredRead();
    return null;
  };
  const triggerReadStatus = () => {
    statusDeferredRead();
    return null;
  };

  const cancelButtonElement = () => (
    <button
      type="button"
      class="btn btn--sm profile-auth-connect-cancel"
      disabled={currentState().cancelBusy}
      onClick={() => {
        if (activeConnectFlow()) {
          void signInProps.actions.cancel();
        } else {
          currentState().closeSignIn();
        }
      }}
    >
      {t("profilePage.modelAccounts.cancelAction")}
    </button>
  );

  return (
    <Show when={activeSelection()}>
      <Show
        when={activeConnectFlow()}
        fallback={
          <>
            <SettingsRow
              title={t("profilePage.modelAccounts.addAccount")}
              description={t("profilePage.modelAccounts.personalDescription")}
            />
            <SignInContext readState={signInProps.readState} />
            <Errored
              fallback={() => (
                <SignInChoice
                  readState={signInProps.readState}
                  actions={signInProps.actions}
                  pending={false}
                  cancel={cancelButtonElement()}
                />
              )}
            >
              <Loading
                fallback={
                  <SignInChoice
                    readState={signInProps.readState}
                    actions={signInProps.actions}
                    pending
                    cancel={cancelButtonElement()}
                  />
                }
              >
                {triggerReadCatalog()}
                <SignInChoice
                  readState={signInProps.readState}
                  actions={signInProps.actions}
                  pending={isPending(catalogDeferredRead)}
                  cancel={cancelButtonElement()}
                />
              </Loading>
            </Errored>
          </>
        }
      >
        <SettingsRow
          stacked
          title={
            activeConnectFlow()?.step?.title ??
            targetProviderRecord()?.label ??
            t("profilePage.modelAccounts.connectAction")
          }
          control={
            <div class="model-accounts-flow">
              <Show
                when={activeConnectFlow()?.step}
                fallback={
                  <>
                    <span role="status">{t("common.loading")}</span>
                    {cancelButtonElement()}
                  </>
                }
              >
                {(activeStep) => (
                  <WizardStepControls
                    step={activeStep()}
                    value={currentState().stepValue}
                    busy={currentState().busy}
                    inputId="profile-account-auth-answer"
                    leadingAction={cancelButtonElement()}
                    onValueChange={(val) => currentState().setStepValue(activeStep().id, val)}
                    onAnswer={(val) => void signInProps.actions.answerStep(activeStep().id, val)}
                  />
                )}
              </Show>
              <Errored
                fallback={(_err, retryReset) => (
                  <StatusCheck
                    readState={signInProps.readState}
                    actions={signInProps.actions}
                    pending={false}
                    onCheck={() => {
                      void currentState().connectStatus("status");
                      retryReset();
                    }}
                  />
                )}
              >
                <Loading
                  fallback={
                    <StatusCheck
                      readState={signInProps.readState}
                      actions={signInProps.actions}
                      pending
                      onCheck={() => void currentState().connectStatus("status")}
                    />
                  }
                >
                  {triggerReadStatus()}
                  <StatusCheck
                    readState={signInProps.readState}
                    actions={signInProps.actions}
                    pending={isPending(statusDeferredRead)}
                    onCheck={() => void currentState().connectStatus("status")}
                  />
                </Loading>
              </Errored>
            </div>
          }
        />
      </Show>
    </Show>
  );
}

export function ModelAccountInventory(inventoryProps: SovereignStateProps & { readonly pending: boolean }) {
  const currentState = () => inventoryProps.readState();
  const currentAccounts = createMemo(() => currentState().accounts);
  const accountsGroupedByProvider = createMemo(() =>
    Map.groupBy(currentAccounts(), (acc) => acc.provider),
  );
  const linkedGroupedByProvider = createMemo(
    () => new Map(inventoryProps.actions.links().map((link) => [link.provider, link.authProfileId])),
  );
  const providerKeyList = createMemo(() => [
    ...new Set([...accountsGroupedByProvider().keys(), ...linkedGroupedByProvider().keys()]),
  ]);

  return (
    <>
      <Show
        when={providerKeyList().length}
        fallback={
          <Show
            when={!inventoryProps.pending && !currentState().inventoryLoading}
            fallback={<SettingsLoadingSkeleton label={t("common.loading")} rows={2} />}
          >
            <Show when={!currentState().inventoryError}>
              <SettingsEmpty message={t("profilePage.modelAccounts.empty")} />
            </Show>
          </Show>
        }
      >
        <For each={providerKeyList()} keyed={(prov) => prov}>
          {(prov) => (
            <ProviderRow
              readState={inventoryProps.readState}
              actions={inventoryProps.actions}
              pending={inventoryProps.pending}
              provider={prov()}
              accounts={accountsGroupedByProvider().get(prov()) ?? []}
              linkedId={linkedGroupedByProvider().get(prov())}
            />
          )}
        </For>
      </Show>
      <Show when={Boolean(currentState().nextCursor)}>
        <SettingsRow
          title={t("profilePage.modelAccounts.savedAccounts")}
          control={
            <button
              type="button"
              class="btn btn--sm profile-auth-accounts-more"
              disabled={inventoryProps.pending || inventoryProps.actions.saving() || currentState().busy}
              onClick={() => void currentState().loadAccounts(currentState().nextCursor)}
            >
              {t("profilePage.modelAccounts.loadMore")}
            </button>
          }
        />
      </Show>
    </>
  );
}

function ModelAccountActions(actionsProps: SovereignStateProps) {
  const currentState = () => actionsProps.readState();
  return (
    <>
      <SignIn readState={actionsProps.readState} actions={actionsProps.actions} />
      <Show when={currentState().signIn && currentState().target?.canAdmin}>
        <SettingsRow
          title={t("profilePage.modelAccounts.inputLabel")}
          description={t("profilePage.modelAccounts.inputDescription")}
          stackedOnNarrow
          control={
            <form
              class="model-accounts-form"
              onSubmit={(evt) => {
                evt.preventDefault();
                void actionsProps.actions.updateAccount("link", currentState().linkDraft.trim());
              }}
            >
              <input
                class="settings-input profile-auth-link-input"
                type="text"
                aria-label={t("profilePage.modelAccounts.inputLabel")}
                value={currentState().linkDraft}
                placeholder={t("profilePage.modelAccounts.inputPlaceholder")}
                disabled={actionsProps.actions.saving() || currentState().busy}
                onInput={(evt) => currentState().setLinkDraft(evt.currentTarget.value)}
              />
              <button
                type="submit"
                class="btn btn--sm profile-auth-link-submit"
                disabled={currentState().busy || !currentState().linkDraft.trim()}
              >
                {t("profilePage.modelAccounts.linkAction")}
              </button>
            </form>
          }
        />
      </Show>
      <Show when={currentState().notice}>
        <div class="settings-row model-accounts-notice" role="status">
          <span class="settings-row__desc">
            {t(`profilePage.modelAccounts.notices.${currentState().notice}`)}
          </span>
        </div>
      </Show>
      <Show when={currentState().error}>
        <div class="settings-row model-accounts-error" role="alert">
          <span class="settings-row__desc">{currentState().error}</span>
        </div>
      </Show>
      <Show when={currentState().inventoryError}>
        <div class="settings-row model-accounts-error" role="alert">
          <span class="settings-row__desc">
            {t("profilePage.modelAccounts.inventoryFailed")} {currentState().inventoryError}
          </span>
        </div>
      </Show>
    </>
  );
}

export function ModelAccountsSection(
  sectionProps: SovereignStateProps & { readonly inventory: JSX.Element },
) {
  const currentState = () => sectionProps.readState();
  const currentSnapshot = () => currentState().props.target.read().gateway;
  const currentPerson = () =>
    currentSnapshot().selfUser?.id === currentState().props.target.read().identityId
      ? currentSnapshot().selfUser
      : null;
  const resolveUnavailableReason = () =>
    currentSnapshot().phase !== "connected"
      ? "disconnected"
      : !currentPerson()
        ? "identity"
        : hasOperatorWriteAccess(currentSnapshot().hello?.auth ?? null)
          ? "profile"
          : "write";

  return (
    <SettingsSection
      title={t("profilePage.modelAccounts.title")}
      description={t("profilePage.modelAccounts.description")}
      actions={
        <>
          <Show when={currentState().target && !currentState().signIn}>
            <button
              type="button"
              class="btn btn--sm primary profile-auth-add-account"
              disabled={sectionProps.actions.saving() || currentState().busy}
              onClick={() => currentState().openSignIn()}
            >
              {t("profilePage.modelAccounts.addAccount")}
            </button>
          </Show>
          <SettingsSectionHelp
            id="settings-profile-model-accounts-help"
            section={t("profilePage.modelAccounts.title")}
          >
            <p>{t("profilePage.modelAccounts.descriptionMore")}</p>
          </SettingsSectionHelp>
        </>
      }
    >
      <Show when={currentState().target && currentSnapshot().phase !== "connected"}>
        <SettingsRow
          title={t("profilePage.modelAccounts.signInUnavailable")}
          description={t("profilePage.modelAccounts.unavailable.disconnected")}
        />
      </Show>
      <Show
        when={currentState().target}
        fallback={
          <>
            <SignInContext readState={sectionProps.readState} />
            <SettingsRow
              title={t("profilePage.modelAccounts.signInUnavailable")}
              description={t(`profilePage.modelAccounts.unavailable.${resolveUnavailableReason()}`)}
              stacked
              control={
                <>
                  <button
                    type="button"
                    class="btn btn--sm"
                    onClick={() => currentState().context.navigate("connection")}
                  >
                    {t("profilePage.modelAccounts.connectionSettings")}
                  </button>
                  <LearnMoreLink url="https://docs.zavorth.ai/concepts/multi-user#per-person-model-accounts" />
                </>
              }
            />
          </>
        }
      >
        {sectionProps.inventory}
        <ModelAccountActions readState={sectionProps.readState} actions={sectionProps.actions} />
      </Show>
    </SettingsSection>
  );
}
