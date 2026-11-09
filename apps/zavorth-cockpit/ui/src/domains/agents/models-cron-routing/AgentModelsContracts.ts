import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import type { AgentsPanel } from "../../../lib/agents/panels.ts";

export interface AgentModelCatalogStateBinding {
  client: GatewayBrowserClient | null;
  connected: boolean;
  agentsSelectedId: string | null;
  agentsPanel: AgentsPanel;
  chatModelCatalogRead: Promise<void> | null;
}

export interface AgentModelCatalogController {
  ensure: (options?: { refresh?: boolean }) => void;
  read: () => Promise<unknown>;
  onAvailable: () => void;
  reset: () => void;
}

export type GatewayContextSlice = Pick<ApplicationContext, "gateway">;
