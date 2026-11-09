import type {
  UserModelAccount,
  UserProfileAuthLink,
  UsersAuthConnectCatalogResult,
  UsersAuthConnectStartResult,
  UsersAuthConnectStatusResult,
  UsersListAuthLinksResult,
  UsersListModelAccountsResult,
  WizardStep,
} from "../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../app/context-types.ts";
import { hasOperatorAdminAccess, hasOperatorWriteAccess } from "../../../app/operator-access.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";

export interface SovereignModelAccountsSnapshot {
  readonly gateway: ApplicationGatewaySnapshot;
  readonly identityId: string | null;
  readonly profileId: string | null;
}

export interface ModelAccountsTargetSource {
  readonly read: () => SovereignModelAccountsSnapshot;
  readonly subscribe: (notify: () => void) => () => void;
  readonly subscribeRefresh?: (notify: () => void) => () => void;
}

export interface ModelAccountsProps {
  readonly target: ModelAccountsTargetSource;
  readonly personLabel?: string | null;
}

export interface SovereignAccountTarget {
  readonly client: GatewayBrowserClient;
  readonly identityId: string;
  readonly profileId: string;
  readonly canAdmin: boolean;
}

export type SovereignAccountActionKind = "request" | "answer" | "cancel";

export class ModelAccountsState {
  public links: UserProfileAuthLink[] = [];
  public accounts: UserModelAccount[] = [];
  public nextCursor: string | undefined;
  public inventoryLoading = false;
  public inventoryError: string | null = null;
  public inventoryReceipt = { result: Promise.resolve<string | null>(null) };
  public action: SovereignAccountActionKind | null = null;
  public error: string | null = null;
  public notice: "connected" | "cancelled" | "expired" | "selected" | "cleared" | null = null;
  public linkDraft = "";
  public signIn: {
    providers: UsersAuthConnectCatalogResult["providers"];
    provider: string;
    method: string;
  } | null = null;
  public connectFlow: (UsersAuthConnectStartResult & { step?: WizardStep }) | null = null;
  public stepValue: unknown;
  public statusUnavailable = false;
  public catalogReceipt = { result: Promise.resolve<string | null>(null) };
  public statusReceipt = { result: Promise.resolve<string | null>(null) };

  private actionScopeBoundary = Promise.withResolvers<void>();

  public get actionRetired(): Promise<void> {
    return this.actionScopeBoundary.promise;
  }

  private retireAction(): void {
    this.actionScopeBoundary.resolve();
    this.actionScopeBoundary = Promise.withResolvers<void>();
  }

  public target: SovereignAccountTarget | null = null;
  public generation = 0;
  public inventoryRequest = 0;
  public pollTimer: ReturnType<typeof setTimeout> | null = null;
  public connected = true;
  public hello: ApplicationGatewaySnapshot["hello"] | undefined;

  public constructor(
    public readonly context: ApplicationContext,
    public readonly props: ModelAccountsProps,
    public readonly publish: () => void,
  ) {}

  public dispose(): void {
    this.actionScopeBoundary.resolve();
    this.connected = false;
    this.generation += 1;
    this.target = null;
    this.stopPoll();
  }

