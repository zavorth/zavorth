import {
  CanonicalToolExtractionPipeline,
  hasLikelyToolIntent,
  type EmulatedToolParsingResult,
  type ExtractionOptions,
} from './CanonicalToolExtractionPipeline.js';
import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';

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

export type ToolInteractionTrack = 'NATIVE' | 'EMULATED' | 'UNKNOWN';

/** Emulation prompt depth the request phase should inject for a route. */
export type ToolInteractionInjection = 'full' | 'minimal' | 'none';

/** Single resolved decision for how tool calling is handled on a route. */
export interface ToolInteractionPlan {
  readonly track: ToolInteractionTrack;
  readonly injection: ToolInteractionInjection;
  readonly emulationFormat: EmulationFormat;
}

/** Inputs consumed by the single tool-interaction decision point. */
export interface ToolInteractionInputs {
  /** Observed track from the capability tracker (learned from real traffic). */
  readonly observedTrack?: 'native' | 'emulated' | 'unknown' | null;
  /** Declared capability profile, when the route is known out of band. */
  readonly capability?: ProviderCapabilityProfile;
  /** Runtime override: force the full emulation prompt regardless of track. */
  readonly forceFullEmulation?: boolean;
  /** Runtime override: force the minimal dialect hint regardless of track. */
  readonly forceMinimalHint?: boolean;
}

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

  /**
   * Single decision point for tool-calling handling on a route: combines the
   * observed capability track with an optional declared profile and runtime
   * overrides into one plan consumed by the request phase. A declared profile
   * wins over observation; an unobserved route stays UNKNOWN (conservative).
   */
  public resolveToolInteractionPlan(inputs: ToolInteractionInputs = {}): ToolInteractionPlan {
    const declared = inputs.capability?.supportsNativeTools;
    const observed = inputs.observedTrack ?? 'unknown';
    const track: ToolInteractionTrack =
      declared === true
        ? 'NATIVE'
        : declared === false
          ? 'EMULATED'
          : observed === 'native'
            ? 'NATIVE'
            : observed === 'emulated'
              ? 'EMULATED'
              : 'UNKNOWN';
    const injection: ToolInteractionInjection =
      inputs.forceFullEmulation === true || track === 'EMULATED'
        ? 'full'
        : inputs.forceMinimalHint === true || track === 'UNKNOWN'
          ? 'minimal'
          : 'none';
    return {
      track,
      injection,
      emulationFormat: inputs.capability?.preferredEmulationFormat ?? 'XML_TAGS',
    };
  }

  public resolveExecutionTrack(capability: ProviderCapabilityProfile): 'NATIVE' | 'EMULATED' {
    return this.resolveToolInteractionPlan({ capability }).track === 'NATIVE' ? 'NATIVE' : 'EMULATED';
  }
}

function escapeXmlText(value: string): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
