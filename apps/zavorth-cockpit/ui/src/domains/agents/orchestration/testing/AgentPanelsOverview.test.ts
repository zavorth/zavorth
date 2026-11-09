import { afterEach, assert, expect, it, vi } from "vitest";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { AgentsViewComponent as Agents, type SovereignAgentsProps as AgentsProps } from "../AgentsViewComponent.tsx";
import { createAgentViewTestProps as createProps } from "./AgentViewTestHelpers.ts";

afterEach(() => document.body.replaceChildren());

const inheritedAgentModel = "openai/gpt-5.4";
const existingFallback = "anthropic/claude-sonnet-4-6";
const nextFallback = "google/gemini-3-pro";
const resolvedAgentWorkspace = "/tmp/agents/beta";

const assembleAgentConfig = (defaults: Record<string, unknown>, betaEntry: Record<string, unknown> = {}) => ({
  agents: { defaults, entries: { beta: betaEntry } },
});

const assembleContextConfig = (modelDef: Record<string, unknown>) =>
  assembleAgentConfig(
    {
      workspace: "/tmp/agents",
      skills: ["github", "weather"],
      model: { primary: inheritedAgentModel, fallbacks: ["openai/global-fallback"] },
    },
    { model: modelDef },
  );

const sampleStateData = createProps().readData();

const queryContextValue = (rootContainer: HTMLElement, fieldCaption: string) =>
  Array.from(rootContainer.querySelectorAll("dt"))
    .find((term) => term.textContent?.trim() === fieldCaption)
    ?.nextElementSibling?.textContent?.trim();

const queryOverviewRow = (rootContainer: HTMLElement, rowTitle: string) =>
  Array.from(rootContainer.querySelectorAll<HTMLElement>(".settings-row")).find(
    (item) => item.querySelector(".settings-row__title")?.textContent?.trim() === rowTitle,
  );

type ViewCustomOverrides = Omit<Partial<AgentsProps>, "access" | "overview"> & {
  access?: Partial<AgentsProps["access"]>;
  overview?: Partial<AgentsProps["overview"]>;
  configForm?: Record<string, unknown>;
};

function renderAgentsHarness({ configForm, ...extraOverrides }: ViewCustomOverrides = {}) {
  const mountHost = document.body.appendChild(document.createElement("div"));
  const defaultTestProps = createProps();

  return mountSolid(
    Agents,
    {
      ...defaultTestProps,
      ...extraOverrides,
      config: extraOverrides.config ?? { ...defaultTestProps.config, configForm: configForm ?? null },
      access: { ...defaultTestProps.access, ...extraOverrides.access },
      overview: { ...defaultTestProps.overview, ...extraOverrides.overview },
    },
    mountHost,
  ).container;
}

it.each([
  ["channels", { fallbacks: [] }, inheritedAgentModel],
  ["cron", { primary: existingFallback }, existingFallback],
] as const)(
  "shows authoritative workspace, skills and effective model on %s",
  async (targetPanel, modelShape, anticipatedModel) => {
    const renderedRoot = renderAgentsHarness({
      configForm: assembleContextConfig(modelShape),
      readData: () => ({
        ...sampleStateData,
        agentsPanel: targetPanel,
        agentsList: {
          ...sampleStateData.agentsList!,
          agents: [
            {
              id: "beta",
              workspace: resolvedAgentWorkspace,
              model: { primary: "openai/stale-roster-model", fallbacks: ["openai/stale-fallback"] },
            },
          ],
        },
      }),
    });

    await waitForSolid(() => {
      expect(queryContextValue(renderedRoot, "Workspace")).toBe(resolvedAgentWorkspace);
      expect(queryContextValue(renderedRoot, "Primary model")).toBe(anticipatedModel);
      expect(queryContextValue(renderedRoot, "Skills filter")).toBe("2 selected");
    });
  },
);

function renderOverviewHarness(agentData: Record<string, unknown> = {}) {
  const panelSelectObserver = vi.fn();
  const renderedRoot = renderAgentsHarness({
    configForm: assembleContextConfig({ fallbacks: [nextFallback] }),
    onSelectPanel: panelSelectObserver,
    readData: () => ({
      ...sampleStateData,
      agentsPanel: "overview",
      agentsList: {
        ...sampleStateData.agentsList!,
        agents: [{ id: "beta", workspace: resolvedAgentWorkspace, ...agentData }],
      },
    }),
  });
  return { container: renderedRoot, onSelectPanel: panelSelectObserver };
}

it("shows Overview context as rows that open their owning tabs", async () => {
  const { container, onSelectPanel } = renderOverviewHarness();
  await waitForSolid(() =>
    expect(container.querySelector(".agent-overview__workspace")?.textContent).toBe(
      resolvedAgentWorkspace,
    ),
  );
  expect(container.querySelector(".settings-kv")).toBeNull();

  const primaryModelSection = queryOverviewRow(container, "Primary model");
  assert(primaryModelSection);
  expect(primaryModelSection.querySelector(".model-picker")).not.toBeNull();
  expect(primaryModelSection.querySelector(".settings-row__value")).toBeNull();

  const skillsSection = queryOverviewRow(container, "Skills filter");
  expect(skillsSection?.querySelector(".settings-row__value")?.textContent).toBe("2 selected");
  skillsSection?.click();
  expect(onSelectPanel).toHaveBeenLastCalledWith("skills");

  queryOverviewRow(container, "Workspace")?.click();
  expect(onSelectPanel).toHaveBeenLastCalledWith("files");
});

it("leaves out read-only facts the agent does not have", () => {
  const { container } = renderOverviewHarness();
  expect(queryOverviewRow(container, "Thinking default")).toBeUndefined();
  expect(queryOverviewRow(container, "Runtime")).toBeUndefined();
});

