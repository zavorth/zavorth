import { createComponent, flush } from "solid-js";
import { expect, vi } from "vitest";
import { registerListener } from "../../../../../../src/shared/listeners.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import { createApplicationGateway } from "../../../../test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { i18n } from "../../../../i18n/index.ts";
import { registerDreamingEnglish } from "../../../../i18n/locales/en-dreaming.ts";
import { en } from "../../../../i18n/locales/en.ts";
import {
  createAgentMemoryDomainStore,
  type AgentMemoryDomainModel,
  type AgentMemoryTargetContract,
} from "../AgentMemoryPanelStateModel.ts";
import { AgentMemoryPanelViewComponent } from "../AgentMemoryPanelViewComponent.tsx";
import { AgentMemoryViewComponent } from "../AgentMemoryViewComponent.tsx";
import type { DreamingViewProperties } from "../AgentMemoryViewContracts.ts";

export { createDeferred };

export const DOCTOR_MEMORY_STATUS_RPC = "doctor.memory.status";
export const DOCTOR_MEMORY_DREAM_DIARY_RPC = "doctor.memory.dreamDiary";

export const fullDreamingViewAccess: DreamingViewProperties["access"] = {
  canOpenConfig: true,
  canBackfillDiary: true,
  canDedupeDreamDiary: true,
  canResetDiary: true,
  canResetGroundedShortTerm: true,
  canRepairDreamingArtifacts: true,
};

export function contextWithMockRequest(requestHandler: Parameters<typeof createTestGatewayClient>[0]) {
  const { gateway, publish } = createApplicationGateway();
  publish({
    ...gateway.snapshot,
    client: createTestGatewayClient(requestHandler),
    phase: "connected",
    hello: gatewayHelloForMethods(["config.patch"]),
    sessionKey: "main",
  });
  const configurationSubscribers = new Set<() => void>();
  const appContext = {
    gateway,
    agents: { state: { agentsList: null }, subscribe: () => () => {} },
    runtimeConfig: {
      state: {
        configForm: null,
        configSnapshot: null,
        client: gateway.snapshot.client,
        connected: true,
      },
      ensureLoaded: vi.fn(async () => undefined),
      refresh: vi.fn(async () => undefined),
      patch: vi.fn(async () => true),
      openFile: vi.fn(async () => undefined),
      lookupSchemaPath: vi.fn(async () => ({ children: [{ key: "dreaming" }] })),
      subscribe: (listener: () => void) => registerListener(configurationSubscribers, listener),
    },
  } as unknown as ApplicationContext;

  return Object.assign(appContext, {
    emit(patchData: Partial<ApplicationGatewaySnapshot>) {
      publish({ ...gateway.snapshot, ...patchData });
    },
    setConfig(configData: Record<string, unknown>) {
      appContext.runtimeConfig.state.configForm = configData;
      appContext.runtimeConfig.state.configSnapshot = { config: configData, hash: "synthetic-config-hash" };
      configurationSubscribers.forEach((notify) => notify());
    },
  });
}

export function createObservableAgentTarget(initialAgentName: string | null) {
  let targetAgentId = initialAgentName;
  const targetObservers = new Set<() => void>();
  return {
    read: () => targetAgentId,
    subscribe: (notify: () => void) => registerListener(targetObservers, notify),
    set: (nextAgentId: string | null) => {
      targetAgentId = nextAgentId;
      targetObservers.forEach((notify) => notify());
    },
    subscriberCount: () => targetObservers.size,
  };
}

export function simulateElementClick(targetRoot: HTMLElement, querySelector: string) {
  const candidateButton = targetRoot.querySelector<HTMLButtonElement>(querySelector);
  expect(candidateButton).not.toBeNull();
  candidateButton!.click();
  flush();
}

export function buildMockDiaryPayload(content: string) {
  return { found: true, path: "DREAMS.md", content };
}

export const fallbackEmptyRpcReply = (method: string) =>
  method === DOCTOR_MEMORY_STATUS_RPC ? { dreaming: null } : { found: false, path: "DREAMS.md" };

export function buildMockRpcRouter(
  mapping: Record<string, () => unknown>,
  fallback: (method: string) => unknown = fallbackEmptyRpcReply,
) {
  return vi.fn((methodName: string) => mapping[methodName]?.() ?? fallback(methodName));
}

