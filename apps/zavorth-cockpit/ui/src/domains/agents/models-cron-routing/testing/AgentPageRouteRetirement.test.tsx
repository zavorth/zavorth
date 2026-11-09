/* @vitest-environment jsdom */

import { createRouter, definePage } from "@zavorth/uirouter";
import { createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { SkillStatusReport } from "../../../../api/types.ts";
import type { RouteId } from "../../../../app-route-paths.ts";
import type { SolidRouteProps } from "../../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../../app/context.ts";
import { RouterOutlet } from "../../../../app/router-outlet.tsx";
import { configSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { ApplicationProvider } from "../../../../lib/reactive/context.ts";
import {
  agentsCapability,
  agentsList,
  agentsRouteData,
  completeContext,
  gateway,
  pageContext,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { AgentsPage } from "../../../../pages/agents/agents-page.tsx";
import * as avatarImage from "../../../../pages/agents/avatar-image.ts";
import type { GeneratedAvatar } from "../../../../pages/agents/avatar-picker.tsx";
import { createSkill } from "../../../../pages/skills/view.test-support.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import type { AgentsRouteData } from "../AgentRouteContracts.ts";

afterEach(() => vi.restoreAllMocks());

function setupAgentsRouteHarness(
  baseContext: ApplicationContext,
  routeData: AgentsRouteData,
  destinationText: string,
  leaveButtonCaption = "Leave Agents",
) {
  const routerInstance = createRouter<
    RouteId,
    ApplicationContext,
    { renderSolid: (props: SolidRouteProps) => ReturnType<typeof AgentsPage> }
  >({
    routes: [
      definePage({
        id: "agents",
        path: "/settings/agents",
        component: () => ({ renderSolid: () => <AgentsPage routeData={routeData} /> }),
      }),
      definePage({
        id: "about",
        path: "/next",
        component: () => ({ renderSolid: () => <section>{destinationText}</section> }),
      }),
    ],
  });

  const augmentedContext: ApplicationContext = { ...baseContext, router: routerInstance };
  const mountedFixture = mountSolid(() => (
    <ApplicationProvider value={augmentedContext}>
      <button onClick={() => void routerInstance.navigate("about", augmentedContext)}>
        {leaveButtonCaption}
      </button>
      <RouterOutlet router={routerInstance} retryContext={augmentedContext} />
    </ApplicationProvider>
  ));

  return { router: routerInstance, context: augmentedContext, mounted: mountedFixture };
}

it("exits Agents via RouterOutlet while an in-flight identity write resolves in background", async () => {
  const saveDeferred = createDeferred<object>();
  const requestHandlerSpy = vi.fn((calledMethod: string) => {
    if (calledMethod === "models.list") {
      return { models: [] };
    }
    if (calledMethod === "agents.update") {
      return saveDeferred.promise;
    }
    throw new Error(`Unexpected request: ${calledMethod}`);
  });

  const clientInstance = createTestGatewayClient(requestHandlerSpy);
  const activeGateway = gateway(snapshot(clientInstance));
  const agentService = agentsCapability(async () => ({ agentId: "main", workspace: "", files: [] }));
  const baseContext = pageContext(activeGateway, agentService);
  completeContext(baseContext);

  const invalidateSpy = vi.fn();
  baseContext.agentIdentity.invalidate = invalidateSpy;
  baseContext.runtimeConfig.runExternalMutation = async (actionTask) => ({
    ok: true as const,
    value: await actionTask(clientInstance),
    refresh: { ok: true as const },
  });

  const routeData = {
    ...agentsRouteData(activeGateway, agentsList, "main", baseContext.settingsAgentSelection),
    panel: "overview" as const,
  };

  const { router, context, mounted } = setupAgentsRouteHarness(
    baseContext,
    routeData,
    "Identity destination body",
  );

  try {
    await router.navigate("agents", context);
    const displayNameInput = await waitForSolid(() =>
      mounted.getByRole<HTMLInputElement>("textbox", { name: "Display name" }),
    );

    displayNameInput.focus();
    displayNameInput.value = "Saved after departure";
    displayNameInput.dispatchEvent(new Event("input", { bubbles: true }));
    displayNameInput.blur();

    await waitForSolid(() =>
      expect(requestHandlerSpy).toHaveBeenCalledWith("agents.update", {
        agentId: "main",
        name: "Saved after departure",
      }),
    );

    mounted.getByRole("button", { name: "Leave Agents" }).click();
    await waitForSolid(() => mounted.getByText("Identity destination body", { exact: true }));

    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(mounted.queryByRole("textbox", { name: "Display name" })).toBeNull();
    expect(invalidateSpy).not.toHaveBeenCalled();

    saveDeferred.resolve({});
    await waitForSolid(() => expect(invalidateSpy).toHaveBeenCalledWith(["main"]));
    expect(mounted.getByText("Identity destination body", { exact: true })).toBeTruthy();
    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(requestHandlerSpy.mock.calls.filter(([m]) => m === "agents.update")).toHaveLength(1);
  } finally {
    saveDeferred.resolve({});
    mounted.unmount();
    router.stop();
  }
});

it("exits Agents via RouterOutlet while default agent config mutation persists", async () => {
  const saveDeferred = createDeferred();
  let serverConfig = {
    agents: {
      defaults: { systemAgent: { agentId: "main" } },
      entries: { main: {}, research: {} },
    },
  };
  let configHash = "initial";

  const requestHandlerSpy = vi.fn((calledMethod: string, callParams?: unknown) => {
    if (calledMethod === "models.list") {
      return { models: [] };
    }
    if (calledMethod === "config.get") {
      return configSnapshot(serverConfig, configHash, JSON.stringify(serverConfig));
    }
    if (calledMethod === "config.set") {
      const { raw } = callParams as { raw: string };
      return saveDeferred.promise.then(() => {
        serverConfig = JSON.parse(raw);
        configHash = "saved";
        return { config: serverConfig, hash: configHash };
      });
    }
    throw new Error(`Unexpected request: ${calledMethod}`);
  });

  const clientInstance = createTestGatewayClient(requestHandlerSpy);
  const activeGateway = gateway(snapshot(clientInstance));
  const runtimeConfigCapability = createRuntimeConfigCapability(activeGateway);
  const customRoster = {
    ...agentsList,
    agents: [...agentsList.agents, { id: "research", name: "Research" }],
  };

  const agentService = agentsCapability(async () => ({ agentId: "research", workspace: "", files: [] }));
  agentService.state.agentsList = customRoster;

  const baseContext: ApplicationContext = {
    ...pageContext(activeGateway, agentService),
    runtimeConfig: runtimeConfigCapability,
  };
  completeContext(baseContext);

  const routeData = {
    ...agentsRouteData(activeGateway, customRoster, "research", baseContext.settingsAgentSelection),
    panel: "overview" as const,
  };

  const { router, context, mounted } = setupAgentsRouteHarness(
    baseContext,
    routeData,
    "Default destination body",
  );

  try {
    await runtimeConfigCapability.ensureLoaded();
    await router.navigate("agents", context);

    const findMenuItem = () =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((el) =>
        /^(Set default|Saving)/.test(el.textContent?.trim() ?? ""),
      );

    const menuTrigger = await waitForSolid(() => {
      const el = mounted.container.querySelector<HTMLButtonElement>(".agents-page-menu__trigger");
      expect(el).not.toBeNull();
      return el!;
    });
    menuTrigger.click();

    const targetControl = await waitForSolid(() => {
      expect(findMenuItem()?.textContent).toContain("Set default");
      return findMenuItem()!;
    });

    targetControl.click();
    await waitForSolid(() =>
      expect(requestHandlerSpy.mock.calls.filter(([m]) => m === "config.set")).toHaveLength(1),
    );
    await waitForSolid(() => expect(findMenuItem()?.textContent).toContain("Saving"));
    expect(
      findMenuItem()?.getAttribute("aria-disabled") === "true" || findMenuItem()?.disabled === true,
    ).toBe(true);

    mounted.getByRole("button", { name: "Leave Agents" }).click();
    await waitForSolid(() => mounted.getByText("Default destination body", { exact: true }));

    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(serverConfig.agents.defaults.systemAgent.agentId).toBe("main");

    saveDeferred.resolve();
    await waitForSolid(() => expect(runtimeConfigCapability.state.configSaving).toBe(false));

    expect(serverConfig.agents.defaults.systemAgent.agentId).toBe("research");
    expect(runtimeConfigCapability.state.configSnapshot?.hash).toBe("saved");
    expect(mounted.getByText("Default destination body", { exact: true })).toBeTruthy();
    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
  } finally {
    saveDeferred.resolve();
    mounted.unmount();
    router.stop();
    runtimeConfigCapability.dispose();
  }
});

it("exits Agents via RouterOutlet while an admitted file write settles", async () => {
  const saveDeferred = createDeferred();
  let persistentContent = "Original instructions";

  const assembleFilePayload = () => ({
    agentId: "main",
    workspace: "/synthetic/garden",
    file: {
      name: "AGENTS.md",
      path: "/synthetic/garden/AGENTS.md",
      missing: false,
      content: persistentContent,
      hash: "a".repeat(64),
    },
  });

  const requestHandlerSpy = vi.fn((methodName: string, callParams?: unknown) => {
    if (methodName === "models.list") {
      return { models: [] };
    }
    if (methodName === "agents.files.get") {
      return assembleFilePayload();
    }
    if (methodName === "agents.files.set") {
      const { content } = callParams as { content: string };
      return saveDeferred.promise.then(() => {
        persistentContent = content;
        return assembleFilePayload();
      });
    }
    throw new Error(`Unexpected request: ${methodName}`);
  });

  const clientInstance = createTestGatewayClient(requestHandlerSpy);
  const activeGateway = gateway({
    ...snapshot(clientInstance),
    hello: gatewayHelloForMethods(["agents.files.set"]),
  });

  const agentService = agentsCapability(async () => ({
    agentId: "main",
    workspace: "/synthetic/garden",
    files: [assembleFilePayload().file],
  }));

  const baseContext = pageContext(activeGateway, agentService);
  completeContext(baseContext);

  const routeData = agentsRouteData(
    activeGateway,
    agentsList,
    "main",
    baseContext.settingsAgentSelection,
  );

  const { router, context, mounted } = setupAgentsRouteHarness(
    baseContext,
    routeData,
    "File destination body",
  );

  try {
    await router.navigate("agents", context);
    const textareaElement = await waitForSolid(() => {
      const el = mounted.container.querySelector<HTMLTextAreaElement>(".agent-file-textarea");
      expect(el?.value).toBe(persistentContent);
      return el!;
    });

    textareaElement.value = "Saved after leaving";
    textareaElement.dispatchEvent(new Event("input", { bubbles: true }));

    const saveTrigger = await waitForSolid(() =>
      mounted.getByRole<HTMLButtonElement>("button", { name: /^Save$/ }),
    );
    saveTrigger.click();

    await waitForSolid(() =>
      expect(requestHandlerSpy.mock.calls.filter(([m]) => m === "agents.files.set")).toHaveLength(1),
    );
    await waitForSolid(() => expect(saveTrigger.textContent).toContain("Saving"));
    expect(saveTrigger.disabled).toBe(true);

    mounted.getByRole("button", { name: "Leave Agents" }).click();
    await waitForSolid(() => mounted.getByText("File destination body", { exact: true }));

    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(persistentContent).toBe("Original instructions");

    saveDeferred.resolve();
    await waitForSolid(() => expect(persistentContent).toBe("Saved after leaving"));
    expect(mounted.getByText("File destination body", { exact: true })).toBeTruthy();
    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(requestHandlerSpy.mock.calls.filter(([m]) => m === "agents.files.set")).toHaveLength(1);
  } finally {
    saveDeferred.resolve();
    mounted.unmount();
    router.stop();
  }
});

it("leaves the avatar route before its admitted generation settles", async () => {
  const generationDeferred = createDeferred<GeneratedAvatar>();
  const requestHandlerSpy = vi.fn((methodName: string) => {
    if (methodName === "models.list") {
      return { models: [] };
    }
    if (methodName !== "agents.avatar.generate") {
      throw new Error(`Unexpected request: ${methodName}`);
    }
    return generationDeferred.promise;
  });

  const clientInstance = createTestGatewayClient(requestHandlerSpy);
  const activeGateway = gateway({
    ...snapshot(clientInstance),
    hello: gatewayHelloForMethods(["agents.update", "agents.avatar.generate"]),
  });

  const agentService = agentsCapability(async () => ({ agentId: "main", workspace: "", files: [] }));
  const baseContext = pageContext(activeGateway, agentService);
  completeContext(baseContext);

  const routeData = {
    ...agentsRouteData(activeGateway, agentsList, "main", baseContext.settingsAgentSelection),
    panel: "overview" as const,
  };

  const convertSpy = vi
    .spyOn(avatarImage, "svgToAvatarDataUrl")
    .mockResolvedValue({ ok: true, dataUrl: "data:image/png;base64,YXZhdGFy" });

  const { router, context, mounted } = setupAgentsRouteHarness(
    baseContext,
    routeData,
    "Avatar destination body",
    "Leave avatar page",
  );

  const captureGenerationInvocations = () =>
    requestHandlerSpy.mock.calls.filter(([m]) => m === "agents.avatar.generate");

  try {
    await router.navigate("agents", context);
    const avatarButton = await waitForSolid(() =>
      mounted.getByRole("button", { name: "Edit avatar" }),
    );
    avatarButton.click();

    const generateTab = await waitForSolid(() =>
      mounted.getByRole("button", { name: /^Generate$/ }),
    );
    generateTab.click();

    const promptInput = await waitForSolid(() =>
      mounted.getByRole<HTMLTextAreaElement>("textbox", { name: "Describe your bcodex…" }),
    );
    promptInput.value = "A patient gardener";
    promptInput.dispatchEvent(new Event("input", { bubbles: true }));

    await waitForSolid(() =>
      expect(mounted.getAllByRole("button", { name: /^Generate$/ })).toHaveLength(2),
    );

    const generateButton = mounted.getAllByRole("button", { name: /^Generate$/ })[1];
    if (!generateButton) {
      throw new Error("Avatar generation button is missing");
    }
    generateButton.click();

    await waitForSolid(() => expect(captureGenerationInvocations()).toHaveLength(1));
    expect(requestHandlerSpy).toHaveBeenCalledWith(
      "agents.avatar.generate",
      { agentId: "main", prompt: "A patient gardener" },
      { timeoutMs: 100_000 },
    );

    mounted.getByRole("button", { name: "Leave avatar page" }).click();
    await waitForSolid(() => mounted.getByText("Avatar destination body", { exact: true }));

    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(mounted.queryByRole("textbox")).toBeNull();

    generationDeferred.resolve({ name: "Retired gardener", description: "Late result", svg: "<svg/>" });
    await generationDeferred.promise;

    await waitForSolid(() => mounted.getByText("Avatar destination body", { exact: true }));
    expect(convertSpy).not.toHaveBeenCalled();
    expect(mounted.container.querySelector("zavorth-agents-page")).toBeNull();
    expect(mounted.queryByText("Retired gardener")).toBeNull();
    expect(captureGenerationInvocations()).toHaveLength(1);
    expect(requestHandlerSpy.mock.calls.some(([m]) => m === "agents.update")).toBe(false);
  } finally {
    mounted.unmount();
    router.stop();
    generationDeferred.reject(new Error("Retired synthetic generation"));
    await generationDeferred.promise.catch(() => undefined);
  }
});

it("keeps the Skills filter reactive across clearing and retained panel/agent routes", async () => {
  const compositeRoster = {
    ...agentsList,
    agents: [...agentsList.agents, { id: "research", name: "Research" }],
  };

  const statusReports: Record<string, SkillStatusReport> = {
    main: {
      workspaceDir: "/synthetic/main",
      managedSkillsDir: "/synthetic/skills",
      skills: [createSkill({ name: "Main shared" }), createSkill({ name: "Main other" })],
    },
    research: {
      workspaceDir: "/synthetic/research",
      managedSkillsDir: "/synthetic/skills",
      skills: [createSkill({ name: "Research shared" }), createSkill({ name: "Research other" })],
    },
  };

  const requestHandlerSpy = vi.fn(async (calledMethod: string, callParams?: unknown) => {
    if (
      calledMethod === "skills.status" &&
      typeof callParams === "object" &&
      callParams !== null &&
      "agentId" in callParams &&
      typeof callParams.agentId === "string" &&
      statusReports[callParams.agentId]
    ) {
      return statusReports[callParams.agentId];
    }
    throw new Error(`Unexpected request: ${calledMethod}`);
  });

  const activeGateway = gateway({
    ...snapshot(createTestGatewayClient(requestHandlerSpy)),
    hello: gatewayHelloForMethods(["skills.status"]),
  });

  const agentService = agentsCapability(async () => ({ agentId: "main", workspace: "", files: [] }));
  agentService.state.agentsList = compositeRoster;

  const baseContext = pageContext(activeGateway, agentService);
  completeContext(baseContext);

  const constructRoute = (agentId: string, panel: "skills" | "files"): AgentsRouteData => ({
    ...agentsRouteData(activeGateway, compositeRoster, agentId, baseContext.settingsAgentSelection),
    panel,
  });

  let navigateTo!: (agentId: string, panel: "skills" | "files") => void;

  const mounted = mountSolid(() => {
    const [routeState, setRouteState] = createSignal(constructRoute("main", "skills"));
    navigateTo = (agentId, panel) => setRouteState(constructRoute(agentId, panel));
    return (
      <ApplicationProvider value={baseContext}>
        <AgentsPage routeData={routeState()} />
      </ApplicationProvider>
    );
  });

  const collectVisibleTitles = () =>
    [
      ...mounted.container.querySelectorAll(".agent-skill-row:not([hidden]) .settings-row__title"),
    ].map((el) => el.textContent?.trim());

  const getFilterInput = () => mounted.getByRole<HTMLInputElement>("textbox", { name: "Filter" });

  const applyFilterText = (filterVal: string) => {
    const inputEl = getFilterInput();
    inputEl.focus();
    inputEl.value = filterVal;
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  };

  try {
    await waitForSolid(() =>
      expect(collectVisibleTitles().toSorted()).toEqual(["Main other", "Main shared"]),
    );

    const persistentPageElement = mounted.container.querySelector("zavorth-agents-page");
    const baselineInputRef = getFilterInput();

    applyFilterText("shared");
    await waitForSolid(() => expect(collectVisibleTitles()).toEqual(["Main shared"]));
    expect(getFilterInput()).toBe(baselineInputRef);
    expect(getFilterInput().value).toBe("shared");

    applyFilterText("");
    await waitForSolid(() =>
      expect(collectVisibleTitles().toSorted()).toEqual(["Main other", "Main shared"]),
    );
    expect(getFilterInput()).toBe(baselineInputRef);
    expect(getFilterInput().value).toBe("");

    applyFilterText("shared");
    await waitForSolid(() => expect(collectVisibleTitles()).toEqual(["Main shared"]));

    navigateTo("main", "files");
    await waitForSolid(() => expect(mounted.queryByRole("textbox", { name: "Filter" })).toBeNull());

    navigateTo("main", "skills");
    await waitForSolid(() => expect(collectVisibleTitles()).toEqual(["Main shared"]));
    expect(getFilterInput().value).toBe("shared");

    navigateTo("research", "skills");
    await waitForSolid(() => expect(collectVisibleTitles()).toEqual(["Research shared"]));
    expect(getFilterInput().value).toBe("shared");

    navigateTo("main", "skills");
    await waitForSolid(() => expect(collectVisibleTitles()).toEqual(["Main shared"]));
    expect(getFilterInput().value).toBe("shared");

    expect(mounted.container.querySelector("zavorth-agents-page")).toBe(persistentPageElement);
  } finally {
    mounted.unmount();
  }
});