  public applySnapshot({
    gateway: gatewaySnapshot,
    identityId: incomingIdentityId,
    profileId: canonicalProfileId,
  }: SovereignModelAccountsSnapshot): void {
    const isNetworkConnected = gatewaySnapshot.phase === "connected";
    const isClientConnected = isNetworkConnected && gatewaySnapshot.selfUser !== undefined;
    const isConnectionMutated =
      isClientConnected !== this.connected || (isClientConnected && this.hello !== gatewaySnapshot.hello);
    const hasWritePermission = isNetworkConnected
      ? hasOperatorWriteAccess(gatewaySnapshot.hello?.auth ?? null)
      : this.target !== null;
    const client = hasWritePermission ? gatewaySnapshot.client : null;
    const operatorIdentityId = isClientConnected
      ? (gatewaySnapshot.selfUser?.id ?? null)
      : (this.target?.identityId ?? null);

    const resolvedProfileId =
      client && operatorIdentityId === incomingIdentityId ? canonicalProfileId : null;
    const hasAdminPermission = isNetworkConnected
      ? hasWritePermission && hasOperatorAdminAccess(gatewaySnapshot.hello?.auth ?? null)
      : (this.target?.canAdmin ?? false);

    const isIdenticalTarget =
      this.target?.client === client &&
      this.target?.identityId === operatorIdentityId &&
      this.target?.profileId === resolvedProfileId &&
      this.target?.canAdmin === hasAdminPermission;

    this.connected = isClientConnected;
    this.hello = gatewaySnapshot.hello;

    if (isIdenticalTarget && !isConnectionMutated) {
      return;
    }

    this.retireAction();
    this.generation += 1;
    this.stopPoll();
    this.inventoryRequest += 1;
    this.inventoryLoading = false;
    this.inventoryError = null;
    this.inventoryReceipt = { result: Promise.resolve<string | null>(null) };
    this.catalogReceipt = { result: Promise.resolve(null) };
    this.statusReceipt = { result: Promise.resolve(null) };
    this.action = null;
    this.error = null;
    this.notice = null;

    if (!isIdenticalTarget) {
      this.target =
        client && operatorIdentityId && resolvedProfileId
          ? { client, identityId: operatorIdentityId, profileId: resolvedProfileId, canAdmin: hasAdminPermission }
          : null;
      this.links = [];
      this.accounts = [];
      this.nextCursor = undefined;
      this.linkDraft = "";
      this.signIn = null;
      this.connectFlow = null;
      this.stepValue = undefined;
      this.statusUnavailable = false;
    }

    this.publish();
    if (this.target && isClientConnected) {
      void this.loadAccounts();
      this.schedulePoll();
    }
  }

  public applyLinks(profileAuthLinks: UserProfileAuthLink[]): void {
    this.links = profileAuthLinks;
    this.accounts = this.accounts.map((record) => ({
      ...record,
      selected: profileAuthLinks.some((authLink) => authLink.authProfileId === record.authProfileId),
    }));
  }

  public loadAccounts(paginationCursor?: string): Promise<void> {
    const activeTarget = this.target;
    if (!activeTarget || !this.connected) {
      return Promise.resolve();
    }
    const currentRequestId = ++this.inventoryRequest;
    this.inventoryLoading = true;
    this.inventoryError = null;
    const executionTask = this.readAccounts(activeTarget, currentRequestId, paginationCursor);
    this.inventoryReceipt = { result: executionTask };
    this.publish();
    return executionTask.then(() => {});
  }

  private async readAccounts(
    currentTarget: SovereignAccountTarget,
    requestId: number,
    cursor?: string,
  ): Promise<string | null> {
    const isContextValid = () =>
      this.connected && this.target === currentTarget && requestId === this.inventoryRequest;

    try {
      const response = await currentTarget.client.request<UsersListModelAccountsResult>(
        "users.listModelAccounts",
        { profileId: currentTarget.profileId, ...(cursor ? { cursor } : {}) },
      );
      if (isContextValid()) {
        this.accounts = cursor ? [...this.accounts, ...response.accounts] : response.accounts;
        this.nextCursor = response.nextCursor;
        this.applyLinks(response.links);
      }
      return null;
    } catch (failure) {
      if (isContextValid()) {
        this.inventoryError = formatUiError(failure);
        return this.inventoryError;
      }
      return null;
    } finally {
      if (isContextValid()) {
        this.inventoryLoading = false;
        this.publish();
      }
    }
  }

  public isCurrent(candidateTarget: SovereignAccountTarget, expectedCycle: number): boolean {
    return this.connected && this.target === candidateTarget && this.generation === expectedCycle;
  }

  public async runAction<T>(
    actionKind: SovereignAccountActionKind,
    executeRpc: (target: SovereignAccountTarget) => Promise<T>,
    handleSuccess: (outcome: T) => void,
  ): Promise<void> {
    const activeTarget = this.target;
    if (
      !activeTarget ||
      !this.connected ||
      (this.action && !(actionKind === "cancel" && this.action === "answer"))
    ) {
      return;
    }

    this.retireAction();
    const currentCycle = ++this.generation;
    this.stopPoll();
    this.action = actionKind;
    this.error = null;
    this.notice = null;
    this.statusUnavailable = false;
    this.publish();

    try {
      const response = await executeRpc(activeTarget);
      if (this.isCurrent(activeTarget, currentCycle)) {
        handleSuccess(response);
      }
    } catch (failure) {
      if (this.isCurrent(activeTarget, currentCycle)) {
        this.error = [t("profilePage.modelAccounts.actionFailed"), formatUiError(failure)]
          .filter(Boolean)
          .join(" ");
      }
    } finally {
      if (this.isCurrent(activeTarget, currentCycle)) {
        this.action = null;
        this.schedulePoll(this.connectFlow?.step ? 2000 : 0);
        this.publish();
      }
    }
  }

