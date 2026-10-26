import { describe, expect, test } from '@jest/globals';
import { McpVigilanceSourceAdapter } from '../../../src/infrastructure/companion/adapters/McpVigilanceSourceAdapter.js';
import type { VigilanceSourceManifestEntry } from '../../../src/domain/channels/companion/infrastructure/McpVigilanceManifest.js';

function makeEntry(overrides: Partial<VigilanceSourceManifestEntry> = {}): VigilanceSourceManifestEntry {
  return {
    sourceId: 'gmail.unread',
    mcpServer: 'gmail',
    collectTool: 'gmail_list_unread',
    collectArgs: { maxResults: 5 },
    enabled: true,
    signalKind: 'connector',
    riskClass: 'low',
    maxItems: 10,
    ...overrides,
  };
}

function makeCaller(result: unknown, ok = true) {
  const calls: Array<{ serverId: string; tool: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    callTool: async (serverId: string, tool: string, args?: Record<string, unknown>) => {
      calls.push({ serverId, tool, args: args ?? {} });
      if (!ok) return { ok: false, reason: 'server offline' };
      return { ok: true, result };
    },
  };
}

describe('McpVigilanceSourceAdapter', () => {
  test('collects array results into signals with prefixed ids and declared kind', async () => {
    const adapter = new McpVigilanceSourceAdapter(
      makeEntry(),
      makeCaller([{ id: 'm1', subject: 'Fatura vence hoje' }, { id: 'm2', subject: 'Reunião às 15h' }]),
    );

    const signals = await adapter.collect();

    expect(signals).toHaveLength(2);
    expect(signals[0]).toMatchObject({
      id: 'gmail.unread:m1',
      sourceId: 'gmail.unread',
      kind: 'connector',
      riskClass: 'low',
      summary: 'Fatura vence hoje',
    });
    expect(signals[0].collectedAt).toBeTruthy();
  });

  test('forwards the declared tool and args to the MCP server', async () => {
    const entry = makeEntry();
    const localCaller = makeCaller([]);
    const adapter = new McpVigilanceSourceAdapter(entry, localCaller);

    await adapter.collect();

    expect(localCaller.calls).toHaveLength(1);
    expect(localCaller.calls[0]).toEqual({ serverId: 'gmail', tool: 'gmail_list_unread', args: { maxResults: 5 } });
  });

  test('unwraps common result shapes: items key, content text blocks, bare string', async () => {
    const itemsShape = await new McpVigilanceSourceAdapter(makeEntry(), makeCaller({ items: [{ id: 'x', title: 'T' }] })).collect();
    expect(itemsShape.map((s) => s.summary)).toEqual(['T']);

    const contentShape = await new McpVigilanceSourceAdapter(makeEntry(), makeCaller({ content: [{ type: 'text', text: 'plain text finding' }] })).collect();
    expect(contentShape.map((s) => s.summary)).toEqual(['plain text finding']);

    const stringShape = await new McpVigilanceSourceAdapter(makeEntry(), makeCaller('a bare string result')).collect();
    expect(stringShape.map((s) => s.summary)).toEqual(['a bare string result']);
  });

  test('empty result yields zero signals without error', async () => {
    const adapter = new McpVigilanceSourceAdapter(makeEntry(), makeCaller([]));
    expect(await adapter.collect()).toEqual([]);
  });

  test('caller failure throws so the vigilance plane isolates the source', async () => {
    const adapter = new McpVigilanceSourceAdapter(makeEntry(), makeCaller(null, false));

    await expect(adapter.collect()).rejects.toThrow(/server offline/);
  });

  test('maxItems caps the collected signals', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, subject: `msg ${i}` }));
    const adapter = new McpVigilanceSourceAdapter(makeEntry({ maxItems: 5 }), makeCaller(many));

    expect(await adapter.collect()).toHaveLength(5);
  });
});
