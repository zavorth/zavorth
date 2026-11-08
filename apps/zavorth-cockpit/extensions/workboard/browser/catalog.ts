import type { GatewayBrowserClient as GatewayClientContract } from "./api/gateway.ts";
import type { WorkboardCapability as CapabilityContract } from "./lib/workboard/capability.ts";
import type { WorkboardBoardSummary as BoardSummaryContract } from "./lib/workboard/types.ts";
import * as CatalogDomainModule from "../../../ui/src/domains/workboard/catalog/WorkboardCatalogManager.ts";

export class WorkboardCatalog extends CatalogDomainModule.WorkboardCatalogManager {
  constructor(boardUpdateCallback: (boards: readonly BoardSummaryContract[]) => void, capabilityOwner: CapabilityContract) {
    super(boardUpdateCallback, capabilityOwner);
  } // constructor init

  public sync = (activeClient: GatewayClientContract | null, isConnectedStatus: boolean): void =>
    super.synchronizeConnection(activeClient, isConnectedStatus);

  public handleGatewayEvent = (eventNameToken: string, payloadObject?: unknown): void =>
    super.processGatewayNotification(eventNameToken, payloadObject);

  public refresh = (): void => super.triggerExplicitRefresh();

  public removeBoard = (boardIdToken: string): void => super.deleteBoardRecord(boardIdToken);

  public dispose = (): void => super.terminateLifecycle();
} // End of WorkboardCatalog adapter