export async function createMemoryPanelTestHarness(
  rpcReplies:
    | Parameters<typeof createTestGatewayClient>[0]
    | Record<string, () => unknown> = fallbackEmptyRpcReply,
  agentId = "main",
  helloHandshake = gatewayHelloForMethods(["config.patch"]),
) {
  const requestFunction =
    typeof rpcReplies === "function" ? vi.fn(rpcReplies) : buildMockRpcRouter(rpcReplies);
  const contextInstance = contextWithMockRequest(requestFunction);
  contextInstance.emit({ hello: helloHandshake });

  const agentTargetHandle = createObservableAgentTarget(agentId);
  let memoryStateModel!: AgentMemoryDomainModel;

  const mountedViewInstance = mountSolid(() => {
    memoryStateModel = createAgentMemoryDomainStore(contextInstance, () => agentTargetHandle);
    return createComponent(AgentMemoryPanelViewComponent, { state: memoryStateModel });
  });

  await waitForSolid(() => {
    if (agentId) {
      expect(requestFunction).toHaveBeenCalledWith(DOCTOR_MEMORY_STATUS_RPC, { agentId });
      expect(requestFunction).toHaveBeenCalledWith(DOCTOR_MEMORY_DREAM_DIARY_RPC, { agentId });
    }
    expect(memoryStateModel.view().header.refreshLoading).toBe(false);
  });

  const domContainer = mountedViewInstance.container;

  return {
    ...mountedViewInstance,
    context: contextInstance,
    agentTarget: agentTargetHandle,
    get state() {
      return memoryStateModel;
    },
    request: requestFunction,
    get dreaming() {
      return memoryStateModel.view().dreaming;
    },
    get toggle() {
      return memoryStateModel.view().toggle;
    },
    query: domContainer.querySelector.bind(domContainer),
    text: (selector: string) => domContainer.querySelector(selector)?.textContent,
    waitText: (selector: string, expectedText: string) =>
      waitForSolid(() => expect(domContainer.querySelector(selector)?.textContent).toBe(expectedText)),
    setAgentId: agentTargetHandle.set,
    click: (selectorQuery: string) => simulateElementClick(domContainer, selectorQuery),
  };
}

export function createDreamingViewPropertiesFixture(
  viewPersistence: DreamingViewProperties["viewState"],
  customOverrides: Partial<DreamingViewProperties> = {},
): DreamingViewProperties {
  const assembledFixture: DreamingViewProperties = {
    access: fullDreamingViewAccess,
    header: {
      configuredDreaming: {
        pluginId: "memory-core",
        enabled: true,
        overridden: false,
        engineOff: false,
      },
      dreamingOn: true,
      loading: false,
      canUpdateConfig: true,
      refreshLoading: false,
    },
    onRefresh: () => {},
    onSetEnabled: () => {},
    viewState: viewPersistence,
    active: true,
    selectedAgentId: "main",
    statusError: null,
    readStatus: () => null,
    readStatusData: () => ({
      shortTermCount: 0,
      promotedCount: 0,
      shortTermEntries: [],
      promotedEntries: [],
      phases: undefined,
      nextCycle: null,
      timezone: null,
    }),
    readDiary: () => assembledFixture.dreamDiaryContent,
    readImports: () => assembledFixture.wikiImportInsights,
    readOverview: () => assembledFixture.wikiOverview,
    modeSaving: false,
    dreamDiaryLoading: false,
    dreamDiaryActionLoading: false,
    dreamDiaryActionMessage: null,
    dreamDiaryActionArchivePath: null,
    dreamDiaryContent: null,
    memoryWikiEnabled: true,
    wikiImportInsightsLoading: false,
    wikiImportInsights: null,
    wikiOverviewLoading: false,
    wikiOverview: null,
    onRefreshDiary: () => {},
    onRefreshImports: () => {},
    onRefreshWikiOverview: () => {},
    onOpenConfig: async () => {},
    onOpenWikiPage: async () => {},
    onCloseWikiPreview: () => {},
    wikiPreview: null,
    onBackfillDiary: () => {},
    onCopyDreamingArchivePath: () => {},
    onDedupeDreamDiary: () => {},
    onResetDiary: () => {},
    onResetGroundedShortTerm: () => {},
    onRepairDreamingArtifacts: () => {},
    onViewStateChange: (updater) => updater(viewPersistence),
    ...customOverrides,
  };
  return assembledFixture;
}

export function setupDreamingTestI18n(): () => void {
  i18n.registerTranslation("en", { ...en, ...registerDreamingEnglish.catalog });
  return () => i18n.registerTranslation("en", en);
}

const activeContainerMountRegistry = new WeakMap<HTMLElement, () => void>();

export function mountDreamingViewIntoContainer(
  properties: DreamingViewProperties,
  targetContainer: HTMLElement,
) {
  activeContainerMountRegistry.get(targetContainer)?.();
  const mountResult = mountSolid(
    () => createComponent(AgentMemoryViewComponent, properties),
    {
      container: targetContainer,
    },
  );
  activeContainerMountRegistry.set(targetContainer, mountResult.unmount);
  flush();
}
