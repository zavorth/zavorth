import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import {
  action,
  affects,
  createMemo,
  createOptimistic,
  createSignal,
  Errored,
  For,
  isPending,
  latest,
  Loading,
  onSettled,
  refresh,
  Show,
} from "solid-js";
import { GATEWAY_OWNER_PROFILE_ID } from "../../../../../../packages/gateway-protocol/src/index.ts";
import { userProfileDisplayName } from "../../../../../../src/shared/user-profile-display-name.ts";
import { subtitleForRoute, titleForRoute } from "../../../../app-navigation.ts";
import { ScopeUpgradeOwner } from "../../../../app/device-scope-upgrade-owner.runtime.ts";
import { ScopeUpgradeActions, scopeUpgradeText } from "../../../../components/scope-upgrade-actions.tsx";
import { InlineAlert } from "../../../../components/solid/inline-alert.tsx";
import { RefreshButton } from "../../../../components/solid/refresh-button.tsx";
import { SettingsDisclosure } from "../../../../components/solid/settings-disclosure.tsx";
import { SettingsSectionHelp } from "../../../../components/solid/settings-section-help.tsx";
import {
  LearnMoreLink,
  SettingsEmpty,
  SettingsGroup,
  SettingsLoadingSkeleton,
  SettingsNavRow,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SettingsStatus,
  SettingsToggleRow,
  SettingsValue,
  SettingsPageHeader,
} from "../../../../components/solid/settings-ui.tsx";
import { SettingsWorkspace } from "../../../../components/solid/settings-workspace.tsx";
import { GitHubConnections } from "../../../../features/github-connections/github-connections.tsx";
import { registerModelAccountsEnglish } from "../../../../i18n/locales/en-model-accounts.ts";
import { registerProfileEnglish } from "../../../../i18n/locales/en-profile.ts";
import { registerRouteSubtitlesEnglish } from "../../../../i18n/locales/en-route-subtitles.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "../../../../lib/external-link.ts";
import "../../../../components/solid/viewer-facepile.tsx";
import { formatUiError } from "../../../../lib/format-error.ts";
import { projectApplicationConfig } from "../../../../lib/reactive/application.ts";
import { useApplication } from "../../../../lib/reactive/context.ts";
import { registerEnglishCatalog, t } from "../../../../lib/reactive/i18n.ts";
import { projectOwner } from "../../../../lib/reactive/projection.ts";
import "../../../../styles/profile.css";
import { uploadsEnabled } from "../../../../lib/uploads.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "../../../../pages/config/settings-targets.ts";
import { DiscordIdentity } from "../../discord/ui/DiscordIdentityComponent.tsx";
import { ModelAccounts } from "../../models/ui/ModelAccountsComponent.tsx";
import { PersonalInstructions } from "../../instructions/ui/PersonalInstructionsComponent.tsx";
import { userProfileAvatarUrl } from "../../avatar/ProfileAvatarUrlResolver.ts";
import { ProfileHero } from "./ProfileHeroComponent.tsx";
import { type IdentityChange, ProfileState } from "../state/ProfileStateModel.ts";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerModelAccountsEnglish);
registerEnglishCatalog(registerProfileEnglish);

const SOVEREIGN_PROFILE_DOCS_URL = "https://docs.zavorth.ai/concepts/user-model";

function resolveAccessScopeSummary(scopesList: readonly string[] | null): string {
  if (scopesList === null) {
    return "unknown";
  }
  if (scopesList.length === 0) {
    return "none";
  }
  return (
    (
      [
        ["operator.admin", "admin"],
        ["operator.write", "write"],
        ["operator.sessions.write", "sessionWrite"],
        ["operator.read", "read"],
        ["operator.sessions.read", "sessionRead"],
      ] as const
    ).find(([scopeKey]) => scopesList.includes(scopeKey))?.[1] ?? "limited"
  );
}