it("shows read-only facts the agent has", () => {
  const { container } = renderOverviewHarness({
    thinkingDefault: "xhigh",
    agentRuntime: { id: "codex", fallback: "pi" },
  });
  const fetchFieldValue = (captionText: string) =>
    queryOverviewRow(container, captionText)?.querySelector(".settings-row__value")?.textContent;

  expect(fetchFieldValue("Thinking default")).toBe("Extra high");
  expect(fetchFieldValue("Runtime")).toBe("codex (fallback pi)");
});

it("edits models without a Save or Reload of its own", () => {
  const defaultPropsRef = createProps();
  const dirtyViewRoot = renderAgentsHarness({
    config: { ...defaultPropsRef.config, configForm: assembleAgentConfig({}), configFormDirty: true },
  });
  const buttonCaptions = [...dirtyViewRoot.querySelectorAll("button")].map((el) => el.textContent?.trim());
  expect(buttonCaptions).not.toContain("Save");
  expect(buttonCaptions).not.toContain("Reload config");
  expect(dirtyViewRoot.querySelector(".callout.warn")).toBeNull();
});

it("reaches Agent defaults from Overview and with no agent selected, not from other tabs", () => {
  const labelToFind = "Agent defaults";
  const locateDefaultsRow = (domRoot: HTMLElement) => queryOverviewRow(domRoot, labelToFind);

  expect(locateDefaultsRow(renderOverviewHarness().container)).toBeDefined();
  expect(locateDefaultsRow(renderAgentsHarness({ selectedAgentId: null }))).toBeDefined();
  expect(
    locateDefaultsRow(renderAgentsHarness({ readData: () => ({ ...sampleStateData, agentsPanel: "channels" }) })),
  ).toBeUndefined();
});

it.each([false, true])(
  "keeps identity field permissions correct with write access %s",
  (canUpdateIdentity) => {
    const viewRoot = renderAgentsHarness({
      access: { canUpdateIdentity },
      readData: () => ({ ...sampleStateData, identitySaving: canUpdateIdentity }),
    });

    expect(
      viewRoot.querySelector<HTMLInputElement>(".agent-identity-editor__name")?.disabled,
    ).toBe(!canUpdateIdentity);
  },
);

const testCatalogEntries = [
  { id: "gpt-5.4", name: "GPT-5.4", provider: "openai" },
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", provider: "anthropic" },
  { id: "gemini-3-pro", name: "Gemini 3 Pro", provider: "google" },
] satisfies ReturnType<typeof createProps>["overview"]["modelCatalog"];

function renderFallbacksHarness(canUpdateConfig = true) {
  const modelFallbacksObserver = vi.fn();
  const viewRoot = renderAgentsHarness({
    configForm: assembleAgentConfig({
      model: { primary: inheritedAgentModel, fallbacks: [existingFallback] },
    }),
    access: { canUpdateConfig },
    overview: { modelCatalog: testCatalogEntries, onModelFallbacksChange: modelFallbacksObserver },
  });
  const customField = viewRoot.querySelector<HTMLElement>("zavorth-multi-select.agent-fallbacks");
  assert(customField, "Missing fallback field");
  return { field: customField, input: customField.querySelector<HTMLInputElement>("input"), onModelFallbacksChange: modelFallbacksObserver };
}

const collectValues = (domField: HTMLElement, selectorQuery = ".multi-select__option") =>
  Array.from(domField.querySelectorAll<HTMLElement>(selectorQuery), (el) => el.dataset.value);

const simulateSearchInput = (domField: HTMLElement, searchText: string) => {
  const inputEl = domField.querySelector<HTMLInputElement>("input")!;
  inputEl.value = searchText;
  inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
};

const triggerOpen = async (domField: HTMLElement) => {
  domField.querySelector<HTMLElement>(".multi-select")!.click();
  await waitForSolid(() => expect(collectValues(domField).length).toBeGreaterThan(0));
};

it("shows, filters and extends the effective fallback chain for the selected agent", async () => {
  const { field, onModelFallbacksChange } = renderFallbacksHarness();
  expect(collectValues(field, ".multi-select__chip")).toEqual([existingFallback]);

  await triggerOpen(field);
  expect(collectValues(field)).toEqual([nextFallback]);

  field.querySelector<HTMLElement>(".multi-select__option")!.click();
  expect(onModelFallbacksChange).toHaveBeenCalledWith("beta", [existingFallback, nextFallback]);

  simulateSearchInput(field, "fixture/custom-fallback");
  expect(field.querySelector("[data-custom]")?.getAttribute("data-value")).toBe(
    "fixture/custom-fallback",
  );
});

it("disables the field without config write access", () => {
  const { input } = renderFallbacksHarness(false);
  expect(input).toMatchObject({ disabled: true });
});

it("keeps the full model ids in title for truncated controls", async () => {
  const longPrimaryModel = "fixture/a-very-long-primary-model-id-that-truncates-on-one-line";
  const longFallbackModel = "fixture/a-very-long-fallback-model-id-that-truncates-on-one-line";

  const viewRoot = renderAgentsHarness({
    configForm: assembleAgentConfig({ model: { primary: longPrimaryModel, fallbacks: [longFallbackModel] } }),
  });

  await waitForSolid(() =>
    expect(
      Array.from(viewRoot.querySelectorAll(".picker-select__trigger")).map((btn) =>
        btn.getAttribute("title"),
      ),
    ).toContain(longPrimaryModel),
  );
  expect(viewRoot.querySelector(".multi-select__chip")?.getAttribute("title")).toBe(longFallbackModel);
});
