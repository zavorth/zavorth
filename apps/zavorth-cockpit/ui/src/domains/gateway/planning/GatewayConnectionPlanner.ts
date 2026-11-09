/// <reference lib="es2026.typedarrays" />

import {
  buildGatewayConnectAuth,
  buildDeviceAuthPayload,
  GATEWAY_CLIENT_MODES,
  GATEWAY_CLIENT_NAMES,
  resolveGatewayConnectScopes,
  resolveModelCatalogConnect,
  selectGatewayConnectAuth,
  MIN_CLIENT_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
  type ConnectParams,
  type GatewayClientMode,
  type GatewayClientName,
  type GatewayConnectAuthSelection,
  type GatewayProtocolRequestTiming,
  type EventFrame,
  type HelloOk,
} from "@zavorth/gateway-client/browser";
import {
  CONTROL_UI_OWNER_BOOTSTRAP_PROFILE_HINT,
  type ControlUiBootstrapProfileHint,
} from "../../../../../src/gateway/control-ui-bootstrap-contract.js";
import {
  BOOTSTRAP_HANDOFF_OPERATOR_SCOPES,
  CONTROL_UI_OWNER_BOOTSTRAP_OPERATOR_SCOPES,
} from "../../../../../src/shared/device-bootstrap-profile.js";
import { roleScopesAllow } from "../../../../../src/shared/operator-scope-compat.js";
import type {
  NativeGatewayAuthorization,
  NativeGatewayConnectAuth,
} from "../../../app/native-gateway-auth.ts";
import { isNativeMobileHost } from "../../../app/native-web-chrome.ts";
import { i18n } from "../../../i18n/index.ts";
import {
  loadDeviceAuthToken,
  loadOrCreateDeviceIdentity,
  signDevicePayload,
} from "../../../lib/nodes/index.ts";
import {
  isTrustedRetryEndpoint,
  type GatewayBrowserCloseInfo,
} from "./GatewayConnectionErrors.ts";

export type GatewayControlUiPluginTab = NonNullable<HelloOk["controlUiTabs"]>[number];
export type GatewayControlUiPluginWidgetKind = NonNullable<HelloOk["controlUiWidgetKinds"]>[number];
export type GatewayHelloOk = Omit<HelloOk, "server" | "features" | "snapshot" | "policy"> & {
  server?: Partial<HelloOk["server"]>;
  features?: Partial<HelloOk["features"]>;
  snapshot?: Partial<HelloOk["snapshot"]>;
  policy?: Partial<HelloOk["policy"]>;
};

export type GatewayBrowserConnectOptions = {
  includeSessionMessageBodies?: boolean;
  url: string;
  nativeConnectAuth?: NativeGatewayConnectAuth;
  token?: string;
  bootstrapToken?: string;
  bootstrapProfile?: ControlUiBootstrapProfileHint;
  password?: string;
  clientName?: GatewayClientName;
  clientVersion?: string;
  clientBuildId?: string;
  platform?: string;
  deviceFamily?: string;
  mode?: GatewayClientMode;
  instanceId?: string;
  scopes?: string[];
  modelCatalog?: ConnectParams["modelCatalog"];
};

export type GatewayBrowserClientOptions = GatewayBrowserConnectOptions & {
  offlineRecoveryScope?: string;
  onHello?: (hello: GatewayHelloOk) => void;
  onEvent?: (evt: EventFrame) => void;
  onClose?: (info: GatewayBrowserCloseInfo) => void;
  onConnecting?: () => void;
  onReconnectScheduled?: (delayMs: number) => void;
  onGap?: (info: { expected: number; received: number }) => void;
  onRequestTiming?: (timing: GatewayProtocolRequestTiming) => void;
  onRecoveryScopeChange?: () => void;
};

export type GatewayEventListener = (evt: EventFrame) => void;

export const CONTROL_UI_OPERATOR_ROLE = "operator";

export const CONTROL_UI_OPERATOR_SCOPES = [
  "operator.admin",
  "operator.read",
  "operator.write",
  "operator.approvals",
  "operator.questions",
  "operator.pairing",
] as const;

export type ConnectPlan = {
  generation: number;
  params: ConnectParams;
  explicitGatewayToken?: string;
  selectedAuth: GatewayConnectAuthSelection;
  deviceIdentity: Awaited<ReturnType<typeof loadOrCreateDeviceIdentity>> | null;
};

