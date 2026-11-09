import type {
  UserProfile,
  UsersSetAvatarResult,
  UsersSetDisplayNameResult,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import {
  GATEWAY_OWNER_PROFILE_ID,
  GIT_COAUTHOR_PREFERENCE_KEY,
  PR_ATTRIBUTION_PREFERENCE_KEY,
  isGitCoauthorCreditEnabled,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import { userProfileDisplayName } from "../../../../../../src/shared/user-profile-display-name.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context-types.ts";
import { hasOperatorSelfReadAccess } from "../../../../app/operator-access.ts";
import { invalidateUserPreferences, saveUserPreferences } from "../../../../app/user-prefs-cache.ts";
import type { AuthenticatedUser } from "../../../../app/user-profile.ts";
import { resolveCurrentSelfUser } from "../../../../app/user-profile.ts";
import { formatUiError } from "../../../../lib/format-error.ts";
import { t } from "../../../../lib/reactive/i18n.ts";
import { assertUploadsEnabled } from "../../../../lib/uploads.ts";
import { processProfileAvatar, ProfileAvatarError } from "../../avatar/AvatarProcessingService.ts";
import type { ModelAccountsTargetSource } from "../../models/ModelAccountsStateModel.ts";
import { userProfileAvatarUrl } from "../../avatar/ProfileAvatarUrlResolver.ts";

export type IdentityChange =
  | { readonly kind: "display-name" }
  | { readonly kind: "avatar"; readonly file: File }
  | { readonly kind: "git-coauthor" | "pr-attribution"; readonly enabled: boolean };

export class ProfileState {
  private publishTargetListener?: () => void;
  private refreshAccountsListener?: () => void;

  public readonly modelAccountsTarget: ModelAccountsTargetSource = {
    read: () => ({
      gateway: this.context.gateway.snapshot,
      identityId: this.selfUser?.id ?? null,
      profileId: this.ownProfile?.id ?? null,
    }),
    subscribe: (notify) => {
      this.publishTargetListener = notify;
      return () => {
        this.publishTargetListener = undefined;
      };
    },
    subscribeRefresh: (notify) => {
      this.refreshAccountsListener = notify;
      return () => {
        this.refreshAccountsListener = undefined;
      };
    },
  };

  public selfUser: AuthenticatedUser | null = null;
  public ownProfile: UserProfile | null = null;
  public displayName = "";
  public gitCoauthorEnabled = true;
  public prAttributionEnabled = false;
  public identityLoading = false;
  public identityBusy: IdentityChange["kind"] | null = null;
  public identityError: string | null = null;
  public attributionError: string | null = null;

  public client: GatewayBrowserClient | null = null;
  public connected = false;
  public identityReady = false;
  public connecting = false;
  public canRead = false;
  public canWrite = false;
  public connectionScopes: readonly string[] | null = null;
  public identityRequestId = 0;
  public identityScope = {};
  public presentationLifetime = Promise.withResolvers<void>();
  public identityReceipt = { result: Promise.resolve() };
  public hello: ApplicationGatewaySnapshot["hello"] | undefined;

  public constructor(
    public readonly context: ApplicationContext,
    private readonly invalidateSignal: () => void,
  ) {}

  public publish(): void {
    this.invalidateSignal();
    this.publishTargetListener?.();
  }

  public retirePresentation(): void {
    this.presentationLifetime.resolve();
    this.presentationLifetime = Promise.withResolvers<void>();
  }

  public dispose(): void {
    this.publishTargetListener = undefined;
    this.retirePresentation();
    this.identityRequestId += 1;
    this.client = null;
    this.connected = false;
    this.identityReady = false;
  }

  public applyGatewaySnapshot(gatewaySnapshot: ApplicationGatewaySnapshot): void {
    const isClientMutated = gatewaySnapshot.client !== this.client;
    const isNetworkConnected = gatewaySnapshot.phase === "connected";
    const isIdentityResolved = isNetworkConnected && gatewaySnapshot.selfUser !== undefined;
    const hasReadPermission = hasOperatorSelfReadAccess(gatewaySnapshot.hello?.auth ?? null);
    const hasWritePermission = isNetworkConnected && hasReadPermission;

    const isConnectionMutated =
      isNetworkConnected !== this.connected ||
      isIdentityResolved !== this.identityReady ||
      (isNetworkConnected && this.hello !== gatewaySnapshot.hello);

    const nextSelfUser = isIdentityResolved
      ? resolveCurrentSelfUser({ snapshotUser: gatewaySnapshot.selfUser })
      : isClientMutated
        ? null
        : this.selfUser;

    const isProfileMutated =
      nextSelfUser?.id !== this.selfUser?.id ||
      nextSelfUser?.identity?.id !== this.selfUser?.identity?.id;

    const isReadAccessRevoked = isNetworkConnected && this.canRead && !hasReadPermission;
    const isIdentitySourceMutated = isClientMutated || isProfileMutated || isReadAccessRevoked;

    this.client = gatewaySnapshot.client;
    this.connected = isNetworkConnected;
    this.identityReady = isIdentityResolved;
    this.hello = gatewaySnapshot.hello;
    this.connecting =
      gatewaySnapshot.phase === "connecting" || gatewaySnapshot.phase === "reconnecting";
    this.canRead = isNetworkConnected ? hasReadPermission : isClientMutated ? false : this.canRead;
    this.canWrite = hasWritePermission && isIdentityResolved;
    this.connectionScopes =
      isNetworkConnected || isClientMutated
        ? (gatewaySnapshot.hello?.auth?.scopes ?? null)
        : this.connectionScopes;
    this.selfUser = nextSelfUser;

    if (isIdentitySourceMutated || isConnectionMutated) {
      this.retirePresentation();
      this.identityRequestId += 1;
      this.identityScope = {};
      this.identityReceipt = { result: Promise.resolve() };
      this.identityLoading = false;
      this.identityBusy = null;
      this.identityError = null;
      this.attributionError = null;
    }

    if (isIdentitySourceMutated) {
      this.ownProfile = null;
      this.displayName = "";
      this.gitCoauthorEnabled = true;
      this.prAttributionEnabled = false;
    }

    this.publish();

    if (!isIdentityResolved || !gatewaySnapshot.client) {
      return;
    }

    if (isIdentitySourceMutated || isConnectionMutated) {
      this.loadIdentity();
    }

    void this.context.agents.ensureList().then((rosterList) => {
      if (rosterList) {
        void this.context.agentIdentity.ensure([rosterList.defaultId]);
      }
    });
  }

  public loadIdentity(): void {
    const activeClient = this.client;
    if (!activeClient || !this.identityReady || !this.canRead || this.identityLoading) {
      return;
    }

    const currentRequestId = ++this.identityRequestId;
    const activeProfile = this.ownProfile;
    const currentDisplayNameDraft = this.displayName;
    const hasUnsavedDraft =
      activeProfile !== null && currentDisplayNameDraft.trim() !== (activeProfile.displayName ?? "");

    this.identityLoading = true;
    this.identityError = null;
    this.attributionError = null;

    const readTask = this.readIdentity(
      activeClient,
      currentRequestId,
      hasUnsavedDraft,
      currentDisplayNameDraft,
    );
    this.identityReceipt = { result: readTask };
    this.publish();
  }

  private async readIdentity(
    activeClient: GatewayBrowserClient,
    requestId: number,
    hasUnsavedDraft: boolean,
    displayNameDraft: string,
  ): Promise<void> {
    let hasLoadedProfile = false;
    try {
      const fetchedProfile = await this.context.gateway.loadSelfProfile();
      if (requestId !== this.identityRequestId) {
        return;
      }

      this.ownProfile = fetchedProfile;
      if (!fetchedProfile) {
        return;
      }

      hasLoadedProfile = true;
      this.displayName = hasUnsavedDraft ? displayNameDraft : (fetchedProfile.displayName ?? "");
      this.gitCoauthorEnabled = true;
      this.prAttributionEnabled = false;
      this.publish();

      const { loadUserPreferences } = await import("../../../../app/user-prefs-request.ts");
      if (requestId !== this.identityRequestId) {
        return;
      }

      const userPreferences = await loadUserPreferences(activeClient, fetchedProfile.id, {
        keys:
          fetchedProfile.id === GATEWAY_OWNER_PROFILE_ID
            ? [PR_ATTRIBUTION_PREFERENCE_KEY]
            : [GIT_COAUTHOR_PREFERENCE_KEY, PR_ATTRIBUTION_PREFERENCE_KEY],
      });

      if (requestId !== this.identityRequestId) {
        return;
      }

      this.gitCoauthorEnabled =
        fetchedProfile.id !== GATEWAY_OWNER_PROFILE_ID &&
        userPreferences.status === "ok" &&
        isGitCoauthorCreditEnabled(userPreferences.entries[GIT_COAUTHOR_PREFERENCE_KEY]);

      this.prAttributionEnabled =
        userPreferences.status === "ok" && userPreferences.entries[PR_ATTRIBUTION_PREFERENCE_KEY] === true;
    } catch (failure) {
      if (requestId === this.identityRequestId) {
        const localizedMessage = formatUiError(failure, t("profilePage.identity.profileUnavailable"));
        if (hasLoadedProfile) {
          this.attributionError = localizedMessage;
        } else {
          this.identityError = localizedMessage;
        }
      }
    } finally {
      if (requestId === this.identityRequestId) {
        this.identityLoading = false;
        this.publish();
      }
    }
  }

  public async saveIdentity(mutationPayload: IdentityChange) {
    const activeClient = this.client;
    const activeProfile = this.ownProfile;

    if (
      !activeClient ||
      !activeProfile ||
      !this.canWrite ||
      this.identityBusy ||
      this.identityLoading ||
      (mutationPayload.kind === "git-coauthor" && activeProfile.id === GATEWAY_OWNER_PROFILE_ID)
    ) {
      return;
    }

    this.identityBusy = mutationPayload.kind;
    this.identityError = null;
    this.attributionError = null;
    this.publish();

    const currentRequestId = this.identityRequestId;
    const isContextCurrent = () =>
      activeClient === this.client && currentRequestId === this.identityRequestId;

    try {
      switch (mutationPayload.kind) {
        case "display-name": {
          const outcome = await activeClient.request<UsersSetDisplayNameResult>("users.setDisplayName", {
            profileId: activeProfile.id,
            displayName: this.displayName.trim() || null,
          });
          if (!isContextCurrent()) {
            return;
          }
          this.ownProfile = outcome.profile;
          this.displayName = outcome.profile.displayName ?? "";
          this.context.gateway.updateSelfUser?.({
            name: userProfileDisplayName(
              outcome.profile.id,
              outcome.profile.displayName,
              outcome.profile.githubIdentity?.login,
            ),
          });
          break;
        }
        case "avatar": {
          assertUploadsEnabled(this.context.config);
          const currentDraft = this.displayName;
          const hasUnsavedName = currentDraft.trim() !== (activeProfile.displayName ?? "");
          const previousAvatarUrl =
            this.selfUser?.id === activeProfile.id ? this.selfUser.avatarUrl : undefined;

          const processedAvatar = await processProfileAvatar(mutationPayload.file);
          if (!isContextCurrent()) {
            return;
          }
          assertUploadsEnabled(this.context.config);

          const avatarOutcome = await activeClient.request<UsersSetAvatarResult>("users.setAvatar", {
            profileId: activeProfile.id,
            mime: processedAvatar.mime,
            avatarBase64: processedAvatar.avatarBase64,
          });

          if (!isContextCurrent()) {
            return;
          }

          this.ownProfile = avatarOutcome.profile;
          this.displayName = hasUnsavedName ? currentDraft : (avatarOutcome.profile.displayName ?? "");

          const resolvedAvatarUrl = userProfileAvatarUrl(
            this.context.gateway.connection.gatewayUrl,
            avatarOutcome.profile.id,
            avatarOutcome.avatarRevision,
            this.context.resourceBasePath,
          );

          const isPresenceAvatarMutated =
            this.selfUser?.id === avatarOutcome.profile.id &&
            this.selfUser.avatarUrl !== previousAvatarUrl;

          if (resolvedAvatarUrl && !isPresenceAvatarMutated) {
            this.context.gateway.updateSelfUser?.({ avatarUrl: resolvedAvatarUrl });
          }
          break;
        }
        case "git-coauthor":
        case "pr-attribution": {
          const preferenceKey =
            mutationPayload.kind === "git-coauthor"
              ? GIT_COAUTHOR_PREFERENCE_KEY
              : PR_ATTRIBUTION_PREFERENCE_KEY;

          const outcome = await saveUserPreferences(activeClient, {
            entries: { [preferenceKey]: mutationPayload.enabled },
          });

          if (!isContextCurrent()) {
            return;
          }

          if (outcome.status !== "ok") {
            throw new Error(t("profilePage.identity.profileUnavailable"));
          }

          if (mutationPayload.kind === "git-coauthor") {
            this.gitCoauthorEnabled = mutationPayload.enabled;
          } else {
            this.prAttributionEnabled = mutationPayload.enabled;
          }
          return;
        }
      }
    } catch (failure) {
      if (
        isContextCurrent() &&
        (mutationPayload.kind === "git-coauthor" || mutationPayload.kind === "pr-attribution")
      ) {
        this.attributionError = formatUiError(failure, t("profilePage.identity.profileUnavailable"));
      } else if (isContextCurrent()) {
        this.identityError =
          mutationPayload.kind === "avatar" && failure instanceof ProfileAvatarError
            ? t(
                failure.code === "too-large"
                  ? "profilePage.identity.avatarErrors.tooLarge"
                  : failure.code === "source-too-large"
                    ? "profilePage.identity.avatarErrors.sourceTooLarge"
                    : "profilePage.identity.avatarErrors.invalid",
              )
            : formatUiError(failure, t("profilePage.identity.profileUnavailable"));
      }
      return;
    } finally {
      if (isContextCurrent() && this.identityBusy === mutationPayload.kind) {
        this.identityBusy = null;
        this.publish();
      }
    }

    if (isContextCurrent()) {
      this.loadIdentity();
      return this.identityReceipt.result;
    }
  }

  public refreshManually(): void {
    if (this.identityReady && !this.identityBusy && !this.identityLoading) {
      if (this.client) {
        invalidateUserPreferences(this.client);
      }
      this.loadIdentity();
      this.refreshAccountsListener?.();
    }
  }
}
