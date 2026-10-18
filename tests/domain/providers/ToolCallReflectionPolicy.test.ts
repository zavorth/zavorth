import { describe, it, expect } from '@jest/globals';
import {
  assessToolCallBatch,
  buildToolCallReflectionPrompt,
  createToolCallReflectionState,
  isTruncatedToolOutput,
  normalizeToolNameKey,
  resolveToolName,
  TOOL_CALL_MAX_STRIKES,
} from '../../../src/domain/providers/infrastructure/llm/ToolCallReflectionPolicy.js';
import type {
  DroppedToolCallCandidate,
  EmulatedToolParsingResult,
  ToolCallReceipt,
} from '../../../src/domain/providers/infrastructure/llm/emulation/CanonicalToolExtractionPipeline.js';

function receipt(overrides: Partial<ToolCallReceipt> = {}): ToolCallReceipt {
  return {
    id: 'call-1',
    name: 'read_file',
    dialect: 'xml',
    coercedFields: [],
    schemaViolations: [],
    jsonRepaired: false,
    nameRepaired: false,
    argumentsUnparsed: false,
    ...overrides,
  };
}

function parsedResult(input: {
  calls?: number;
  receipts?: ToolCallReceipt[];
  dropped?: DroppedToolCallCandidate[];
}): Pick<EmulatedToolParsingResult, 'toolCalls' | 'receipts'> & {
  droppedCandidates: DroppedToolCallCandidate[];
} {
  const calls = Array.from({ length: input.calls ?? 0 }, (_, index) => ({
    id: `call-${index}`,
    name: 'read_file',
    parameters: {},
    rawInvocationSnippet: '',
  }));
  return {
    toolCalls: calls,
    receipts: input.receipts ?? [],
    droppedCandidates: input.dropped ?? [],
  };
}

