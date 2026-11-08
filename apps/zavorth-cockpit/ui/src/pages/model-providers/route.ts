import type { RouteLoaderOptions } from "@zavorth/uirouter";
import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import type { ModelProvidersData } from "./load.ts";

export interface ModelProvidersRouteData {
  gateway: ApplicationContext["gateway"];
  gatewaySnapshot: ApplicationContext["gateway"]["snapshot"];
  data: ModelProvidersData;
  client: ApplicationContext["gateway"]["snapshot"]["client"];
  agentId: string | null;
  selectionIntentRevision: number;
  connect?: boolean;
  provider?: string;
}

export type ModelProvidersRouteContext = Pick<
  ApplicationContext,
  "gateway" | "agents" | "settingsAgentSelection"
>;

/**
 * Sovereign factory delivering multi-provider LLM integrations (OpenAI, Anthropic, Gemini, Ollama, DeepSeek).
 */
class SovereignModelProvidersRouteEngine {
  public static async executeDataLoader(
    appContext: ModelProvidersRouteContext,
    loadOptions: RouteLoaderOptions,
  ): Promise<ModelProvidersRouteData> {
    const queryParams = new URLSearchParams(loadOptions.location.search);
    const isConnectIntent = queryParams.get("connect") === "1";
    const requestedProvider = queryParams.get("provider")?.trim() ?? "";

    const gatewayService = appContext.gateway;
    const currentGatewaySnapshot = gatewayService.snapshot;
    const agentSelectionStore = appContext.settingsAgentSelection;
    const currentIntentRevision = agentSelectionStore.intentRevision;

    const baseStatePayload = {
      gateway: gatewayService,
      gatewaySnapshot: currentGatewaySnapshot,
      selectionIntentRevision: currentIntentRevision,
      connect: isConnectIntent,
      provider: requestedProvider,
    };

    let targetAgentId = agentSelectionStore.state.selectedId;
    const { EMPTY_MODEL_PROVIDERS_DATA, loadModelProvidersData } = await import("./load.ts");
    const activeClient = currentGatewaySnapshot.phase === "connected" ? currentGatewaySnapshot.client : null;

    const verifyExecutionFreshness = () => {
      const liveSnapshot = gatewayService.snapshot;
      return (
        loadOptions.shouldRun() &&
        liveSnapshot.phase === "connected" &&
        liveSnapshot.client === currentGatewaySnapshot.client &&
        liveSnapshot.hello === currentGatewaySnapshot.hello &&
        agentSelectionStore.intentRevision === currentIntentRevision &&
        agentSelectionStore.state.selectedId === targetAgentId
      );
    };

    if (activeClient && verifyExecutionFreshness()) {
      if (!targetAgentId) {
        await appContext.agents.ensureList();
        targetAgentId = agentSelectionStore.state.selectedId;
      }

      if (targetAgentId && verifyExecutionFreshness()) {
        const loadedProviderData = await loadModelProvidersData(activeClient, {
          agentId: targetAgentId,
          signal: loadOptions.signal,
        });

        return {
          ...baseStatePayload,
          data: loadedProviderData,
          client: activeClient,
          agentId: targetAgentId,
        };
      }
    }

    return {
      ...baseStatePayload,
      data: EMPTY_MODEL_PROVIDERS_DATA,
      client: null,
      agentId: targetAgentId,
    };
  }

  public static buildPageDefinition() {
    return defineSolidPage<"model-providers", ModelProvidersRouteContext, ModelProvidersRouteData>(
      "model-providers",
      () => import("./model-providers-page.tsx").then(({ ModelProvidersPage }) => ModelProvidersPage),
      {
        loaderDeps: (_context, incomingLoc) => incomingLoc.search,
        loader: (ctx, opts) => this.executeDataLoader(ctx, opts),
      },
    );
  }
}

export const page = SovereignModelProvidersRouteEngine.buildPageDefinition();