  public updateAccount(mutationKind: "link" | "unlink" | "select", identifier: string) {
    if (mutationKind === "link" && (!identifier || !this.target?.canAdmin)) {
      return undefined;
    }

    const commandEndpoints = {
      link: "users.linkAuthProfile",
      unlink: "users.unlinkAuthProfile",
      select: "users.selectModelAccount",
    } as const;

    return this.runAction(
      "request",
      (target) =>
        target.client.request<UsersListAuthLinksResult>(commandEndpoints[mutationKind], {
          profileId: target.profileId,
          ...(mutationKind === "unlink" ? { provider: identifier } : { authProfileId: identifier }),
        }),
      (result) => {
        this.applyLinks(result.links);
        if (mutationKind !== "select") {
          this.linkDraft = "";
        }
        this.notice = mutationKind === "unlink" ? "cleared" : "selected";
        void this.loadAccounts();
      },
    );
  }

  public openSignIn(): void {
    this.signIn = { providers: [], provider: "", method: "" };
    const pendingTask = this.runAction(
      "request",
      (target) =>
        target.client.request<UsersAuthConnectCatalogResult>("users.authConnect.catalog", {
          profileId: target.profileId,
        }),
      (result) => {
        this.signIn = { providers: result.providers, provider: "", method: "" };
      },
    );

    const generationScope = this.generation;
    this.catalogReceipt = {
      result: pendingTask.then(() => (this.generation === generationScope ? this.error : null)),
    };
    this.publish();
  }

  public selectProvider(selectedProviderId: string): void {
    const activeSignIn = this.signIn;
    const providerEntry = activeSignIn?.providers.find((p) => p.id === selectedProviderId);
    if (activeSignIn && providerEntry && !this.action && !this.connectFlow) {
      this.signIn = {
        ...activeSignIn,
        provider: selectedProviderId,
        method: providerEntry.methods.length === 1 ? (providerEntry.methods[0]?.id ?? "") : "",
      };
      this.publish();
    }
  }

  public startConnect() {
    const activeSignIn = this.signIn;
    const isConfigValid = activeSignIn?.providers.some(
      (p) =>
        p.id === activeSignIn.provider &&
        p.methods.some((m) => m.id === activeSignIn.method),
    );

    if (!isConfigValid || !activeSignIn) {
      return undefined;
    }

    return this.runAction(
      "request",
      (target) =>
        target.client.request<UsersAuthConnectStartResult>("users.authConnect.start", {
          profileId: target.profileId,
          provider: activeSignIn.provider,
          method: activeSignIn.method,
        }),
      (response) => {
        this.connectFlow = response;
        this.stepValue = undefined;
      },
    );
  }

  public applyConnectStatus(resultPayload: UsersAuthConnectStatusResult): void {
    if (resultPayload.status === "pending") {
      if (resultPayload.error) {
        this.error = [t("profilePage.modelAccounts.signInFailed"), formatUiError(resultPayload.error)]
          .filter(Boolean)
          .join(" ");
      }
      if (this.connectFlow) {
        if (this.connectFlow.step?.id !== resultPayload.step?.id) {
          this.stepValue = resultPayload.step?.sensitive ? undefined : resultPayload.step?.initialValue;
        }
        this.connectFlow = { ...this.connectFlow, step: resultPayload.step };
      }
      return;
    }

    this.error = null;
    this.statusUnavailable = false;
    this.stopPoll();
    this.signIn = null;
    this.connectFlow = null;
    this.stepValue = undefined;

    if (resultPayload.status === "failed") {
      this.error = t(`profilePage.modelAccounts.connectErrors.${resultPayload.reason}`);
      return;
    }

    if (resultPayload.status === "connected") {
      this.applyLinks(resultPayload.links);
      void this.loadAccounts();
    }
    this.notice = resultPayload.status;
  }

