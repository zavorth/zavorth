import { describe, it, expect } from '@jest/globals';
import { ToolCallRepairService } from '../../../src/domain/providers/infrastructure/llm/ToolCallRepairService.js';

/**
 * The RepairService is a deprecated facade over CanonicalToolExtractionPipeline.
 * These tests lock the delegated (canonical) semantics for the legacy adapter
 * path: same dialects, same purge and same grounding-free acceptance as the
 * canonical channels — no parallel regex behavior may reappear here.
 */
describe('ToolCallRepairService (deprecated facade over the canonical pipeline)', () => {
  it('repairs GLM arg_key tool calls through the canonical engine', () => {
    const raw = 'Vou pesquisar agora.\n<tool_call>web_search<arg_key>query</arg_key><arg_value>stripe volume</arg_value></tool_call>';
    const result = ToolCallRepairService.repair(raw);

    expect(result.repaired).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].type).toBe('function');
    expect(result.toolCalls[0].function.name).toBe('web_search');
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({ query: 'stripe volume' });
    expect(result.cleanedContent).toBe('Vou pesquisar agora.');
  });

  it('repairs canonical XML name/parameters blocks and purges the raw snippet', () => {
    const raw = 'Let me inspect the code.\n<tool_call><name>read_file</name><parameters>{"path": "src/index.ts"}</parameters></tool_call>';
    const result = ToolCallRepairService.repair(raw);

    expect(result.repaired).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].function.name).toBe('read_file');
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({ path: 'src/index.ts' });
    expect(result.cleanedContent).toBe('Let me inspect the code.');
  });

  it('repairs trusted inline JSON invocations and removes the payload', () => {
    const raw = '{"tool": "search_web", "parameters": {"query": "zavorth"}}';
    const result = ToolCallRepairService.repair(raw);

    expect(result.repaired).toBe(true);
    expect(result.toolCalls[0].function.name).toBe('search_web');
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({ query: 'zavorth' });
    expect(result.cleanedContent).toBe('');
  });

  it('extracts JSON-body <tool_call> blocks via the inline pass without leaking the payload', () => {
    const raw = 'Let me inspect the code.\n<tool_call>{"name": "read_file", "arguments": {"path": "src/index.ts"}}</tool_call>';
    const result = ToolCallRepairService.repair(raw);

    expect(result.repaired).toBe(true);
    expect(result.toolCalls[0].function.name).toBe('read_file');
    expect(JSON.parse(result.toolCalls[0].function.arguments)).toEqual({ path: 'src/index.ts' });
    expect(result.cleanedContent.includes('"name"')).toBe(false);
  });

  it('returns repaired=false for plain text without tool calls', () => {
    const raw = 'Hello! How can I assist you with your project today?';
    const result = ToolCallRepairService.repair(raw);

    expect(result.repaired).toBe(false);
    expect(result.toolCalls).toHaveLength(0);
    expect(result.cleanedContent).toBe(raw);
  });
});