describe('ToolCallReflectionPolicy', () => {
  describe('resolveToolName', () => {
    it('resolves exact, case-insensitive and separator-normalized names to the canonical offered casing', () => {
      expect(resolveToolName('read_file', ['read_file'])).toBe('read_file');
      expect(resolveToolName('Read_File', ['read_file'])).toBe('read_file');
      expect(resolveToolName('Read-File', ['read_file'])).toBe('read_file');
      expect(resolveToolName('read file', ['read_file'])).toBe('read_file');
    });

    it('repairs a unique single-edit typo against the offered tools', () => {
      expect(resolveToolName('read_fil', ['read_file', 'web_search'])).toBe('read_file');
    });

    it('refuses ambiguous normalized matches instead of guessing', () => {
      expect(resolveToolName('Read-File', ['read_file', 'read.file'])).toBeNull();
    });

    it('returns null when no offered tool is close enough', () => {
      expect(resolveToolName('delete_everything', ['read_file'])).toBeNull();
    });

    it('normalizes separators and repeated whitespace deterministically', () => {
      expect(normalizeToolNameKey('  Read -- File  ')).toBe('read_file');
    });
  });

  describe('buildToolCallReflectionPrompt', () => {
    it('builds an XML prompt that keeps the canonical format and the not-recognized notice', () => {
      const prompt = buildToolCallReflectionPrompt({
        format: 'XML_TAGS',
        toolNames: ['read_file', 'web_search'],
      });

      expect(prompt).toContain('format was not recognized');
      expect(prompt).toContain('<tool_call>');
      expect(prompt).toContain('<name>tool_name</name>');
      expect(prompt).toContain('read_file, web_search');
    });

    it('builds a JSON-blocks prompt matching the injected dialect', () => {
      const prompt = buildToolCallReflectionPrompt({
        format: 'JSON_BLOCKS',
        toolNames: ['read_file'],
      });

      expect(prompt).toContain('```json');
      expect(prompt).toContain('"tool"');
      expect(prompt).not.toContain('<tool_call>');
    });

    it('defaults to the XML emulation contract when no format is provided', () => {
      expect(buildToolCallReflectionPrompt({ toolNames: [] })).toContain('<tool_call>');
    });
  });

  describe('isTruncatedToolOutput', () => {
    it('fires only on completion-budget cutoffs that show tool intent', () => {
      expect(isTruncatedToolOutput({ content: 'vou buscar <tool_call>web', finishReason: 'length' })).toBe(true);
      expect(isTruncatedToolOutput({ content: '{"tool": "read_file"', finishReason: 'length' })).toBe(true);
      expect(isTruncatedToolOutput({ content: 'plain answer', finishReason: 'length' })).toBe(false);
      expect(
        isTruncatedToolOutput({ content: 'vou usar read_file', finishReason: 'stop', offeredTools: ['read_file'] }),
      ).toBe(false);
    });
  });

  describe('assessToolCallBatch', () => {
    it('proceeds on a mixed batch and keeps valid calls executable', () => {
      const assessment = assessToolCallBatch({
        parsed: parsedResult({ calls: 2, dropped: [{ name: 'ghost_tool', snippet: '...' }] }),
      });

      expect(assessment.action).toBe('proceed');
      expect(assessment.quality.executable).toBe(2);
      expect(assessment.quality.droppedInvalidName).toBe(1);
      expect(assessment.executableCallIds).toEqual(['call-0', 'call-1']);
    });

    it('asks for a reflection attempt when nothing is executable and candidates were invalid', () => {
      const assessment = assessToolCallBatch({
        parsed: parsedResult({ dropped: [{ name: 'ghost_tool', snippet: '...' }] }),
      });

      expect(assessment.action).toBe('reflect');
      expect(assessment.state.strikes['invalid-name']).toBe(1);
      expect(assessment.state.strikes['invalid-json']).toBe(0);
    });

    it('tracks strikes per failure class independently and refuses at the limit', () => {
      let state = createToolCallReflectionState();
      const jsonOnly = () => parsedResult({ receipts: [receipt({ argumentsUnparsed: true })] });
      const nameOnly = () => parsedResult({ dropped: [{ name: 'ghost_tool', snippet: '' }] });

      let assessment = assessToolCallBatch({ parsed: jsonOnly(), state });
      state = assessment.state;
      assessment = assessToolCallBatch({ parsed: jsonOnly(), state });
      state = assessment.state;

      expect(assessment.state.strikes['invalid-json']).toBe(2);
      expect(assessment.state.strikes['invalid-name']).toBe(0);

      assessment = assessToolCallBatch({ parsed: nameOnly(), state });
      expect(assessment.action).toBe('reflect');
      state = assessment.state;

      assessment = assessToolCallBatch({ parsed: jsonOnly(), state });
      expect(assessment.action).toBe('refuse');
      expect(assessment.state.strikes['invalid-json']).toBe(TOOL_CALL_MAX_STRIKES);
      expect(assessment.reasons.join(' ')).toContain('strike limit');
    });

    it('refuses without strikes when the tool output was truncated', () => {
      const assessment = assessToolCallBatch({
        parsed: parsedResult({ calls: 1 }),
        truncated: true,
      });

      expect(assessment.action).toBe('refuse');
      expect(assessment.quality.truncated).toBe(true);
      expect(assessment.quality.executable).toBe(1);
      expect(assessment.state.strikes['invalid-name']).toBe(0);
      expect(assessment.state.strikes['invalid-json']).toBe(0);
      expect(assessment.reasons.join(' ')).toContain('truncated');
    });

    it('counts repaired names in the quality entry without treating them as failures', () => {
      const assessment = assessToolCallBatch({
        parsed: parsedResult({
          calls: 1,
          receipts: [receipt({ nameRepaired: true })],
        }),
      });

      expect(assessment.quality.nameRepaired).toBe(1);
      expect(assessment.quality.executable).toBe(1);
      expect(assessment.state.strikes['invalid-name']).toBe(0);
      expect(assessment.action).toBe('proceed');
    });
  });
});
