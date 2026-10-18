import { ZavorthJsonSchemaRepairService } from '../repair/ZavorthJsonSchemaRepairService.js';
import { DialectPackRegistry } from './DialectPackRegistry.js';
import { coerceToolArguments } from './ToolArgumentCoercion.js';
import type { ToolDefinition } from '../../../../../providers/ILlmProvider.js';

export interface ExtractedToolCall {
  readonly id: string;
  readonly name: string;
  readonly parameters: Record<string, unknown>;
  readonly rawInvocationSnippet: string;
}

/** Provenance receipt for one extracted call: how it was understood. */
export interface ToolCallReceipt {
  readonly id: string;
  readonly name: string;
  readonly dialect: string;
  /** Argument fields whose types were coerced to match the tool schema. */
  readonly coercedFields: readonly string[];
  /** Schema requirements the call violates after coercion (call is still kept). */
  readonly schemaViolations: readonly string[];
  /** True when the tool-name JSON needed deterministic repair to parse. */
  readonly jsonRepaired: boolean;
}

export interface EmulatedToolParsingResult {
  readonly hasToolCalls: boolean;
  readonly toolCalls: readonly ExtractedToolCall[];
  readonly cleanConversationalText: string;
  /** Which extraction channels matched, in match order (e.g. 'xml', 'inline-json', 'pack:legacy-func'). */
  readonly dialects: readonly string[];
  /** Candidates discarded because their name is not among the offered tools. */
  readonly droppedByGrounding: number;
  /** Per-call receipts, aligned with toolCalls; empty when nothing extracted. */
  readonly receipts: readonly ToolCallReceipt[];
}

export interface ExtractionOptions {
  /**
   * Tool names valid for this turn. When provided, candidates that name
   * anything outside this set are discarded instead of producing phantom
   * tool calls. When omitted, extraction keeps legacy behavior (accept all).
   */
  readonly offeredTools?: readonly string[];
  /** Dialect pack source for the extra pass; defaults to the shared registry. */
  readonly packRegistry?: DialectPackRegistry;
  /**
   * Parameter schemas of the offered tools, keyed by lowercased tool name.
   * When provided, extracted arguments are coerced to the declared types and
   * schema violations are recorded in the per-call receipt.
   */
  readonly offeredToolSchemas?: ReadonlyMap<string, ToolDefinition['parameters']>;
}

/**
 * Name keys that unambiguously announce a tool invocation and are trusted
 * without grounding; keys in UNTRUSTED_NAME_KEYS collide with ordinary JSON
 * payloads and require grounding against the offered tools.
 */
const TRUSTED_NAME_KEYS: readonly string[] = ['tool', 'tool_name'];
const UNTRUSTED_NAME_KEYS: readonly string[] = ['name', 'function', 'function_name', 'action'];
const ARGS_KEYS: readonly string[] = ['arguments', 'parameters', 'args', 'input'];

/**
 * Cheap intent probe: true when the text plausibly tried to invoke a tool
 * but no supported dialect matched ÔÇö the signal that triggers the one-turn
 * self-repair upstream. Offered names make a raw mention count as intent.
 */
export function hasLikelyToolIntent(rawText: string, offeredTools?: readonly string[]): boolean {
  if (!rawText) {
    return false;
  }
  const lowered = rawText.toLowerCase();
  if (lowered.includes('<tool') || lowered.includes('"tool') || lowered.includes('tool_call')) {
    return true;
  }
  if (offeredTools) {
    for (const name of offeredTools) {
      if (name && lowered.includes(name.toLowerCase())) {
        return true;
      }
    }
  }
  return false;
}

const ALL_NAME_KEYS: readonly string[] = [...TRUSTED_NAME_KEYS, ...UNTRUSTED_NAME_KEYS];

