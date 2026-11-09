import { vi } from "vitest";
import type {
  UserProfile,
  UsersSelfResult,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { createAgentSelectionCapability } from "../../../../app/agent-selection.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import type { AuthenticatedUser } from "../../../../app/user-profile.ts";
import {
  createApplicationGatewaySnapshot,
  hiddenScopeUpgradeCapability,
} from "../../../../test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createSolidApplicationContextProvider } from "../../../../test-helpers/solid-application-context.tsx";
import { ProfilePage } from "../ui/ProfilePageComponent.tsx";

export function createConnectedContext(
  requestMock: GatewayBrowserClient["request"],
  selfUser: AuthenticatedUser | null = null,
) {
  let activeSnapshot: ApplicationGatewaySnapshot = createApplicationGatewaySnapshot({
    client: createTestGatewayClient(requestMock),
    phase: "connected",
    assistantAgentId: "main",
    sessionKey: "agent:main:main",
    selfUser,
  });

  const snapshotListeners = new Set<(next: ApplicationGatewaySnapshot) => void>();
  const routeListeners = new Set<() => void>();
  const dummySubscribe = () => () => undefined;

  const baseApplicationContext = {
    router: {
      subscribe(listener: () => void) {
        routeListeners.add(listener);
        return () => routeListeners.delete(listener);
      },
    },
    scopeUpgrade: hiddenScopeUpgradeCapability,
    runtimeConfig: { subscribe: dummySubscribe, state: {}, ensureLoaded: async () => undefined },
    gateway: {
      connect: vi.fn(),
      get snapshot() {
        return activeSnapshot;
      },
      connection: {
        gatewayUrl: window.location.origin.replace(/^http/u, "ws"),
        token: "",
        bootstrapToken: "",
        password: "",
      },
      subscribe(listener: (next: ApplicationGatewaySnapshot) => void) {
        snapshotListeners.add(listener);
        return () => snapshotListeners.delete(listener);
      },
      subscribeEvents: dummySubscribe,
      async loadSelfProfile() {
        if (!activeSnapshot.selfUser || !activeSnapshot.client || activeSnapshot.phase !== "connected") {
          return null;
        }
        const response = await activeSnapshot.client.request<UsersSelfResult>("users.self", {});
        return response.profile;
      },
      updateSelfUser(userPatch: Partial<Omit<AuthenticatedUser, "id">>) {
        if (!activeSnapshot.selfUser) {
          return;
        }
        activeSnapshot = { ...activeSnapshot, selfUser: { ...activeSnapshot.selfUser, ...userPatch } };
        for (const listener of snapshotListeners) {
          listener(activeSnapshot);
        }
      },
    },
    agents: {
      state: { agentsList: null },
      ensureList: async () => null,
      subscribe: dummySubscribe,
    },
    agentIdentity: {
      get: () => null,
      ensure: async () => undefined,
      subscribe: dummySubscribe,
    },
    config: {
      current: {
        assistantIdentity: {
          name: "Zavorth",
          avatar: null,
          avatarStatus: null,
          avatarReason: null,
        },
      },
      subscribe: dummySubscribe,
    },
    basePath: "",
    navigate: vi.fn(),
  } as unknown as Omit<ApplicationContext, "settingsAgentSelection">;

  const fullContext: ApplicationContext = {
    ...baseApplicationContext,
    settingsAgentSelection: createAgentSelectionCapability(
      baseApplicationContext.gateway,
      baseApplicationContext.agents,
      undefined,
      undefined,
      { requireConfiguredAgent: true },
    ),
  };

  return {
    context: fullContext,
    emitNavigation() {
      for (const listener of routeListeners) {
        listener();
      }
    },
    emitSnapshot(patchSnapshot: Partial<ApplicationGatewaySnapshot>) {
      activeSnapshot = { ...activeSnapshot, ...patchSnapshot };
      for (const listener of snapshotListeners) {
        listener(activeSnapshot);
      }
    },
    emitHello(helloPayload: ApplicationGatewaySnapshot["hello"]) {
      activeSnapshot = { ...activeSnapshot, hello: helloPayload };
      for (const listener of snapshotListeners) {
        listener(activeSnapshot);
      }
    },
    emitConnected(isConnected: boolean) {
      activeSnapshot = { ...activeSnapshot, phase: isConnected ? "connected" : "reconnecting" };
      for (const listener of snapshotListeners) {
        listener(activeSnapshot);
      }
    },
  };
}

export const modelAccountProfile: UserProfile = {
  id: "profile-1",
  displayName: "Ada",
  avatarMime: null,
  mergedInto: null,
  createdAt: 1,
  updatedAt: 2,
  emails: ["ada@example.test"],
  githubIdentity: null,
  hasAvatar: false,
};

export type ProfilePageElement = HTMLElement & { unmount(): void };

export function mountProfilePage(appContext: ApplicationContext): ProfilePageElement {
  const provider = createSolidApplicationContextProvider(appContext);
  const solidView = mountSolid(() => <ProfilePage />, { wrapper: provider.wrapper });
  return Object.assign(solidView.container, { unmount: solidView.unmount });
}
