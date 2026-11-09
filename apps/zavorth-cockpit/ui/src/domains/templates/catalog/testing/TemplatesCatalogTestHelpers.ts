import { createComponent } from "solid-js";
import { vi } from "vitest";
import { GatewayRequestError } from "../../../../api/gateway-connect-errors.ts";
import type { AgentIdentityResult, AgentsListResult } from "../../../../api/types.ts";
import { createAgentSelectionCapability } from "../../../../app/agent-selection.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import { i18n } from "../../../../i18n/index.ts";
import { createAgentIdentityCapability } from "../../../../lib/agents/identity.ts";
import { createAgentCapability } from "../../../../lib/agents/index.ts";
import { createSessionCapability } from "../../../../lib/sessions/index.ts";
import { createContext } from "../../../../test-helpers/app-sidebar.ts";
import { createApplicationGatewaySnapshot } from "../../../../test-helpers/application-context-fixtures.ts";
import { createApplicationGateway } from "../../../../test-helpers/application-context.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
} from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createSolidApplicationContextProvider } from "../../../../test-helpers/solid-application-context.tsx";
import { TemplatesPage } from "../../../../pages/templates/page.tsx";

const initialAgentRoster: AgentsListResult = {
  defaultId: "harbor",
  mainKey: "team-room",
  scope: "per-sender",
  agents: [
    { id: "harbor", name: "Harbor", identity: { theme: "Keeps the team organized", emoji: "⚓" } },
  ],
};

export const sampleWorkflowOperatorTemplate = {
  packageName: "@zavorth/workflow-operator",
  displayName: "Workflow Operator",
  summary: "Runs approved work across your tools.",
  latestVersion: "1.2.0",
  channel: "official",
  official: true,
  ownerHandle: "zavorth",
  downloads: 12,
  installs: 12,
  updatedAtMs: 1_000,
} as const;

export interface TestPageHarnessOptions {
  templatesEnabled?: boolean;
  pathname?: string;
  templateIconUrl?: string;
  workspaceFileNames?: string[];
  riskConsentRequired?: boolean;
  reviewRequiredOnce?: "plugin" | "skill";
  zavorthHubTrustWarning?: string;
  applyWait?: Promise<void>;
}

const registeredDisposers: Array<() => void> = [];