  public connectStatus(mode: "cancel" | "status") {
    const currentFlow = this.connectFlow;
    if (!currentFlow) {
      return undefined;
    }

    const commandPromise = this.runAction(
      mode === "status" ? "request" : mode,
      (target) =>
        target.client.request<UsersAuthConnectStatusResult>(`users.authConnect.${mode}`, {
          profileId: target.profileId,
          connectId: currentFlow.connectId,
        }),
      (res) => this.applyConnectStatus(res),
    );

    if (mode === "status") {
      const activeGeneration = this.generation;
      this.statusReceipt = {
        result: commandPromise.then(() => {
          if (this.generation !== activeGeneration) {
            return null;
          }
          if (this.error && this.connectFlow) {
            this.statusUnavailable = true;
            this.publish();
          }
          return this.error;
        }),
      };
      this.publish();
    }
    return commandPromise;
  }

  public answerStep(stepKey: string, payloadValue: unknown) {
    const activeFlow = this.connectFlow;
    const activeStep = activeFlow?.step;
    if (!this.connected || !activeFlow || !activeStep || activeStep.id !== stepKey || activeStep.type === "progress") {
      return undefined;
    }

    if (activeStep.sensitive) {
      this.stepValue = undefined;
    }

    return this.runAction(
      "answer",
      (target) =>
        target.client.request<UsersAuthConnectStatusResult>("users.authConnect.answer", {
          profileId: target.profileId,
          connectId: activeFlow.connectId,
          stepId: activeStep.id,
          ...(payloadValue !== undefined ? { value: payloadValue } : {}),
        }),
      (res) => this.applyConnectStatus(res),
    );
  }

  public stopPoll(): void {
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public schedulePoll(pollInterval = 2000): void {
    this.stopPoll();
    const flowInstance = this.connectFlow;
    if (!this.connected || !flowInstance || !this.target || this.action) {
      return;
    }

    const computeDelay = Math.max(0, Math.min(pollInterval, flowInstance.expiresAtMs - Date.now()));
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.pollStatus();
    }, computeDelay);
  }

  public async pollStatus(): Promise<void> {
    const activeTarget = this.target;
    const activeFlow = this.connectFlow;
    const currentCycle = this.generation;
    if (!this.connected || !activeTarget || !activeFlow || this.action) {
      return;
    }

    try {
      const statusResult = await activeTarget.client.request<UsersAuthConnectStatusResult>(
        "users.authConnect.status",
        {
          profileId: activeTarget.profileId,
          connectId: activeFlow.connectId,
        },
      );

      if (!this.isCurrent(activeTarget, currentCycle) || this.connectFlow?.connectId !== activeFlow.connectId) {
        return;
      }

      this.applyConnectStatus(statusResult);
      this.publish();

      if (this.connectFlow) {
        if (Date.now() >= activeFlow.expiresAtMs) {
          this.statusUnavailable = true;
          this.error = t("profilePage.modelAccounts.statusTimedOut");
          this.publish();
        } else {
          this.schedulePoll();
        }
      }
    } catch (failure) {
      if (this.isCurrent(activeTarget, currentCycle)) {
        this.statusUnavailable = true;
        this.error = [t("profilePage.modelAccounts.statusFailed"), formatUiError(failure)]
          .filter(Boolean)
          .join(" ");
        this.publish();
      }
    }
  }

  public get busy(): boolean {
    return !this.connected || this.inventoryLoading || this.action !== null;
  }

  public get cancelBusy(): boolean {
    return !this.connected || (this.action !== null && this.action !== "answer");
  }

  public setLinkDraft(draftText: string): void {
    this.linkDraft = draftText;
    this.publish();
  }

  public selectMethod(methodIdentifier: string): void {
    if (this.signIn && !this.action && !this.connectFlow) {
      this.signIn = { ...this.signIn, method: methodIdentifier };
      this.publish();
    }
  }

  public closeSignIn(): void {
    if (!this.action && !this.connectFlow) {
      this.signIn = null;
      this.error = null;
      this.publish();
    }
  }

  public setStepValue(stepIdentifier: string, value: unknown): void {
    if (this.connectFlow?.step?.id === stepIdentifier) {
      this.stepValue = value;
      this.publish();
    }
  }
}
