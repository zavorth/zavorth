import { buildOllamaGrammarConstrainedPayload } from '../../../../../../src/domain/providers/infrastructure/llm/constrained/OllamaGrammarFormatter.js';

const jsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: { answer: { type: 'string' } },
  required: ['answer'],
  additionalProperties: false,
};

const gbnfGrammar = 'root ::= "{" "answer" ":" [a-z]+ "}"';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

describe('OllamaGrammarFormatter (F9)', () => {
  it('returns an empty payload when constrained decoding is disabled', () => {
    expect(buildOllamaGrammarConstrainedPayload({ enabled: false }, { gbnfGrammar })).toEqual({});
  });

  it('uses the json schema as the ollama format by default', () => {
    const payload = buildOllamaGrammarConstrainedPayload({ enabled: true, jsonSchema });
    expect(payload.format).toEqual(jsonSchema);
    expect(payload.grammar).toBeUndefined();
    expect(payload.extraBody).toBeUndefined();
  });

  it('keeps an explicit ollama target on the format field, with schema precedence over grammar', () => {
    const explicit = buildOllamaGrammarConstrainedPayload(
      { enabled: true, jsonSchema },
      { guidanceTarget: 'ollama' },
    );
    expect(explicit).toEqual({ format: jsonSchema });

    const withGrammar = buildOllamaGrammarConstrainedPayload(
      { enabled: true, jsonSchema },
      { guidanceTarget: 'ollama', gbnfGrammar },
    );
    expect(withGrammar).toEqual({ format: jsonSchema });
  });

  it("falls back to format 'json' when ollama has no schema or grammar", () => {
    expect(buildOllamaGrammarConstrainedPayload({ enabled: true })).toEqual({ format: 'json' });
  });

  it('maps a gbnf grammar onto the ollama grammar field', () => {
    const payload = buildOllamaGrammarConstrainedPayload({ enabled: true }, { gbnfGrammar });
    expect(payload).toEqual({ grammar: gbnfGrammar });
  });

  it('routes schemas and grammars through vllm guided_* extra body fields', () => {
    const guidedJson = buildOllamaGrammarConstrainedPayload(
      { enabled: true, jsonSchema },
      { guidanceTarget: 'vllm' },
    );
    expect(guidedJson).toEqual({ extraBody: { guided_json: jsonSchema } });

    const guidedGrammar = buildOllamaGrammarConstrainedPayload(
      { enabled: true },
      { guidanceTarget: 'vllm', gbnfGrammar },
    );
    expect(guidedGrammar).toEqual({ extraBody: { guided_grammar: gbnfGrammar } });

    const schemaPrecedence = buildOllamaGrammarConstrainedPayload(
      { enabled: true, jsonSchema },
      { guidanceTarget: 'vllm', gbnfGrammar },
    );
    expect(schemaPrecedence).toEqual({ extraBody: { guided_json: jsonSchema } });
  });

  it('returns an empty payload when a vllm target has nothing to guide with', () => {
    expect(buildOllamaGrammarConstrainedPayload({ enabled: true }, { guidanceTarget: 'vllm' })).toEqual({});
  });

  it('never mutates frozen inputs and stays deterministic across calls', () => {
    const frozenRequest = deepFreeze({
      enabled: true,
      jsonSchema: JSON.parse(JSON.stringify(jsonSchema)),
    });
    const first = buildOllamaGrammarConstrainedPayload(frozenRequest);
    const second = buildOllamaGrammarConstrainedPayload(frozenRequest);
    expect(first).toEqual(second);
    expect(frozenRequest).toEqual({ enabled: true, jsonSchema });
  });
});
