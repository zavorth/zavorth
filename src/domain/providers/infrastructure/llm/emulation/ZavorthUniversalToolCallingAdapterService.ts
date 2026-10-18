import {
  CanonicalToolExtractionPipeline,
  hasLikelyToolIntent,
  type EmulatedToolParsingResult,
  type ExtractionOptions,
} from './CanonicalToolExtractionPipeline.js';
import type { ToolDefinition } from '../../../../../providers/ILlmProvider.js';

export { hasLikelyToolIntent };
export type {
  ExtractedToolCall,
  ToolCallReceipt,
  EmulatedToolParsingResult,
  ExtractionOptions,
} from './CanonicalToolExtractionPipeline.js';

export interface ProviderCapabilityProfile {
  readonly supportsNativeTools: boolean;
  readonly preferredEmulationFormat?: 'XML_TAGS' | 'JSON_BLOCKS';
}

export type EmulationFormat = 'XML_TAGS' | 'JSON_BLOCKS';

/**
 * Facade over the canonical extraction pipeline plus the emulation text
 * formatters. Extraction logic itself lives in CanonicalToolExtractionPipeline
 * so the synchronous chat route and the streaming route share one engine.
 */
export class ZavorthUniversalToolCallingAdapterService {
  private readonly pipeline = new CanonicalToolExtractionPipeline();

  public buildPromptToolSpecifications(
    tools: readonly ToolDefinition[],
    format: 'XML_TAGS' | 'JSON_BLOCKS' = 'XML_TAGS'
  ): string {
    if (!tools || tools.length === 0) {
      return '';
    }

    if (format === 'JSON_BLOCKS') {
      const toolSchemas = tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      }));
      return [
        '# AVAILABLE TOOLS',
        'To invoke a tool, output a JSON code block in this exact schema:',
        '```json',
        '{\n  "tool": "tool_name",\n  "parameters": { ... }\n}',
        '```',
        '# TOOLS DEFINITIONS:',
        '```json',
        JSON.stringify(toolSchemas, null, 2),
        '```',
      ].join('\n');
    }

    // Default XML format
    const lines: string[] = [
      '# TOOLS SYSTEM',
      'You have access to the following tools. To call a tool, respond with an XML block in this format:',
      '<tool_call>',
      '  <name>tool_name</name>',
      '  <parameters>{"param": "value"}</parameters>',
      '</tool_call>',
      '',
      '<tools>',
    ];

    for (const tool of tools) {
      lines.push(`  <tool name="${tool.name}">`);
      lines.push(`    <description>${tool.description}</description>`);
      lines.push(`    <parameters>${JSON.stringify(tool.parameters)}</parameters>`);
      lines.push('  </tool>');
    }

    lines.push('</tools>');
    return lines.join('\n');
  }

  public extractToolInvocations(rawText: string, options?: ExtractionOptions): EmulatedToolParsingResult {
    return this.pipeline.extract(rawText, options);
  }

  public formatToolResponse(
    toolName: string,
    resultPayload: string,
    format: EmulationFormat = 'XML_TAGS'
  ): string {
    if (format === 'JSON_BLOCKS') {
      return [
        '```json',
        JSON.stringify({
          tool_response: toolName,
          result: resultPayload,
        }, null, 2),
        '```',
      ].join('\n');
    }

    return `<tool_response>\n  <name>${escapeXmlText(toolName)}</name>\n  <result>${escapeXmlText(resultPayload)}</result>\n</tool_response>`;
  }

  public resolveExecutionTrack(capability: ProviderCapabilityProfile): 'NATIVE' | 'EMULATED' {
    return capability.supportsNativeTools ? 'NATIVE' : 'EMULATED';
  }
}

function escapeXmlText(value: string): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
