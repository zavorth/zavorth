import { describe, expect, it, vi } from 'vitest';
import {
  createGatewayClient,
  type DesignExportRequest,
  type GatewayClient,
  type Transport,
} from '@zavorth/gateway-client-core';
import { dispatchGatewayRpc } from '../electron/bridge/gateway/GatewayRpcRouter';

describe('Studio design export Gateway chain', () => {
  it('uses the exact design.formats and design.export wire methods', async () => {
    const call = vi.fn(async (method: string) => {
      if (method === 'design.formats') return { formats: [] };
      if (method === 'design.export') return { ok: false, error: 'not rendered in this test' };
      throw new Error(`Unexpected wire method: ${method}`);
    });
    const transport = {
      state: 'connected',
      call,
      on: vi.fn(() => () => undefined),
    } as unknown as Transport;
    const client = createGatewayClient(transport);
    const request: DesignExportRequest = {
      format: 'pdf',
      title: 'draft',
      markdownText: 'active buffer',
    };

    await client.listDesignFormats();
    await client.exportDesign(request);

    expect(call).toHaveBeenNthCalledWith(1, 'design.formats', {});
    expect(call).toHaveBeenNthCalledWith(2, 'design.export', request);
  });

  it('delegates the renderer routes directly to the main-process client', async () => {
    const listDesignFormats = vi.fn(async () => ({ formats: [] }));
    const exportDesign = vi.fn(async () => ({ ok: false as const, error: 'not rendered in this test' }));
    const client = {
      listDesignFormats,
      exportDesign,
    } as unknown as GatewayClient;
    const request: DesignExportRequest = {
      format: 'pptx',
      title: 'draft',
      markdownText: 'active buffer',
    };

    await dispatchGatewayRpc(client, { method: 'design.formats' });
    await dispatchGatewayRpc(client, { method: 'design.export', params: request });

    expect(listDesignFormats).toHaveBeenCalledExactlyOnceWith();
    expect(exportDesign).toHaveBeenCalledExactlyOnceWith(request);
  });
});
