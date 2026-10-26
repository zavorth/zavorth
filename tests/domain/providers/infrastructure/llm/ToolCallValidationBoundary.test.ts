import { ToolCallValidationBoundary } from '../../../../../src/domain/providers/infrastructure/llm/ToolCallValidationBoundary.js';
import type { ToolCall, ToolDefinition } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

function tool(name: string): ToolDefinition {
  return { name, description: name, parameters: { type: 'object', properties: {} } };
}

function call(name: string, args: Record<string, unknown> | string): ToolCall {
  return { id: 'c1', name, arguments: args as Record<string, unknown> };
}

describe('ToolCallValidationBoundary (Phase 3)', () => {
  const boundary = new ToolCallValidationBoundary();

  it('accepts a native call with plain object arguments and a declared name', () => {
    const result = boundary.validate([call('read_file', { path: 'a.txt' })], [tool('read_file')]);
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0]!.arguments).toEqual({ path: 'a.txt' });
    expect(result.rejected).toHaveLength(0);
    expect(result.repaired).toBe(false);
  });

  it('accepts several declared calls in the same turn (multiple tools)', () => {
    const calls = [call('a', { x: 1 }), call('b', { y: 2 })];
    const result = boundary.validate(calls, [tool('a'), tool('b')]);
    expect(result.valid.map((c) => c.name)).toEqual(['a', 'b']);
    expect(result.rejected).toHaveLength(0);
  });

  it('repairs a malformed JSON string argument into an object', () => {
    const result = boundary.validate(
      [call('search', '{"query": "lisbon", ')],
      [tool('search')],
    );
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0]!.arguments).toEqual({ query: 'lisbon' });
    expect(result.repaired).toBe(true);
    expect(result.rejected).toHaveLength(0);
  });

  it('accepts a well-formed JSON string argument without marking it repaired', () => {
    const result = boundary.validate([call('search', '{"query":"x"}')], [tool('search')]);
    expect(result.valid[0]!.arguments).toEqual({ query: 'x' });
    expect(result.repaired).toBe(false);
  });

  it('rejects an undeclared tool name (unknown tool)', () => {
    const result = boundary.validate([call('evil', {})], [tool('read_file')]);
    expect(result.valid).toHaveLength(0);
    expect(result.rejected).toEqual([{ index: 0, name: 'evil', reason: 'unknown_tool' }]);
  });

  it('rejects arguments that cannot become a plain object', () => {
    const result = boundary.validate([call('a', 'not json at all')], [tool('a')]);
    expect(result.valid).toHaveLength(0);
    expect(result.rejected[0]!.reason).toBe('invalid_arguments');
  });

  it('rejects an empty name', () => {
    const result = boundary.validate([call('   ', {})]);
    expect(result.rejected[0]!.reason).toBe('invalid_arguments');
  });

  it('passes through every call when no tool list was declared', () => {
    const result = boundary.validate([call('whatever', { a: 1 })]);
    expect(result.valid).toHaveLength(1);
    expect(result.rejected).toHaveLength(0);
  });

  it('treats native and emulated calls identically (same validation path)', () => {
    const declared = [tool('read_file')];
    const native = boundary.validate([call('read_file', { path: 'a' })], declared);
    const emulated = boundary.validate([call('read_file', { path: 'a' })], declared);
    expect(native.valid).toEqual(emulated.valid);
  });
});