export function ProfilePage() {
  const applicationContext = useApplication();
  const upgradeScopeView = projectOwner(applicationContext.scopeUpgrade, (source) =>
    source.state.phase === "hidden" ? null : source.state,
  );

  onSettled(() => applicationContext.scopeUpgrade.activate(ScopeUpgradeOwner));

  const agentsRosterView = projectOwner(applicationContext.agents, (source) => source.state.agentsList);
  const agentIdentitiesView = projectOwner(applicationContext.agentIdentity, (source) => source);

  const [revisionTick, setRevisionTick] = createSignal(0, { ownedWrite: true });
  const reactiveProfileState = new ProfileState(applicationContext, () =>
    setRevisionTick((tick) => tick + 1),
  );

  const stateView = () => {
    revisionTick();
    return reactiveProfileState;
  };

  const hasWriteAccessMemo = createMemo(() => stateView().canWrite);
  const identityScopeMemo = createMemo(() => stateView().identityScope);

  const presentationModel = createMemo(() => {
    const activeScope = identityScopeMemo();
    const [saving, setSaving] = createOptimistic<IdentityChange["kind"] | null>(null);
    const [gitCoauthorEnabled, setGitCoauthorEnabled] = createOptimistic(
      () => stateView().gitCoauthorEnabled,
    );
    const [prAttributionEnabled, setPrAttributionEnabled] = createOptimistic(
      () => stateView().prAttributionEnabled,
    );

    return {
      scope: activeScope,
      saving,
      setSaving,
      gitCoauthorEnabled,
      setGitCoauthorEnabled,
      prAttributionEnabled,
      setPrAttributionEnabled,
    };
  });

  const activeIdentityBusy = () => presentationModel().saving() ?? stateView().identityBusy;

  const presentMutationAction = action(function* (
    currentModel: ReturnType<typeof presentationModel>,
    pendingTask: Promise<void>,
    retiredLifecycle: Promise<void>,
    requestedChange: IdentityChange,
  ) {
    const isExecutionCurrent = () =>
      currentModel.scope === reactiveProfileState.identityScope &&
      retiredLifecycle === reactiveProfileState.presentationLifetime.promise;

    try {
      if (isExecutionCurrent()) {
        currentModel.setSaving(requestedChange.kind);
        if (requestedChange.kind === "git-coauthor") {
          currentModel.setGitCoauthorEnabled(requestedChange.enabled);
        } else if (requestedChange.kind === "pr-attribution") {
          currentModel.setPrAttributionEnabled(requestedChange.enabled);
        } else {
          affects(identityDeferredResult);
        }
      }

      yield Promise.race([pendingTask, retiredLifecycle]);

      if (isExecutionCurrent()) {
        yield refresh(
          requestedChange.kind === "git-coauthor"
            ? currentModel.gitCoauthorEnabled
            : requestedChange.kind === "pr-attribution"
              ? currentModel.prAttributionEnabled
              : identityDeferredResult,
        );
      }
    } catch (failure) {
      if (isExecutionCurrent()) {
        const localizedError = formatUiError(failure, t("profilePage.identity.profileUnavailable"));
        if (requestedChange.kind === "git-coauthor" || requestedChange.kind === "pr-attribution") {
          reactiveProfileState.attributionError = localizedError;
        } else {
          reactiveProfileState.identityError = localizedError;
        }
        reactiveProfileState.publish();
      }
    }
  });

  async function executeSaveIdentity(changePayload: IdentityChange) {
    const activePresentation = presentationModel();
    const retiredPromise = reactiveProfileState.presentationLifetime.promise;
    const savePromise = reactiveProfileState.saveIdentity(changePayload);

    if (reactiveProfileState.identityBusy !== changePayload.kind) {
      return savePromise;
    }

    await Promise.resolve();
    return presentMutationAction(activePresentation, savePromise, retiredPromise, changePayload);
  }

  onSettled(() => {
    const unsubscribeRouter = applicationContext.router.subscribe(() => {
      reactiveProfileState.retirePresentation();
      reactiveProfileState.publish();
    });

    const unsubscribeGateway = applicationContext.gateway.subscribe((snapshot) =>
      reactiveProfileState.applyGatewaySnapshot(snapshot),
    );

    const unsubscribeEvents = applicationContext.gateway.subscribeEvents((eventRecord) => {
      if (
        !reactiveProfileState.identityBusy &&
        eventRecord.event === "sessions.changed" &&
        asOptionalRecord(eventRecord.payload)?.reason === "profile-identity"
      ) {
        reactiveProfileState.identityRequestId += 1;
        reactiveProfileState.identityLoading = false;
        reactiveProfileState.loadIdentity();
      }
    });

    reactiveProfileState.applyGatewaySnapshot(applicationContext.gateway.snapshot);

    return () => {
      unsubscribeRouter();
      unsubscribeGateway();
      unsubscribeEvents();
      reactiveProfileState.dispose();
    };
  });

  const isClientConnected = () => stateView().connected && stateView().client !== null;
  const isPresentationAvailable = () =>
    isClientConnected() || stateView().connectionScopes !== null || stateView().selfUser !== null;

  const isInitialIdentityPending = () =>
    stateView().ownProfile === null &&
    (stateView().identityLoading || (stateView().connected && !stateView().identityReady));

  const resolveCurrentAgent = () => {
    const roster = agentsRosterView.read();
    const defaultAgentId = roster?.defaultId ?? "main";
    return roster?.agents.find((row) => row.id === defaultAgentId) ?? { id: defaultAgentId };
  };

  const resolveAvatarUrl = () => {
    const activeProfile = stateView().ownProfile;
    if (!activeProfile) {
      return null;
    }
    return stateView().selfUser?.id === activeProfile.id && stateView().selfUser?.avatarUrl
      ? stateView().selfUser!.avatarUrl!
      : userProfileAvatarUrl(
          applicationContext.gateway.connection.gatewayUrl,
          activeProfile.id,
          activeProfile.updatedAt,
          applicationContext.resourceBasePath,
        );
  };

  const memoizedIdentityReceipt = createMemo(() => stateView().identityReceipt);
  const identityDeferredResult = createMemo(() => memoizedIdentityReceipt().result);

  const IdentityContent = (contentProps: { readonly pending: boolean }) => (
    <Show
      when={stateView().selfUser && stateView().ownProfile}
      fallback={
        <div id={PROFILE_SETTINGS_TARGET_IDS.identity}>
          <SettingsSection title={t("profilePage.identity.title")}>
            {contentProps.pending || (stateView().connected && !stateView().identityReady) ? (
              <SettingsLoadingSkeleton label={t("profilePage.identity.loading")} rows={2} />
            ) : (
              <SettingsEmpty
                message={
                  stateView().identityError ??
                  t(
                    !stateView().selfUser
                      ? "profilePage.identity.unidentified"
                      : "profilePage.identity.profileUnavailable",
                  )
                }
              />
            )}
          </SettingsSection>
        </div>
      }
    >
      {(activeProfile) => {
        function IdentitySection() {
          const isControlBusy = () => activeIdentityBusy() ?? (contentProps.pending ? "loading" : null);
          const appConfigProjection = createMemo(() => {
            const configSource = applicationContext.config;
            return configSource ? projectApplicationConfig(configSource) : null;
          });

          const isUploadPermitted = () => appConfigProjection()?.read().uploadsEnabled !== false;
          const isIdentityEditable = () => latest(hasWriteAccessMemo);
          const isOwnerProfile = () => activeProfile().id === GATEWAY_OWNER_PROFILE_ID;

          return (
            <div id={PROFILE_SETTINGS_TARGET_IDS.identity}>
              <SettingsSection
                title={t("profilePage.identity.title")}
                actions={
                  <SettingsSectionHelp
                    id="settings-profile-identity-help"
                    section={t("profilePage.identity.title")}
                  >
                    <p>
                      <strong>{t("profilePage.identity.avatar")}</strong>{" "}
                      {t("profilePage.identity.avatarDescription")}
                    </p>
                    <Show when={!isOwnerProfile()}>
                      <p>
                        <strong>{t("profilePage.identity.linkedEmails")}</strong>{" "}
                        {t("profilePage.identity.linkedEmailsDescription")}
                      </p>
                      <p>
                        <strong>{t("profilePage.discord.title")}</strong>{" "}
                        {t("profilePage.discord.description")}
                      </p>
                    </Show>
                    <p>
                      <strong>{t("profilePage.identity.githubAccount")}</strong>{" "}
                      {isOwnerProfile()
                        ? t("profilePage.identity.ownerGithubDescription")
                        : t("profilePage.identity.githubAccountDescription")}
                      <Show when={!activeProfile().githubIdentity}>
                        {" "}
                        {t("profilePage.identity.githubUnavailableDescription")}
                      </Show>
                    </p>
                  </SettingsSectionHelp>
                }
              >
                <Show when={!isIdentityEditable() && stateView().identityReady}>
                  <SettingsRow title={t("profilePage.identity.writeRequired")} />
                </Show>
                <SettingsRow
                  title={t("profilePage.identity.avatar")}
                  description={t("profilePage.identity.avatarLimits")}
                  control={
                    <span class="identity-avatar-control">
                      <zavorth-viewer-avatar
                        prop:user={{
                          id: activeProfile().id,
                          name: userProfileDisplayName(
                            activeProfile().id,
                            activeProfile().displayName,
                            activeProfile().githubIdentity?.login,
                          ),
                          email: activeProfile().emails[0],
                          avatarUrl: resolveAvatarUrl() ?? undefined,
                          watchedSessions: [],
                        }}
                        variant="profile"
                      />
                      <Show when={isIdentityEditable() && isUploadPermitted()}>
                        <button
                          type="button"
                          class="btn btn--sm"
                          disabled={isControlBusy() !== null}
                          onClick={(evt) => {
                            const fileInput = evt.currentTarget.nextElementSibling;
                            if (
                              isIdentityEditable() &&
                              uploadsEnabled(applicationContext.config) &&
                              fileInput instanceof HTMLInputElement
                            ) {
                              fileInput.click();
                            }
                          }}
                        >
                          {isControlBusy() === "avatar"
                            ? t("profilePage.identity.processingAvatar")
                            : t("profilePage.identity.chooseAvatar")}
                        </button>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          hidden
                          disabled={isControlBusy() !== null}
                          onChange={(evt) => {
                            const inputElement = evt.currentTarget;
                            const chosenFile = inputElement.files?.[0];
                            inputElement.value = "";
                            if (chosenFile && isIdentityEditable() && uploadsEnabled(applicationContext.config)) {
                              void executeSaveIdentity({ kind: "avatar", file: chosenFile });
                            }
                          }}
                        />
                      </Show>
                    </span>
                  }
                />
                <SettingsRow
                  title={t("profilePage.identity.displayName")}
                  description={t("profilePage.identity.displayNameDescription")}
                  control={
                    <form
                      class="identity-name-control"
                      onSubmit={(evt) => {
                        evt.preventDefault();
                        void executeSaveIdentity({ kind: "display-name" });
                      }}
                    >
                      <input
                        class="settings-input"
                        type="text"
                        maxlength={256}
                        aria-label={t("profilePage.identity.displayName")}
                        value={stateView().displayName}
                        disabled={
                          !isIdentityEditable() || (isControlBusy() !== null && isControlBusy() !== "display-name")
                        }
                        readonly={isControlBusy() === "display-name"}
                        onInput={(evt) => {
                          reactiveProfileState.displayName = evt.currentTarget.value;
                          reactiveProfileState.publish();
                        }}
                      />
                      <button
                        type="submit"
                        class="btn btn--sm"
                        disabled={
                          !isIdentityEditable() ||
                          isControlBusy() !== null ||
                          stateView().displayName.trim() === (activeProfile().displayName ?? "")
                        }
                      >
                        {isControlBusy() === "display-name" ? t("common.saving") : t("common.save")}
                      </button>
                    </form>
                  }
                />
                <Show when={!isOwnerProfile()}>
                  <SettingsRow
                    title={t("profilePage.identity.linkedEmails")}
                    description={
                      activeProfile().emails.length ? (
                        <span class="identity-emails">
                          <For each={activeProfile().emails}>
                            {(emailStr) => <span class="identity-account">{emailStr}</span>}
                          </For>
                        </span>
                      ) : undefined
                    }
                  />
                </Show>
                <Show when={!isOwnerProfile()}>
                  <DiscordIdentity />
                </Show>
                <SettingsRow
                  title={t("profilePage.identity.githubAccount")}
                  description={
                    <span class="settings-row__meta">
                      <SettingsStatus
                        kind={activeProfile().githubIdentity ? "ok" : "muted"}
                        label={t(
                          activeProfile().githubIdentity
                            ? "profilePage.identity.githubVerified"
                            : "profilePage.identity.githubUnavailable",
                        )}
                      />
                      <Show when={activeProfile().githubIdentity}>
                        {(ghIdentity) => (
                          <a
                            class="identity-account identity-github-login"
                            href={ghIdentity().profileUrl}
                            target={EXTERNAL_LINK_TARGET}
                            rel={buildExternalLinkRel()}
                            title={`@${ghIdentity().login}`}
                          >
                            @{ghIdentity().login}
                          </a>
                        )}
                      </Show>
                    </span>
                  }
                />
                <Show when={stateView().identityError}>
                  <div class="settings-row identity-error" role="alert">
                    <span class="settings-row__desc">{stateView().identityError}</span>
                  </div>
                </Show>
              </SettingsSection>
            </div>
          );
        }
        return <IdentitySection />;
      }}
    </Show>
  );

  const AttributionSection = () => {
    const isControlBusy = () => activeIdentityBusy() ?? (stateView().identityLoading ? "loading" : null);
    const isEditPermitted = () => latest(hasWriteAccessMemo);
    const isOwnerProfile = () => stateView().ownProfile?.id === GATEWAY_OWNER_PROFILE_ID;

    return (
      <Show when={stateView().selfUser && stateView().ownProfile}>
        <div id={PROFILE_SETTINGS_TARGET_IDS.attribution}>
          <SettingsSection
            title={t("profilePage.identity.attribution")}
            actions={
              <SettingsSectionHelp
                id="settings-profile-attribution-help"
                section={t("profilePage.identity.attribution")}
              >
                <p>
                  <strong>{t("profilePage.identity.gitCoauthor")}</strong>{" "}
                  {t("profilePage.identity.gitCoauthorDescription")}
                </p>
                <p>
                  <strong>{t("profilePage.identity.prAttribution")}</strong>{" "}
                  {t("profilePage.identity.prAttributionDescription")}
                </p>
              </SettingsSectionHelp>
            }
          >
            <SettingsToggleRow
              title={t("profilePage.identity.gitCoauthor")}
              description={
                isOwnerProfile()
                  ? t("profilePage.identity.ownerGitCoauthorDescription")
                  : t("profilePage.identity.gitCoauthorShort")
              }
              checked={!isOwnerProfile() && presentationModel().gitCoauthorEnabled()}
              disabled={
                !isEditPermitted() || (isControlBusy() !== null && isControlBusy() !== "git-coauthor") || isOwnerProfile()
              }
              saving={isControlBusy() === "git-coauthor"}
              onChange={(isEnabled) => void executeSaveIdentity({ kind: "git-coauthor", enabled: isEnabled })}
            />
            <SettingsToggleRow
              title={t("profilePage.identity.prAttribution")}
              description={
                <>
                  {t("profilePage.identity.prAttributionShort")}{" "}
                  <a
                    class="identity-attribution-link"
                    href="https://zavorth.ai"
                    target={EXTERNAL_LINK_TARGET}
                    rel={buildExternalLinkRel()}
                  >
                    {t("profilePage.identity.prAttributionLink")}
                  </a>
                </>
              }
              checked={presentationModel().prAttributionEnabled()}
              disabled={!isEditPermitted() || isControlBusy() !== null}
              onChange={(isEnabled) => void executeSaveIdentity({ kind: "pr-attribution", enabled: isEnabled })}
            />
            <Show when={stateView().attributionError}>
              <div class="settings-row identity-error" role="alert">
                <span class="settings-row__desc">{stateView().attributionError}</span>
              </div>
            </Show>
          </SettingsSection>
        </div>
      </Show>
    );
  };

  return (
    <zavorth-profile-page>
      <SettingsPageHeader
        title={titleForRoute("profile")}
        subtitle={
          <>
            {subtitleForRoute("profile")} <LearnMoreLink url={SOVEREIGN_PROFILE_DOCS_URL} />
          </>
        }
        actions={
          <Show when={stateView().connected}>
            <RefreshButton
              class="profile-refresh"
              label={stateView().identityLoading ? t("common.refreshing") : t("common.refresh")}
              busy={stateView().identityLoading}
              disabled={!stateView().identityReady || activeIdentityBusy() !== null}
              onClick={() => reactiveProfileState.refreshManually()}
            />
          </Show>
        }
      />
      <SettingsWorkspace>
        <SettingsPage>
          <Show
            when={isPresentationAvailable()}
            fallback={
              <SettingsGroup>
                {stateView().connecting ? (
                  <div role="status">
                    <SettingsEmpty message={t("profilePage.access.connecting")} />
                  </div>
                ) : (
                  <SettingsEmpty message={t("profilePage.offline")} />
                )}
              </SettingsGroup>
            }
          >
            <Show when={stateView().selfUser || !isInitialIdentityPending()}>
              <ProfileHero
                row={resolveCurrentAgent()}
                user={stateView().selfUser}
                identity={agentIdentitiesView.read().get(resolveCurrentAgent().id)}
              />
            </Show>
            <Show when={!isInitialIdentityPending()} fallback={<IdentityContent pending={true} />}>
              <Errored
                fallback={(caughtError, resetCallback) => (
                  <>
                    <InlineAlert tone="danger" role="alert">
                      {formatUiError(caughtError())}{" "}
                      <button
                        class="btn btn--sm"
                        onClick={() => {
                          reactiveProfileState.refreshManually();
                          resetCallback();
                        }}
                      >
                        {t("common.retry")}
                      </button>
                    </InlineAlert>
                    <IdentityContent pending={false} />
                  </>
                )}
              >
                <Loading on={latest(identityScopeMemo)} fallback={<IdentityContent pending={true} />}>
                  {(latest(identityDeferredResult), null)}
                  <IdentityContent pending={isPending(identityDeferredResult)} />
                </Loading>
              </Errored>
            </Show>
          </Show>
          <PersonalInstructions
            hidden={
              isInitialIdentityPending() ||
              !isPresentationAvailable() ||
              stateView().context.gateway.snapshot.hello?.policy?.hasMultipleSessionSharingIdentities !== true
            }
          />
          <Show when={isPresentationAvailable() && !isInitialIdentityPending()}>
            <ModelAccounts
              target={reactiveProfileState.modelAccountsTarget}
              personLabel={
                stateView().ownProfile
                  ? userProfileDisplayName(
                      stateView().ownProfile!.id,
                      stateView().ownProfile!.displayName,
                      stateView().ownProfile!.githubIdentity?.login,
                    ) || t("profilePage.modelAccounts.currentPerson")
                  : null
              }
            />
            <GitHubConnections />
            <AttributionSection />
          </Show>
          <Show when={isPresentationAvailable()}>
            <div id="settings-profile-access">
              <SettingsSection title={t("profilePage.access.title")}>
                <SettingsRow
                  title={t(`profilePage.access.${resolveAccessScopeSummary(stateView().connectionScopes)}`)}
                  description={t("profilePage.access.limits")}
                />
                <SettingsRow
                  title={t("profilePage.access.help")}
                  description={t("profilePage.access.nextStep")}
                  stackedOnNarrow
                  control={
                    <button
                      type="button"
                      class="btn"
                      disabled={activeIdentityBusy() !== null}
                      onClick={() => applicationContext.gateway.connect()}
                    >
                      {t("profilePage.access.reconnect")}
                    </button>
                  }
                />
                <Show when={upgradeScopeView.read()}>
                  {(currentUpgradeState) => (
                    <SettingsRow
                      title={t("profilePage.access.adminRequest")}
                      description={
                        currentUpgradeState().phase === "available"
                          ? t("profilePage.access.adminRequestHint")
                          : scopeUpgradeText(currentUpgradeState())
                      }
                      stackedOnNarrow
                      control={
                        <ScopeUpgradeActions
                          state={currentUpgradeState()}
                          onRequest={() => applicationContext.scopeUpgrade.request()}
                          onRetry={() => applicationContext.scopeUpgrade.retry()}
                          onCancel={() => applicationContext.scopeUpgrade.cancel()}
                        />
                      }
                    />
                  )}
                </Show>
                <SettingsDisclosure quiet title={t("profilePage.access.details")}>
                  <SettingsRow
                    title={t("profilePage.access.scopes")}
                    description={t("profilePage.access.description")}
                    stacked
                    control={
                      <SettingsValue
                        mono={
                          stateView().connectionScopes !== null && stateView().connectionScopes!.length > 0
                        }
                        value={
                          stateView().connectionScopes === null
                            ? t("profilePage.access.unknown")
                            : stateView().connectionScopes!.length === 0
                              ? t("profilePage.access.none")
                              : stateView().connectionScopes!.join(", ")
                        }
                      />
                    }
                  />
                </SettingsDisclosure>
              </SettingsSection>
            </div>
          </Show>
          <Show when={isPresentationAvailable() && !isInitialIdentityPending()}>
            <SettingsGroup>
              <SettingsNavRow
                title={t("profilePage.usageStatistics")}
                description={t("profilePage.usageStatisticsDescription")}
                onClick={() => applicationContext.navigate("usage")}
              />
            </SettingsGroup>
          </Show>
        </SettingsPage>
      </SettingsWorkspace>
    </zavorth-profile-page>
  );
}
