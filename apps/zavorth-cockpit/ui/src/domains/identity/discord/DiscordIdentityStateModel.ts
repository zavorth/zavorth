import {
  GATEWAY_OWNER_PROFILE_ID,
  type UsersChannelIdentityParams,
  type UsersChannelIdentityResult,
} from "../../../../../packages/gateway-protocol/src/schema/users.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationGatewaySnapshot } from "../../../app/context.ts";
import { hasOperatorSelfReadAccess } from "../../../app/operator-access.ts";
import { t } from "../../../i18n/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { reserveExternalWindowForDeferredNavigation } from "../../../lib/open-external-url.ts";

export interface SovereignDiscordFlowSession {
  readonly requestId: string;
  readonly accountId: string;
  readonly nonce: string;
  readonly url: string;
}

export class DiscordIdentityState {
  public accounts: NonNullable<UsersChannelIdentityResult["accounts"]> = [];
  public accountId = "";
  public error: string | null = null;
  public loading = false;
  public busy = false;
  public available = false;
  public flow: SovereignDiscordFlowSession | null = null;

  private gatewayClient: GatewayBrowserClient | null = null;
  private operatorProfileId: string | null = null;
  private networkConnectionId: string | null = null;
  private operationalGeneration = 0;
  private pollingTimer: ReturnType<typeof setTimeout> | undefined;

  public constructor(public readonly publish: () => void) {}

  public get selected() {
    return this.accounts.find((entry) => entry.accountId === this.accountId);
  }

  public sync(networkSnapshot: ApplicationGatewaySnapshot): void {
    const activeProfileId = networkSnapshot.selfUser?.id ?? null;
    const activeConnectionId = networkSnapshot.hello?.server?.connId ?? null;
    const isServiceAvailable =
      networkSnapshot.phase === "connected" &&
      Boolean(activeProfileId) &&
      activeProfileId !== GATEWAY_OWNER_PROFILE_ID &&
      hasOperatorSelfReadAccess(networkSnapshot.hello?.auth ?? null);

    const isStateUnchanged =
      this.gatewayClient === networkSnapshot.client &&
      this.operatorProfileId === activeProfileId &&
      this.networkConnectionId === activeConnectionId &&
      this.available === isServiceAvailable;

    if (isStateUnchanged) {
      return;
    }

    this.dispose();
    this.gatewayClient = networkSnapshot.client;
    this.operatorProfileId = activeProfileId;
    this.networkConnectionId = activeConnectionId;
    this.available = isServiceAvailable;
    this.accounts = [];
    this.accountId = "";
    this.error = null;
    this.busy = false;
    this.loading = false;

    if (isServiceAvailable) {
      void this.load();
    }
    this.publish();
  }

