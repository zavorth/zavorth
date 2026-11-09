import { isGatewayAvailable } from "../../../lib/gateway-availability.ts";
import { ModelCatalogReader } from "../../../lib/model-catalog-reader.ts";
import { modelCatalogRefreshError, readAgentModelCatalog } from "../../../lib/model-catalog-store.ts";
import type {
  AgentModelCatalogController,
  AgentModelCatalogStateBinding,
  GatewayContextSlice,
} from "./AgentModelsContracts.ts";

export class SovereignAgentModelCatalogEngine implements AgentModelCatalogController {
  private readonly gatewayContext: GatewayContextSlice;
  private readonly stateRef: AgentModelCatalogStateBinding;
  private readonly publishNotification: () => void;
  private isRecoveryScheduled = false;
  private catalogNeedsRestoration = false;
  private readonly catalogStreamReader: ModelCatalogReader;

  public constructor(
    context: GatewayContextSlice,
    state: AgentModelCatalogStateBinding,
    publish: () => void,
  ) {
    this.gatewayContext = context;
    this.stateRef = state;
    this.publishNotification = publish;

    this.catalogStreamReader = new ModelCatalogReader(this.publishNotification, {
      isPresented: () => this.stateRef.agentsPanel === "overview",
      onRead: (readOperation) => {
        const pipelineCompletion = readOperation.then((catalogResult) => {
          const failureReason = catalogResult && modelCatalogRefreshError(catalogResult);
          if (failureReason) {
            throw new Error(failureReason);
          }
        });
        void pipelineCompletion.catch(() => undefined);
        this.stateRef.chatModelCatalogRead = pipelineCompletion;
      },
      onResult: (resultOutcome) => this.acknowledgeExecution(Boolean(modelCatalogRefreshError(resultOutcome))),
      onError: () => this.acknowledgeExecution(true),
    });
  }

  private acknowledgeExecution(isFaulty: boolean): void {
    this.catalogNeedsRestoration = isFaulty;
    if (this.isRecoveryScheduled) {
      this.isRecoveryScheduled = false;
      this.triggerRecoveryFlow();
    }
  }

  private triggerRecoveryFlow(): void {
    const isAvailable = isGatewayAvailable(this.gatewayContext.gateway.snapshot);
    if (isAvailable && this.catalogNeedsRestoration) {
      this.ensure({ refresh: true });
    }
  }

  public ensure(options: { refresh?: boolean } = {}): void {
    const currentAgent = this.stateRef.agentsSelectedId;
    if (!this.stateRef.client || !this.stateRef.connected || !currentAgent) {
      return;
    }

    const boundSuccessfully = this.catalogStreamReader.bind(this.gatewayContext.gateway, {
      agentId: currentAgent,
    });
    if (boundSuccessfully) {
      this.catalogNeedsRestoration = false;
      this.stateRef.chatModelCatalogRead = null;
    }

    const shouldForceFetch =
      options.refresh || !this.stateRef.chatModelCatalogRead || this.catalogStreamReader.failed;

    if (!this.catalogStreamReader.pending && shouldForceFetch) {
      void this.catalogStreamReader.read();
    } else {
      this.catalogStreamReader.resume();
    }
  }

  public read(): Promise<unknown> {
    const activeClient = this.stateRef.connected ? this.stateRef.client : null;
    return readAgentModelCatalog(activeClient, this.stateRef.agentsSelectedId);
  }

  public onAvailable(): void {
    if (this.catalogStreamReader.pending) {
      this.isRecoveryScheduled = true;
    } else {
      this.triggerRecoveryFlow();
    }
  }

  public reset(): void {
    this.catalogStreamReader.clear();
    this.isRecoveryScheduled = false;
    this.catalogNeedsRestoration = false;
    this.stateRef.chatModelCatalogRead = null;
  }
}

export function createAgentModelCatalog(
  context: GatewayContextSlice,
  state: AgentModelCatalogStateBinding,
  publish: () => void,
): AgentModelCatalogController {
  return new SovereignAgentModelCatalogEngine(context, state, publish);
}