function resolveHostDeviceFamily(): string | undefined {
  if (navigator.platform !== "MacIntel") {
    return undefined;
  }
  return navigator.maxTouchPoints > 1 || /iPad/u.test(navigator.userAgent) ? "iPad" : "Mac";
}

if (typeof (Uint8Array.prototype as any).toHex !== "function") {
  (Uint8Array.prototype as any).toHex = function (): string {
    return Array.from(this, (b: number) => b.toString(16).padStart(2, "0")).join("");
  };
}

export function bytesToHexString(rawBytes: Uint8Array): string {
  if (typeof (rawBytes as any).toHex === "function") {
    return (rawBytes as any).toHex();
  }
  return Array.from(rawBytes, (byteValue) => byteValue.toString(16).padStart(2, "0")).join("");
}

export async function deriveLegacyV4RecoveryScope(material: string | undefined): Promise<string> {
  if (!material || typeof crypto === "undefined" || !crypto.subtle) {
    return "";
  }
  try {
    const computedDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
    return bytesToHexString(new Uint8Array(computedDigest));
  } catch {
    return "";
  }
}

export function selectBrowserGatewayConnectAuth(
  clientOptions: GatewayBrowserConnectOptions,
  identityParams: { role: string; deviceId: string },
  isRemoteIngress: boolean,
  hasPendingDeviceTokenRetry: boolean,
): GatewayConnectAuthSelection {
  if (isRemoteIngress) {
    return {};
  }
  const persistedEntry = loadDeviceAuthToken({
    deviceId: identityParams.deviceId,
    gatewayUrl: clientOptions.url,
    role: identityParams.role,
  });
  const storedScopeList = persistedEntry?.scopes ?? [];
  const storedTokenGrantsRead =
    identityParams.role !== CONTROL_UI_OPERATOR_ROLE ||
    roleScopesAllow({
      role: identityParams.role,
      requestedScopes: ["operator.sessions.read"],
      allowedScopes: storedScopeList,
    });

  return selectGatewayConnectAuth({
    token: clientOptions.token,
    bootstrapToken: clientOptions.bootstrapToken,
    password: clientOptions.password,
    storedToken: storedTokenGrantsRead ? persistedEntry?.token : undefined,
    storedScopes: persistedEntry?.scopes,
    pendingDeviceTokenRetry: hasPendingDeviceTokenRetry,
    trustedDeviceTokenRetry: isTrustedRetryEndpoint(clientOptions.url),
    preferBootstrapToken: true,
  });
}

