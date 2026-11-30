/**
 * Connector inventory for the rail.
 *
 * The Gateway owns the MCP catalog; this store mirrors it so the rail can show
 * what is actually connected instead of a fixed list of tool counts.
 */

import { atom } from 'nanostores';
import type { McpCatalogResult, McpServerSummary } from '@zavorth/gateway-client-core';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient.js';

export type ConnectorStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

export type ConnectorSummary = {
  readonly id: string;
  readonly name: string;
  readonly status: ConnectorStatus;
  readonly toolCount: number;
};

export type ConnectorsState = {
  readonly status: 'idle' | 'loading' | 'ready' | 'failed';
  readonly connectors: readonly ConnectorSummary[];
  readonly error: string | null;
};

export const connectorsStore = atom<ConnectorsState>({
  status: 'idle',
  connectors: [],
  error: null,
});

let loadVersion = 0;

/** Reads the Gateway's MCP catalog and publishes the enabled servers. */
export async function loadConnectors(): Promise<void> {
  const version = ++loadVersion;
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    connectorsStore.set({ status: 'idle', connectors: [], error: null });
    return;
  }

  connectorsStore.set({ status: 'loading', connectors: [], error: null });
  try {
    const catalog: McpCatalogResult = await client.getMcpCatalog();
    if (version !== loadVersion) {
      return;
    }
    connectorsStore.set({
      status: 'ready',
      connectors: catalog.servers.filter(isListed).map(toSummary),
      error: null,
    });
  } catch (error) {
    if (version !== loadVersion) {
      return;
    }
    connectorsStore.set({
      status: 'failed',
      connectors: [],
      error: error instanceof Error ? error.message : 'Catalog read failed',
    });
  }
}

/** A disabled server is configured but not part of the running tool surface. */
function isListed(server: McpServerSummary): boolean {
  return server.enabled !== false;
}

function toSummary(server: McpServerSummary): ConnectorSummary {
  return {
    id: server.id,
    name: server.name,
    status: server.status,
    toolCount: server.tools.length,
  };
}