export function createPage(options: TestPageHarnessOptions = {}) {
  const ensureConfigLoaded = vi.fn(async () => undefined);
  let accumulatedAdditions = 0;
  let hasEncounteredReviewRejection = false;
  const configSubscriptionSet = new Set<() => void>();

  const mockedRuntimeConfig = {
    state: {
      configSnapshot: {
        sourceConfig: {
          gateway: {
            controlUi: { experimental: { templates: options.templatesEnabled ?? false } },
          },
        },
      },
    },
    ensureLoaded: ensureConfigLoaded,
    subscribe: (listener: () => void) => {
      configSubscriptionSet.add(listener);
      return () => configSubscriptionSet.delete(listener);
    },
  };

  const defaultGrants = {
    hooks: {
      allowPromptInjection: { effective: false },
      allowConversationAccess: { effective: true },
    },
  };

  const gatewayRequestInterceptor = createGatewayRequestMock(async (method, params) => {
    const rawParams = params && typeof params === "object" ? params : {};
    if (method === "agents.list") {
      return {
        ...initialAgentRoster,
        agents: [
          ...initialAgentRoster.agents,
          ...Array.from({ length: accumulatedAdditions }, (_, idx) => ({
            id: idx === 0 ? "workflow-operator" : `workflow-operator-${idx + 1}`,
          })),
        ],
      };
    }
    if (method === "agent.identity.get") {
      const parsedAgentId = "agentId" in rawParams ? String(rawParams.agentId) : "";
      return {
        agentId: parsedAgentId,
        name: parsedAgentId === "ember" ? "Ember" : "Harbor",
        avatar: "",
        emoji: parsedAgentId === "harbor" ? "⚓" : "",
      } satisfies AgentIdentityResult;
    }
    if (method === "sessions.subscribe") {
      return { subscribed: true };
    }
    if (method === "templates.catalog.search") {
      if ("overview" in rawParams && rawParams.overview) {
        return {
          entries: [],
          overview: {
            featured: [],
            sections: [
              {
                category: "productivity",
                entries: [{ ...sampleWorkflowOperatorTemplate, iconUrl: options.templateIconUrl }],
              },
            ],
          },
        };
      }
      const q = "query" in rawParams ? String(rawParams.query).trim().toLowerCase() : "";
      const cat = "category" in rawParams ? String(rawParams.category) : "";
      const isFeat = "featured" in rawParams ? Boolean(rawParams.featured) : false;
      return {
        entries:
          isFeat ||
          (cat && cat !== "productivity") ||
          (q &&
            !sampleWorkflowOperatorTemplate.displayName.toLowerCase().includes(q) &&
            !sampleWorkflowOperatorTemplate.packageName.toLowerCase().includes(q))
            ? []
            : [{ ...sampleWorkflowOperatorTemplate, iconUrl: options.templateIconUrl }],
      };
    }
    if (method === "templates.catalog.detail") {
      const instructions = (options.workspaceFileNames ?? ["AGENTS.md", "SOUL.md", "USER.md"]).map(
        (fname) => ({ name: fname, source: `workspace/${fname}` }),
      );
      return {
        detail: {
          ...sampleWorkflowOperatorTemplate,
          iconUrl: options.templateIconUrl,
          version: "1.2.0",
          agentName: "Workflow Operator",
          workspaceFiles: instructions.length,
          skills: 1,
          plugins: 1,
          mcpServers: 0,
          scheduledJobs: 0,
          contents: {
            instructions,
            skills: [{ name: "@zavorth/research", version: "1.2.0" }],
            integrations: [{ name: "@zavorth/workflow-tools", kind: "plugin", version: "1.2.0" }],
            automations: [],
          },
        },
      };
    }
    if (method === "templates.catalog.preview") {
      const targetName = "name" in rawParams ? String(rawParams.name) : "";
      return { preview: { kind: "instruction", name: targetName, content: `# ${targetName}` } };
    }
    if (method === "plugins.list") {
      return { plugins: [], diagnostics: [], mutationAllowed: true };
    }
    if (method === "templates.add.plan") {
      return {
        operation: "add",
        planIntegrity: "sha256:reviewed-plan",
        pluginReviews:
          options.reviewRequiredOnce === "plugin"
            ? [
                {
                  actionId: "plugin:@zavorth/workflow-tools",
                  pluginId: "workflow-tools",
                  ref: "@zavorth/workflow-tools",
                  version: "1.2.0",
                  ownerAction: "install",
                  integrity: `sha256-${"A".repeat(43)}=`,
                  declaredCapabilities: { tools: ["workflow.start"] },
                  capabilityGrants: defaultGrants,
                  capabilityGrantsByPluginId: { "workflow-tools": defaultGrants },
                  reviewToken: "review-workflow-tools",
                  riskWarning: "This plugin can access conversations.",
                },
              ]
            : [],
        skillReviews:
          options.reviewRequiredOnce === "skill"
            ? [
                {
                  actionId: "skill:@zavorth/research",
                  ref: "@zavorth/research",
                  version: "1.2.0",
                  integrity: "sha256:reviewed-skill",
                  riskWarning: "This skill needs your trust.",
                  reviewToken: "review-research",
                },
              ]
            : [],
      };
    }
    if (method === "templates.add.apply") {
      await options.applyWait;
      const riskAcknowledged =
        "acknowledgeZavorthHubRisk" in rawParams && rawParams.acknowledgeZavorthHubRisk === true;
      if (options.riskConsentRequired && !riskAcknowledged) {
        throw new GatewayRequestError({
          code: "INVALID_REQUEST",
          message: "Explicit acknowledgement is required for this ZavorthHub release.",
          details: {
            code: "ZAVORTHHUB_RISK_ACKNOWLEDGEMENT_REQUIRED",
            warning:
              options.zavorthHubTrustWarning ?? "Review this ZavorthHub release before adding it.",
          },
        });
      }
      const reviewed =
        options.reviewRequiredOnce === "plugin"
          ? "acknowledgeCapabilities" in rawParams
          : "acknowledgeSkillWarnings" in rawParams;
      if (options.reviewRequiredOnce && !hasEncounteredReviewRejection && !reviewed) {
        hasEncounteredReviewRejection = true;
        throw new GatewayRequestError({
          code: "INVALID_REQUEST",
          message: "Review the included dependencies before adding.",
          details: { code: "TEMPLATE_REVIEW_REQUIRED", kind: options.reviewRequiredOnce },
        });
      }
      accumulatedAdditions += 1;
      return {
        agentId:
          accumulatedAdditions === 1
            ? "workflow-operator"
            : `workflow-operator-${accumulatedAdditions}`,
        status: "complete",
        readiness: { ready: true },
      };
    }
    throw new Error(`Unexpected RPC: ${method}`);
  });

  const testGatewayClient = createTestGatewayClient(gatewayRequestInterceptor);
  const applicationGatewayContainer = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: testGatewayClient,
      phase: "connected",
      hello: gatewayHelloForMethods(
        [
          "zavorth.chat",
          "templates.catalog.search",
          "templates.catalog.detail",
          "templates.add.apply",
        ],
        ["operator.read", "operator.admin"],
      ),
      assistantAgentId: "harbor",
      sessionKey: "agent:harbor:team-room",
    }),
  );

  applicationGatewayContainer.gateway.setSessionKey = vi.fn((newSessionKey: string) => {
    applicationGatewayContainer.publish({
      ...applicationGatewayContainer.gateway.snapshot,
      sessionKey: newSessionKey,
    });
  });

  const agentsCapability = createAgentCapability(applicationGatewayContainer.gateway);
  const agentSelectionCapability = createAgentSelectionCapability(
    applicationGatewayContainer.gateway,
    agentsCapability,
  );
  const agentIdentityCapability = createAgentIdentityCapability(applicationGatewayContainer.gateway);
  const sessionManagerCapability = createSessionCapability(
    applicationGatewayContainer.gateway,
    agentSelectionCapability,
  );
  const navigationSpy = vi.fn<ApplicationContext["navigate"]>();

  const activeApplicationContext = {
    ...createContext(
      applicationGatewayContainer.gateway,
      sessionManagerCapability,
      initialAgentRoster,
      [],
      agentIdentityCapability,
    ),
    basePath: "",
    agents: agentsCapability,
    agentSelection: agentSelectionCapability,
    runtimeConfig: mockedRuntimeConfig as unknown as ApplicationContext["runtimeConfig"],
    navigate: navigationSpy,
  };

  const solidApplicationBridge = createSolidApplicationContextProvider(activeApplicationContext);
  const mountedViewInstance = mountSolid(
    () =>
      createComponent(TemplatesPage, {
        routeData: {
          basePath: "",
          location: { pathname: options.pathname ?? "/templates", search: "", hash: "" },
        },
      }),
    { wrapper: solidApplicationBridge.wrapper },
  );

  registeredDisposers.push(() => {
    mountedViewInstance.unmount();
    agentSelectionCapability.dispose();
    agentsCapability.dispose();
    sessionManagerCapability.dispose();
  });

  return {
    page: mountedViewInstance.container,
    wrapper: solidApplicationBridge.wrapper,
    context: activeApplicationContext,
    request: gatewayRequestInterceptor,
    navigate: navigationSpy,
    ensureConfigLoaded,
    setPhase: (nextPhase: ApplicationGatewaySnapshot["phase"]) =>
      applicationGatewayContainer.publish({
        ...applicationGatewayContainer.gateway.snapshot,
        phase: nextPhase,
      }),
    setTemplatesEnabled: (flagState: boolean) => {
      mockedRuntimeConfig.state.configSnapshot.sourceConfig.gateway.controlUi.experimental.templates =
        flagState;
      for (const cb of configSubscriptionSet) {
        cb();
      }
    },
  };
}

export async function setupAgentsHomePageTest() {
  await i18n.setLocale("en");
}

export function cleanupAgentsHomePageTest() {
  document.body.replaceChildren();
  for (const disposeFn of registeredDisposers.splice(0)) {
    disposeFn();
  }
  vi.useRealTimers();
}