  private terminateActiveFlow(): void {
    clearTimeout(this.pollingTimer);
    if (this.flow) {
      document.cookie = `zavorth-channel-link-${this.flow.nonce}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
    this.flow = null;
  }

  public dispose(): void {
    this.operationalGeneration++;
    const orphanedFlow = this.flow;
    this.terminateActiveFlow();

    if (orphanedFlow && this.gatewayClient) {
      void this.gatewayClient
        .request("users.channelIdentity", {
          action: "cancel",
          channelId: "discord",
          accountId: orphanedFlow.accountId,
          requestId: orphanedFlow.requestId,
        })
        .catch(() => {});
    }

    this.gatewayClient = null;
    this.available = false;
  }

  private invokeChannelRequest(requestParameters: UsersChannelIdentityParams) {
    if (!this.gatewayClient || !this.available) {
      throw new Error(t("profilePage.discord.reconnect"));
    }
    return this.gatewayClient.request<UsersChannelIdentityResult>(
      "users.channelIdentity",
      requestParameters,
    );
  }

  public async load(): Promise<void> {
    const requestCycle = this.operationalGeneration;
    this.loading = true;
    this.publish();

    try {
      const response = await this.invokeChannelRequest({
        action: "status",
        channelId: "discord",
      });

      if (requestCycle !== this.operationalGeneration) {
        return;
      }

      this.accounts = response.accounts ?? [];
      if (!this.selected) {
        this.accountId = this.accounts[0]?.accountId ?? "";
      }
      this.error = null;
    } catch (failure) {
      if (requestCycle === this.operationalGeneration) {
        this.error = formatUiError(failure);
      }
    } finally {
      if (requestCycle === this.operationalGeneration) {
        this.loading = false;
        this.publish();
      }
    }
  }

  public async connect(): Promise<void> {
    if (this.busy || !this.selected?.available || this.flow) {
      return;
    }

    const requestCycle = this.operationalGeneration;
    const selectedAccountId = this.accountId;
    const securityNonce = crypto.randomUUID();
    const cookieIdentifier = `zavorth-channel-link-${securityNonce}`;

    document.cookie = `${cookieIdentifier}=${securityNonce}; Path=/; Max-Age=300; SameSite=Lax${
      location.protocol === "https:" ? "; Secure" : ""
    }`;

    const auxiliaryWindow = reserveExternalWindowForDeferredNavigation();
    this.busy = true;
    this.error = null;
    this.publish();

    try {
      const payload = await this.invokeChannelRequest({
        action: "start",
        channelId: "discord",
        accountId: selectedAccountId,
        browserNonce: securityNonce,
      });

      if (requestCycle !== this.operationalGeneration) {
        auxiliaryWindow?.close();
        return;
      }

      if (!payload.requestId || !payload.authorizationUrl) {
        throw new Error(t("profilePage.discord.startFailed"));
      }

      this.flow = {
        requestId: payload.requestId,
        accountId: selectedAccountId,
        nonce: securityNonce,
        url: payload.authorizationUrl,
      };

      if (auxiliaryWindow) {
        auxiliaryWindow.location.href = payload.authorizationUrl;
      }

      this.pollingTimer = setTimeout(() => void this.poll(), 1500);
    } catch (failure) {
      auxiliaryWindow?.close();
      if (requestCycle === this.operationalGeneration) {
        this.error = formatUiError(failure);
      }
    } finally {
      if (!this.flow || this.flow.nonce !== securityNonce) {
        document.cookie = `${cookieIdentifier}=; Path=/; Max-Age=0; SameSite=Lax`;
      }
      if (requestCycle === this.operationalGeneration) {
        this.busy = false;
        this.publish();
      }
    }
  }

  private async poll(): Promise<void> {
    const activeFlow = this.flow;
    const requestCycle = this.operationalGeneration;
    if (!activeFlow) {
      return;
    }

    try {
      const outcome = await this.invokeChannelRequest({
        action: "poll",
        channelId: "discord",
        accountId: activeFlow.accountId,
        requestId: activeFlow.requestId,
      });

      if (requestCycle !== this.operationalGeneration || this.flow !== activeFlow) {
        return;
      }

      if (outcome.status === "pending") {
        this.pollingTimer = setTimeout(() => void this.poll(), 1500);
        return;
      }

      this.terminateActiveFlow();
      if (outcome.status === "linked") {
        await this.load();
      } else {
        this.error = outcome.message ?? t("profilePage.discord.incomplete");
      }
    } catch (failure) {
      if (requestCycle === this.operationalGeneration && this.flow === activeFlow) {
        this.terminateActiveFlow();
        this.error = formatUiError(failure);
      }
    }

    if (requestCycle === this.operationalGeneration) {
      this.publish();
    }
  }

  public async mutate(mutationKind: "disconnect" | "cancel"): Promise<void> {
    if (this.busy) {
      return;
    }

    const requestCycle = this.operationalGeneration;
    const activeFlow = this.flow;
    this.busy = true;
    this.error = null;
    this.publish();

    try {
      if (mutationKind === "cancel" && activeFlow) {
        await this.invokeChannelRequest({
          action: mutationKind,
          channelId: "discord",
          accountId: activeFlow.accountId,
          requestId: activeFlow.requestId,
        });
      } else if (mutationKind === "disconnect") {
        await this.invokeChannelRequest({
          action: mutationKind,
          channelId: "discord",
          accountId: this.accountId,
        });
      }

      if (requestCycle !== this.operationalGeneration) {
        return;
      }

      this.terminateActiveFlow();
      await this.load();
    } catch (failure) {
      if (requestCycle === this.operationalGeneration) {
        this.error = formatUiError(failure);
      }
    } finally {
      if (requestCycle === this.operationalGeneration) {
        this.busy = false;
        this.publish();
      }
    }
  }
}