export async function buildBrowserGatewayConnectPlan({
  opts,
  connectNonce,
  connectChallengeTs,
  generation,
  serverCapabilities,
  nativeSignal,
  selectAuth,
}: {
  opts: GatewayBrowserConnectOptions;
  connectNonce: string | null;
  connectChallengeTs: number | null | undefined;
  generation: number;
  serverCapabilities: readonly string[];
  nativeSignal: AbortSignal;
  selectAuth: (input: { role: string; deviceId: string }) => GatewayConnectAuthSelection;
}): Promise<ConnectPlan> {
  const primaryRole = CONTROL_UI_OPERATOR_ROLE;
  const detectedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;

  let resolvedClientInfo: ConnectParams["client"] = {
    id: opts.clientName ?? GATEWAY_CLIENT_NAMES.CONTROL_UI,
    version: opts.clientVersion ?? "control-ui",
    buildId: opts.clientBuildId,
    platform: opts.platform ?? navigator.platform ?? "web",
    deviceFamily:
      opts.deviceFamily ?? (opts.platform === undefined ? resolveHostDeviceFamily() : undefined),
    mode: opts.mode ?? GATEWAY_CLIENT_MODES.WEBCHAT,
    instanceId: opts.instanceId,
    ...(detectedTimeZone ? { timeZone: detectedTimeZone } : {}),
  };

  const directToken = opts.token?.trim() || undefined;
  const directPassword = opts.password?.trim() || undefined;

  let chosenAuth: GatewayConnectAuthSelection = {
    authToken: directToken,
    authPassword: directPassword,
  };

  let nativeAuthorization: NativeGatewayAuthorization | undefined;
  if (opts.nativeConnectAuth) {
    if (
      !connectNonce ||
      typeof connectChallengeTs !== "number" ||
      !Number.isSafeInteger(connectChallengeTs)
    ) {
      throw new Error("The Gateway did not provide a valid native authentication challenge.");
    }
    nativeAuthorization = await opts.nativeConnectAuth({
      gatewayUrl: opts.url,
      nonce: connectNonce,
      signedAt: connectChallengeTs,
      signal: nativeSignal,
    });
    nativeSignal.throwIfAborted();
    resolvedClientInfo = {
      ...nativeAuthorization.client,
      buildId: opts.clientBuildId,
      ...(detectedTimeZone ? { timeZone: detectedTimeZone } : {}),
    };
    chosenAuth = {
      authToken: nativeAuthorization.auth.token,
      authPassword: nativeAuthorization.auth.password,
      resolvedDeviceToken: nativeAuthorization.auth.deviceToken,
    };
  }

  const hostDeviceIdentity = nativeAuthorization ? null : await loadOrCreateDeviceIdentity().catch(() => null);
  if (hostDeviceIdentity) {
    chosenAuth = selectAuth({ role: primaryRole, deviceId: hostDeviceIdentity.deviceId });
  }

  if (!nativeAuthorization) {
    chosenAuth.authPassword ??= chosenAuth.authToken;
  }

  const effectiveScopes =
    nativeAuthorization?.scopes ??
    resolveGatewayConnectScopes({
      requestedScopes: chosenAuth.authBootstrapToken
        ? opts.bootstrapProfile === CONTROL_UI_OWNER_BOOTSTRAP_PROFILE_HINT
          ? [...CONTROL_UI_OWNER_BOOTSTRAP_OPERATOR_SCOPES]
          : [...BOOTSTRAP_HANDOFF_OPERATOR_SCOPES]
        : opts.scopes,
      usingStoredDeviceToken: chosenAuth.usingStoredDeviceToken,
      storedScopes: chosenAuth.storedScopes,
      defaultScopes: CONTROL_UI_OPERATOR_SCOPES,
    });

  let deviceSignatureRecord = nativeAuthorization?.device;
  if (hostDeviceIdentity) {
    if (connectChallengeTs === null) {
      throw new Error("gateway connect challenge timestamp invalid");
    }
    const signatureTimestamp = connectChallengeTs ?? Date.now();
    const nonceValue = connectNonce ?? "";
    const verificationPayload = buildDeviceAuthPayload({
      deviceId: hostDeviceIdentity.deviceId,
      clientId: resolvedClientInfo.id,
      clientMode: resolvedClientInfo.mode,
      role: primaryRole,
      scopes: effectiveScopes,
      signedAtMs: signatureTimestamp,
      token: chosenAuth.signatureToken ?? null,
      nonce: nonceValue,
    });
    const generatedSignature = await signDevicePayload(hostDeviceIdentity.privateKey, verificationPayload);
    deviceSignatureRecord = {
      id: hostDeviceIdentity.deviceId,
      publicKey: hostDeviceIdentity.publicKey,
      signature: generatedSignature,
      signedAt: signatureTimestamp,
      nonce: nonceValue,
    };
  }

  return {
    generation,
    params: {
      minProtocol: MIN_CLIENT_PROTOCOL_VERSION,
      maxProtocol: PROTOCOL_VERSION,
      client: resolvedClientInfo,
      role: primaryRole,
      scopes: effectiveScopes,
      device: deviceSignatureRecord,
      ...(!nativeAuthorization && opts.includeSessionMessageBodies
        ? { includeSessionMessageBodies: true }
        : {}),
      ...resolveModelCatalogConnect({
        get modelCatalog() {
          return opts.modelCatalog;
        },
        serverCapabilities,
        caps: [
          "agent-kind",
          "approvals",
          "task-suggestions",
          "terminal-offset-seq",
          "terminal-session-metadata",
          "terminal-upload-path-style",
          "tool-events",
          "chat-only-assistant-text",
          "chat-queue-status",
          "hello-health-on-demand",
          "health-summary",
          "hello-presence-self",
          "session-scoped-events",
          "presence-deltas",
          ...(!nativeAuthorization
            ? ["session-row-deltas", "session-event-field-refs", "roster-message-bodies-optional"]
            : []),
          "inline-widgets",
          "model-selection-policy",
          "model-wait-status",
          ...(!isNativeMobileHost() ? ["ui-agent-github-settings", "ui-commands"] : []),
          "ultrafast",
          "usage-refreshing",
        ],
      }),
      auth: nativeAuthorization?.auth ?? buildGatewayConnectAuth(chosenAuth),
      userAgent: navigator.userAgent,
      locale: i18n.getRequestedLocale(),
    },
    explicitGatewayToken: nativeAuthorization ? undefined : directToken,
    selectedAuth: chosenAuth,
    deviceIdentity: hostDeviceIdentity,
  };
}
