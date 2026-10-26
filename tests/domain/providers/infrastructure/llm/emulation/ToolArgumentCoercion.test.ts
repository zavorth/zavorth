import { coerceToolArguments } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ToolArgumentCoercion.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';
import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

describe('coerceToolArguments', () => {
  const weatherSchema: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      city: { type: 'string', description: 'City name' },
      limit: { type: 'number', description: 'Max results' },
      exact: { type: 'boolean', description: 'Exact match' },
      tags: { type: 'array', description: 'Tag list' },
      scope: { type: 'string', description: 'Scope', enum: ['local', 'global'] },
    },
    required: ['city'],
  };

  it('coerces numeric and boolean strings to their declared types', () => {
    const result = coerceToolArguments(
      { city: 'Lisbon', limit: '25', exact: 'true' },
      weatherSchema,
    );
    expect(result.parameters.limit).toBe(25);
    expect(result.parameters.exact).toBe(true);
    expect(result.coercedFields).toContain('limit');
    expect(result.coercedFields).toContain('exact');
    expect(result.schemaViolations).toEqual([]);
  });

  it('coerces JSON-string arrays and objects to their declared container types', () => {
    const result = coerceToolArguments(
      { city: 'Lisbon', tags: '["river","sun"]', },
      weatherSchema,
    );
    expect(result.parameters.tags).toEqual(['river', 'sun']);
    expect(result.coercedFields).toContain('tags');
  });

  it('flags enum violations without coercing the value', () => {
    const result = coerceToolArguments(
      { city: 'Lisbon', scope: 'nationwide' },
      weatherSchema,
    );
    expect(result.parameters.scope).toBe('nationwide');
    expect(result.schemaViolations).toContain('not in enum: scope');
  });

  it('flags missing required properties', () => {
    const result = coerceToolArguments({ limit: 5 }, weatherSchema);
    expect(result.schemaViolations).toContain('missing required: city');
  });

  it('flags uncoercible types instead of forcing them', () => {
    const result = coerceToolArguments(
      { city: 'Lisbon', limit: 'not-a-number' },
      weatherSchema,
    );
    expect(result.parameters.limit).toBe('not-a-number');
    expect(result.schemaViolations).toContain('wrong type not coercible: limit (expected number)');
  });

  it('keeps clean input untouched', () => {
    const result = coerceToolArguments(
      { city: 'porto', limit: 3, exact: false, tags: ['a'], scope: 'local' },
      weatherSchema,
    );
    expect(result.coercedFields).toEqual([]);
    expect(result.schemaViolations).toEqual([]);
  });
});

describe('extractToolInvocations typed forgiveness pipeline', () => {
  const adapter = new ZavorthUniversalToolCallingAdapterService();
  const tools: ToolDefinition[] = [
    {
      name: 'read_file',
      description: 'Read a file',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path' },
          limit: { type: 'number', description: 'Max lines' },
        },
        required: ['path'],
      },
    },
  ];
  const schemas = new Map(tools.map((tool) => [tool.name.toLowerCase(), tool.parameters]));

  it('coerces emulated args against the offered tool schema and reports a receipt', () => {
    const result = adapter.extractToolInvocations(
      '{"tool": "read_file", "arguments": {"path": "a.txt", "limit": "40"}}',
      { offeredTools: ['read_file'], offeredToolSchemas: schemas },
    );
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0].parameters.limit).toBe(40);
    expect(result.receipts).toHaveLength(1);
    expect(result.receipts[0]).toMatchObject({
      name: 'read_file',
      dialect: 'inline-json',
      coercedFields: ['limit'],
      schemaViolations: [],
    });
  });

  it('keeps the call but reports schema violations in the receipt', () => {
    const result = adapter.extractToolInvocations(
      '{"tool": "read_file", "arguments": {"limit": 10}}',
      { offeredTools: ['read_file'], offeredToolSchemas: schemas },
    );
    expect(result.hasToolCalls).toBe(true);
    expect(result.receipts[0].schemaViolations).toContain('missing required: path');
  });

  it('returns empty receipts when nothing is extracted', () => {
    const result = adapter.extractToolInvocations('plain text', {
      offeredTools: ['read_file'],
      offeredToolSchemas: schemas,
    });
    expect(result.receipts).toEqual([]);
    expect(result.hasToolCalls).toBe(false);
  });
});