function resolveField(data: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function resolveArgsValue(data: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  for (const key of keys) {
    const value = data[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  }
  return {};
}

/**
 * Values inside <arg_value> arrive as raw text, not JSON. Keep the text
 * intact except for exact JSON primitives, so "10" becomes 10 while
 * "Celcoin API Pix" stays a string.
 */
function parseArgKeyValue(raw: string): unknown {
  const value = raw.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

export interface ProviderCapabilityProfile {
  readonly supportsNativeTools: boolean;
  readonly preferredEmulationFormat?: 'XML_TAGS' | 'JSON_BLOCKS';
}

export type EmulationFormat = 'XML_TAGS' | 'JSON_BLOCKS';

function extractBalancedJson(text: string, startIndex: number): { json: string; endIndex: number } | null {
  let depth = 0;
  let inString = false;
  let isEscaped = false;
  for (let i = startIndex; i < text.length; i += 1) {
    const char = text[i];
    if (isEscaped) { isEscaped = false; continue; }
    if (char === '\\' && inString) { isEscaped = true; continue; }
    if (char === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return { json: text.slice(startIndex, i + 1), endIndex: i + 1 };
    }
  }
  return null;
}

export class ZavorthUniversalToolCallingAdapterService {
  private readonly jsonRepair = new ZavorthJsonSchemaRepairService();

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
    if (!rawText || rawText.trim().length === 0) {
      return {
        hasToolCalls: false,
        toolCalls: [],
        cleanConversationalText: '',
        dialects: [],
        droppedByGrounding: 0,
        receipts: [],
      };
    }

    const text = rawText;
    const toolCalls: ExtractedToolCall[] = [];
    const rawSnippets: string[] = [];
    const dialects: string[] = [];
    let droppedByGrounding = 0;
    let callCounter = 0;
    const callMeta: Array<{ dialect: string; jsonRepaired: boolean }> = [];

    const offeredSet = options?.offeredTools
      ? new Set(options.offeredTools.map((name) => String(name).toLowerCase()))
      : null;
    const acceptCall = (name: string, trusted: boolean): boolean => {
      if (!offeredSet) {
        return trusted;
      }
      if (offeredSet.has(name.toLowerCase())) {
        return true;
      }
      droppedByGrounding += 1;
      return false;
    };

    // 1. Extract XML <tool_call> blocks (canonical emulation format).
    let searchStart = 0;
    while (searchStart < text.length) {
      const openTagIdx = text.indexOf('<tool_call>', searchStart);
      if (openTagIdx < 0) break;

      const closeTagIdx = text.indexOf('</tool_call>', openTagIdx + 11);
      if (closeTagIdx < 0) break;

      const blockSnippet = text.substring(openTagIdx, closeTagIdx + 12);
      const innerContent = text.substring(openTagIdx + 11, closeTagIdx);

      const nameStart = innerContent.indexOf('<name>');
      const nameEnd = innerContent.indexOf('</name>', nameStart + 6);

      let toolName = '';
      if (nameStart >= 0 && nameEnd > nameStart) {
        toolName = innerContent.substring(nameStart + 6, nameEnd).trim();
      }

      const paramStart = innerContent.indexOf('<parameters>');
      const paramEnd = innerContent.indexOf('</parameters>', paramStart + 12);

      let rawParamString = '{}';
      if (paramStart >= 0 && paramEnd > paramStart) {
        rawParamString = innerContent.substring(paramStart + 12, paramEnd).trim();
      }

      if (toolName && acceptCall(toolName, true)) {
        const repairRes = this.jsonRepair.parseSafe<Record<string, unknown>>(rawParamString, {});
        toolCalls.push({
          id: `call-emulated-${Date.now()}-${callCounter++}`,
          name: toolName,
          parameters: repairRes.data || {},
          rawInvocationSnippet: blockSnippet,
        });
        rawSnippets.push(blockSnippet);
        if (!dialects.includes('xml')) dialects.push('xml');
        callMeta.push({ dialect: 'xml', jsonRepaired: repairRes.repaired });
      }

      searchStart = closeTagIdx + 12;
    }

    // 1b. Extract <tool_call> blocks in the GLM/Hermes native dialect: the
    //     tool name follows the opening tag directly and arguments arrive as
    //     repeated <arg_key>/<arg_value> pairs instead of <name>/<parameters>.
    //     The canonical pass above ignores these blocks (no <name> tag), which
    //     used to leak raw XML into the final answer.
    let argKeySearch = 0;
    while (argKeySearch < text.length) {
      const openTagIdx = text.indexOf('<tool_call>', argKeySearch);
      if (openTagIdx < 0) break;

      const closeTagIdx = text.indexOf('</tool_call>', openTagIdx + 11);
      if (closeTagIdx < 0) break;

      const blockSnippet = text.substring(openTagIdx, closeTagIdx + 12);
      const innerContent = text.substring(openTagIdx + 11, closeTagIdx);
      argKeySearch = closeTagIdx + 12;

      if (rawSnippets.includes(blockSnippet)) {
        continue; // already captured by the canonical <name>/<parameters> pass
      }

      const toolName = innerContent.split('<')[0].trim();
      if (!toolName || !/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(toolName)) {
        continue;
      }

      const parameters: Record<string, unknown> = {};
      const pairRegex = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g;
      let pair: RegExpExecArray | null;
      while ((pair = pairRegex.exec(innerContent)) !== null) {
        const key = pair[1].trim();
        if (key) {
          parameters[key] = parseArgKeyValue(pair[2]);
        }
      }

      if (acceptCall(toolName, true)) {
        toolCalls.push({
          id: `call-emulated-${Date.now()}-${callCounter++}`,
          name: toolName,
          parameters,
          rawInvocationSnippet: blockSnippet,
        });
        rawSnippets.push(blockSnippet);
        if (!dialects.includes('xml-arg-key')) dialects.push('xml-arg-key');
        callMeta.push({ dialect: 'xml-arg-key', jsonRepaired: false });
      }
    }

    // 2. Extract DeepSeek-style <function>name</function>({...}) blocks.
    let functionSearch = 0;
    while (functionSearch < text.length) {
      const openIdx = text.indexOf('<function>', functionSearch);
      if (openIdx < 0) break;
      const nameStart = openIdx + '<function>'.length;
      const nameEnd = text.indexOf('</function>', nameStart);
      if (nameEnd < 0) break;
      const toolName = text.substring(nameStart, nameEnd).trim();
      const jsonStart = text.indexOf('{', nameEnd);
      if (jsonStart < 0) break;
      const balanced = extractBalancedJson(text, jsonStart);
      if (!balanced) break;
      if (toolName && acceptCall(toolName, true)) {
        const repairRes = this.jsonRepair.parseSafe<Record<string, unknown>>(balanced.json, {});
        toolCalls.push({
          id: `call-emulated-${Date.now()}-${callCounter++}`,
          name: toolName,
          parameters: repairRes.data || {},
          rawInvocationSnippet: text.substring(openIdx, balanced.endIndex),
        });
        rawSnippets.push(text.substring(openIdx, balanced.endIndex));
        if (!dialects.includes('function-block')) dialects.push('function-block');
        callMeta.push({ dialect: 'function-block', jsonRepaired: repairRes.repaired });
      }
      functionSearch = balanced.endIndex;
    }

    // 3. Extract ```json blocks with {"tool": ..., "parameters": {...}} (JSON_BLOCKS format).
    if (toolCalls.length === 0) {
      let codeSearch = 0;
      while (codeSearch < text.length) {
        const fenceStart = text.indexOf('```json', codeSearch);
        if (fenceStart < 0) break;

        const fenceEnd = text.indexOf('```', fenceStart + 7);
        if (fenceEnd < 0) break;

        const snippet = text.substring(fenceStart, fenceEnd + 3);
        const jsonContent = text.substring(fenceStart + 7, fenceEnd).trim();
        const parsed = this.jsonRepair.parseSafe<Record<string, unknown>>(jsonContent);
        const data = parsed.success ? parsed.data : null;
        const name = data ? resolveField(data, ALL_NAME_KEYS) : null;

        if (name && acceptCall(name, true)) {
          toolCalls.push({
            id: `call-emulated-${Date.now()}-${callCounter++}`,
            name,
            parameters: resolveArgsValue(data as Record<string, unknown>, ARGS_KEYS),
            rawInvocationSnippet: snippet,
          });
          rawSnippets.push(snippet);
          if (!dialects.includes('fenced-json')) dialects.push('fenced-json');
          callMeta.push({ dialect: 'fenced-json', jsonRepaired: parsed.repaired });
        }

        codeSearch = fenceEnd + 3;
      }
    }

    // 4. Extract inline JSON tool invocations ({"tool|name|action": "...", "arguments|parameters|args|input": {...}}).
    if (toolCalls.length === 0) {
      let jsonSearch = 0;
      while (jsonSearch < text.length) {
        const jsonStart = text.indexOf('{', jsonSearch);
        if (jsonStart < 0) break;
        const balanced = extractBalancedJson(text, jsonStart);
        if (!balanced) break;
        const parsed = this.jsonRepair.parseSafe<Record<string, unknown>>(balanced.json);
        const data = parsed.success ? parsed.data : null;
        const name = data ? resolveField(data, ALL_NAME_KEYS) : null;
        if (name && acceptCall(name, true)) {
          toolCalls.push({
            id: `call-emulated-${Date.now()}-${callCounter++}`,
            name,
            parameters: resolveArgsValue(data as Record<string, unknown>, ARGS_KEYS),
            rawInvocationSnippet: balanced.json,
          });
          rawSnippets.push(balanced.json);
          if (!dialects.includes('inline-json')) dialects.push('inline-json');
          callMeta.push({ dialect: 'inline-json', jsonRepaired: parsed.repaired });
        }
        jsonSearch = balanced.endIndex;
      }
    }

    // 5. Dialect packs from the user config directory: JSON scans with
    //    pack-provided key sets. Untrusted packs only act when grounding is
    //    available; markers restrict a pack to text that shows its signal.
    if (toolCalls.length === 0) {
      const registry = options?.packRegistry ?? DialectPackRegistry.getInstance();
      for (const pack of registry.getPacks()) {
        if (pack.markers.length > 0 && !pack.markers.some((marker) => text.includes(marker))) {
          continue;
        }
        let packSearch = 0;
        while (packSearch < text.length) {
          const jsonStart = text.indexOf('{', packSearch);
          if (jsonStart < 0) break;
          const balanced = extractBalancedJson(text, jsonStart);
          if (!balanced) break;
          const parsed = this.jsonRepair.parseSafe<Record<string, unknown>>(balanced.json);
          const data = parsed.success ? parsed.data : null;
          const name = data ? resolveField(data, pack.nameKeys) : null;
          if (name && acceptCall(name, pack.trusted)) {
            toolCalls.push({
              id: `call-emulated-${Date.now()}-${callCounter++}`,
              name,
              parameters: resolveArgsValue(data as Record<string, unknown>, pack.argsKeys),
              rawInvocationSnippet: balanced.json,
            });
            rawSnippets.push(balanced.json);
            const tag = `pack:${pack.id}`;
            if (!dialects.includes(tag)) dialects.push(tag);
            callMeta.push({ dialect: tag, jsonRepaired: parsed.repaired });
          }
          packSearch = balanced.endIndex;
        }
      }
    }

    // 6. Typed forgiveness: coerce extracted arguments to the declared tool
    //    schemas and build per-call provenance receipts.
    const receipts: ToolCallReceipt[] = [];
    for (let i = 0; i < toolCalls.length; i += 1) {
      const call = toolCalls[i];
      if (!call) {
        continue;
      }
      const meta = callMeta[i] ?? { dialect: 'unknown', jsonRepaired: false };
      const schema = options?.offeredToolSchemas?.get(call.name.toLowerCase());
      let parameters = call.parameters;
      let coercedFields: readonly string[] = [];
      let schemaViolations: readonly string[] = [];
      if (schema) {
        const coerced = coerceToolArguments(parameters, schema);
        parameters = coerced.parameters;
        coercedFields = coerced.coercedFields;
        schemaViolations = coerced.schemaViolations;
      }
      toolCalls[i] = { ...call, parameters };
      receipts.push({
        id: call.id,
        name: call.name,
        dialect: meta.dialect,
        coercedFields,
        schemaViolations,
        jsonRepaired: meta.jsonRepaired,
      });
    }

    // Remove raw tool call snippets to produce clean conversational text.
    let cleanText = rawText;
    for (const snippet of rawSnippets) {
      cleanText = cleanText.replace(snippet, '');
    }

    return {
      hasToolCalls: toolCalls.length > 0,
      toolCalls,
      cleanConversationalText: cleanText.trim(),
      dialects,
      droppedByGrounding,
      receipts,
    };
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
