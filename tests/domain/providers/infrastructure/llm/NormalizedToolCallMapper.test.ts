import { NormalizedToolCallMapper } from '../../../../../src/domain/providers/infrastructure/llm/NormalizedToolCallMapper.js';
import { type ResolvedModelRoute } from '../../../../../src/contracts/runtime/model/ResolvedModelRoute.js';
import { type ModelCapabilities } from '../../../../../src/contracts/runtime/model/ModelCapabilities.js';
import type { LlmResponse, ToolDefinition } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

function route(): ResolvedModelRoute {
  return {
    providerId: 'openrouter',
    modelId: 'm',
    protocol: 'openai_compatible',
    baseUrl: 'https://x.test/v1',
    credentialRef: 'env:OPENROUTER_API_KEY',
    toolCalling: 'unknown',
    streaming: 'adapted',
    structuredOutput: 'unsupported',
    capabilities: { chat: true, tools: true, structuredOutput: false, streaming: true, vision: false, reasoning: false, promptCaching: false } as ModelCapabilities,
    routeReceiptId: 'route-receipt-test',
    contractVersion: 'resolved-model-route/v1',
  };
}

const tool: ToolDefinition = { name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } };

describe('NormalizedToolCallMapper (Phase 3)', () => {
  const mapper = new NormalizedToolCallMapper();

  it('keeps a native tool call identical to its provider shape', () => {
    const response: LlmResponse = {
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }],
    };
    const { response: mapped, validation } = mapper.map({ response, route: route(), declaredTools: [tool] });
    expect(mapped.metadata.toolCallOrigin).toBe('native');
    expect(mapped.toolCalls).toEqual([{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }]);
    expect(validation.valid).toHaveLength(1);
  });

  it('normalizes an emulated call to the same internal shape as native', () => {
    const response: LlmResponse = {
      content: 'thinking',
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'e1', name: 'read_file', arguments: { path: 'b.txt' } }],
      metadata: { emulatedToolCalling: true },
    };
    const { response: mapped } = mapper.map({ response, route: route(), declaredTools: [tool] });
    expect(mapped.metadata.toolCallOrigin).toBe('emulated');
    expect(mapped.toolCalls).toEqual([{ id: 'e1', name: 'read_file', arguments: { path: 'b.txt' } }]);
    expect(mapped.metadata.diagnostics?.toolCallValidation).toEqual(
      expect.objectContaining({ validCount: 1, repaired: false }),
    );
  });

  it('flags repaired structured payloads', () => {
    const response: LlmResponse = {
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'c1', name: 'read_file', arguments: '{ "path": "a.txt",' as unknown as Record<string, unknown> }],
    };
    const { response: mapped } = mapper.map({ response, route: route(), declaredTools: [tool] });
    expect(mapped.metadata.repaired).toBe(true);
    expect(mapped.toolCalls[0]!.arguments).toEqual({ path: 'a.txt' });
  });

  it('drops an unknown call from the canonical tool list and reports it in diagnostics', () => {
    const response: LlmResponse = {
      content: null,
      finishReason: 'tool_calls',
      toolCalls: [{ id: 'x1', name: 'not_declared', arguments: {} }],
    };
    const { response: mapped, validation } = mapper.map({ response, route: route(), declaredTools: [tool] });
    expect(mapped.toolCalls).toHaveLength(0);
    expect(validation.rejected[0]!.reason).toBe('unknown_tool');
    const diagnostics = mapped.metadata.diagnostics?.toolCallValidation as { rejected: unknown[] };
    expect(diagnostics.rejected).toHaveLength(1);
  });

  it('never fabricates a call from plain text', () => {
    const response: LlmResponse = { content: 'just an answer', finishReason: 'stop', toolCalls: [] };
    const { response: mapped } = mapper.map({ response, route: route(), declaredTools: [tool] });
    expect(mapped.toolCalls).toHaveLength(0);
    expect(mapped.metadata.toolCallOrigin).toBe('none');
    expect(mapped.content).toBe('just an answer');
  });
});
