import type { GatewayProtocolRequestOptions as SovereignProtocolRequestOptions } from "@zavorth/gateway-client/browser";
import * as SovereignTalkCatalogModule from "../domains/gateway/catalog/GatewayTalkCatalogManager.ts";

export const requestTalkCatalog = <TResult>(
  executeRequest: (options: SovereignProtocolRequestOptions) => Promise<TResult>,
  connectionAbortSignal: AbortSignal,
  requestOptions?: SovereignProtocolRequestOptions,
): Promise<TResult> => SovereignTalkCatalogModule.requestTalkCatalog(executeRequest, connectionAbortSignal, requestOptions);
