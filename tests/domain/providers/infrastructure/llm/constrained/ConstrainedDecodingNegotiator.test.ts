import {
  negotiateConstrainedDecoding,
  type ConstrainedDecodingNegotiationInputs,
} from '../../../../../../src/domain/providers/infrastructure/llm/constrained/ConstrainedDecodingNegotiator.js';
import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read', parameters: { type: 'object', properties: { path: { type: 'string', description: 'Path' } } } },
  { name: 'web_search', description: 'Search', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Query' } } } },
];

function frozenInputs(inputs: ConstrainedDecodingNegotiationInputs): ConstrainedDecodingNegotiationInputs {
  return deepFreeze(JSON.parse(JSON.stringify(inputs)) as ConstrainedDecodingNegotiationInputs);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

describe('ConstrainedDecodingNegotiator (F9)', () => {
  describe('request gating', () => {
    it('returns null when no request is present', () => {
      expect(
        negotiateConstrainedDecoding({ inspection: { protocolFamily: 'claude_native' } }),
      ).toBeNull();
    });

    it('returns null when the request is disabled', () => {
      expect(
        negotiateConstrainedDecoding({
          request: { enabled: false },
          inspection: { protocolFamily: 'claude_native' },
        }),
      ).toBeNull();
    });
  });

  describe('native_constrained family selection', () => {
    it('maps claude_native to the anthropic family', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'claude_native' },
      });
      expect(plan).toEqual({ mode: 'json_schema', receipt: 'native_constrained', family: 'anthropic' });
    });

    it('maps gemini_native to the gemini family', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'gemini_native' },
      });
      expect(plan?.family).toBe('gemini');
      expect(plan?.receipt).toBe('native_constrained');
    });

    it('maps ollama_native to the ollama_vllm family with ollama guidance', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'ollama_native' },
      });
      expect(plan).toEqual({
        mode: 'grammar',
        receipt: 'native_constrained',
        family: 'ollama_vllm',
        guidanceTarget: 'ollama',
      });
    });

    it('maps openai_compatible with structured output to the openai family', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: true },
      });
      expect(plan).toEqual({ mode: 'json_schema', receipt: 'native_constrained', family: 'openai' });
    });

    it('maps openai_compatible grammar endpoints to ollama_vllm with vllm guidance', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'openai_compatible', deploymentGrammarSupport: true },
      });
      expect(plan).toEqual({
        mode: 'grammar',
        receipt: 'native_constrained',
        family: 'ollama_vllm',
        guidanceTarget: 'vllm',
      });
    });
  });

  describe('resilient fallback switching', () => {
    it('degrades to dsl_fallback when the route is unsupported', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'bespoke' },
      });
      expect(plan).toEqual({ mode: 'unsupported', receipt: 'dsl_fallback', family: null });
    });

    it('degrades to dsl_fallback when claude lacks native tool support', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'claude_native', supportsNativeTools: false },
      });
      expect(plan).toEqual({ mode: 'unsupported', receipt: 'dsl_fallback', family: null });
    });

    it('degrades to dsl_fallback when the forced tool is not offered', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true, forcedToolName: 'missing_tool' },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: true },
      });
      expect(plan).toEqual({ mode: 'json_schema', receipt: 'dsl_fallback', family: null });
    });

    it('degrades to dsl_fallback when forcing a tool with no tools offered at all', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true, forcedToolName: 'read_file' },
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: true },
      });
      expect(plan?.receipt).toBe('dsl_fallback');
    });

    it('keeps native extraction when the forced tool exists among offered tools', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true, forcedToolName: 'read_file' },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: true },
      });
      expect(plan?.receipt).toBe('native_constrained');
    });

    it('keeps native extraction when a schema synthesis path exists despite a missing forced tool', () => {
      const plan = negotiateConstrainedDecoding({
        request: {
          enabled: true,
          forcedToolName: 'missing_tool',
          jsonSchema: { type: 'object', properties: { answer: { type: 'string' } } },
        },
        tools,
        inspection: { protocolFamily: 'claude_native' },
      });
      expect(plan).toEqual({ mode: 'json_schema', receipt: 'native_constrained', family: 'anthropic' });
    });
  });

  describe('tool-only native delivery (ADR-058)', () => {
    it('negotiates native_constrained for a tool-only call on a tool-capable openai_compatible route without structured output', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: false, supportsNativeTools: true },
      });
      expect(plan).toEqual({ mode: 'json_schema', receipt: 'native_constrained', family: 'openai' });
    });

    it('keeps dsl_fallback for a tool-only call when the route declares no native tool support', () => {
      const plan = negotiateConstrainedDecoding({
        request: { enabled: true },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: false, supportsNativeTools: false },
      });
      expect(plan?.receipt).toBe('dsl_fallback');
    });
  });

  describe('purity', () => {
    it('is deterministic and does not mutate frozen inputs', () => {
      const inputs = frozenInputs({
        request: { enabled: true, forcedToolName: 'read_file' },
        tools,
        inspection: { protocolFamily: 'openai_compatible', structuredOutput: true },
      });
      const first = negotiateConstrainedDecoding(inputs);
      const second = negotiateConstrainedDecoding(inputs);
      expect(first).toEqual(second);
      expect(first?.receipt).toBe('native_constrained');
    });
  });
});
