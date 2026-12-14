import { ZavorthJsonSchemaRepairService } from '../repair/ZavorthJsonSchemaRepairService.js';
import { BUILT_IN_TOOL_DIALECTS } from './BuiltInToolDialects.js';
import { DialectPackRegistry, type ToolDialectManifest, type ToolDialectSection } from './DialectPackRegistry.js';
import { coerceToolArguments } from './ToolArgumentCoercion.js';
import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { resolveToolName } from '../ToolCallReflectionPolicy.js';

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
  /** True when the tool name was deterministically repaired to an offered name. */
  readonly nameRepaired: boolean;
  /** True when the argument JSON could not be parsed even after repair (call kept with empty arguments). */
  readonly argumentsUnparsed: boolean;
}

/** Candidate rejected during grounding, kept for reflection and error synthesis. */
export interface DroppedToolCallCandidate {
  readonly name: string;
  /** Capped raw snippet of the rejected invocation. */
  readonly snippet: string;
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
  /** Candidates rejected by grounding, for reflection policy and error-result synthesis. */
  readonly droppedCandidates?: readonly DroppedToolCallCandidate[];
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

const jsonRepair = new ZavorthJsonSchemaRepairService();

/**
 * Cheap intent probe: true when the text plausibly tried to invoke a tool
 * but no supported dialect matched — the signal that triggers the one-turn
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

/**
 * Canonical tool-call extraction pipeline: the single pure engine that turns
 * raw model text into grounded tool invocations, independent of the channel
 * that produced the text. Both the synchronous chat route and the streaming
 * route funnel through this module, so extraction, dialect decoding, type
 * coercion and raw-fragment purge can never diverge between channels.
 * Extraction is manifest-driven: built-in dialect manifests are merged with
 * user manifests from the registry (builtin < learned < config by id) and
 * executed by one interpreter.
 */
export class CanonicalToolExtractionPipeline {
  public extract(rawText: string, options?: ExtractionOptions): EmulatedToolParsingResult {
    if (!rawText || rawText.trim().length === 0) {
      return {
        hasToolCalls: false,
        toolCalls: [],
        cleanConversationalText: '',
        dialects: [],
        droppedByGrounding: 0,
        receipts: [],
        droppedCandidates: [],
      };
    }

    // Some providers (MiniMax via streaming gateways) serialize special
    // tokens into the content stream as ']<]minimax[>[' artifacts between
    // markup fragments; left in place they break every tag match below and
    // leak into the visible reply.
    const text = rawText
      .replaceAll(']<]minimax[>[', '')
      .replaceAll('<]minimax[>[', '');
    const toolCalls: ExtractedToolCall[] = [];
    const rawSnippets: string[] = [];
    const dialects: string[] = [];
    const droppedCandidates: DroppedToolCallCandidate[] = [];
    let droppedByGrounding = 0;
    let callCounter = 0;
    const callMeta: Array<{
      dialect: string;
      jsonRepaired: boolean;
      nameRepaired: boolean;
      argumentsUnparsed: boolean;
    }> = [];

    const offeredSet = options?.offeredTools
      ? new Set(options.offeredTools.map((name) => String(name).toLowerCase()))
      : null;
    /**
     * Grounds a candidate name against the offered tools. Near-miss names are
     * deterministically repaired to the canonical offered casing (exact,
     * case-insensitive, separator-normalized or single-edit unique); anything
     * unresolved is dropped and exposed for the reflection policy.
     */
    const droppedSeen = new Set<string>();
    const resolveAcceptedName = (name: string, trusted: boolean, snippet: string): string | null => {
      if (!offeredSet) {
        return trusted ? name : null;
      }
      const resolved = resolveToolName(name, options?.offeredTools ?? []);
      if (resolved !== null) {
        return resolved;
      }
      // The same invocation can be seen by more than one dialect pass (for
      // example the gated inline scan and a key-based pack); a rejection is
      // counted once per distinct candidate, never once per pass.
      const key = `${name}\u0000${snippet}`;
      if (droppedSeen.has(key)) {
        return null;
      }
      droppedSeen.add(key);
      droppedByGrounding += 1;
      droppedCandidates.push({
        name,
        snippet: snippet.length > 160 ? `${snippet.slice(0, 160)}...` : snippet,
      });
      return null;
    };

    // 1. Resolve the dialect program: built-in manifests merged with user
    //    manifests from the registry (file wins over builtin by id), ordered
    //    by priority (stable sort keeps declaration order for ties).
    const registry = options?.packRegistry ?? DialectPackRegistry.getInstance();
    const merged = new Map<string, ToolDialectManifest>();
    for (const manifest of BUILT_IN_TOOL_DIALECTS) merged.set(manifest.id, manifest);
    for (const manifest of registry.getManifests()) merged.set(manifest.id, manifest); // file wins over builtin by id
    const ordered = [...merged.values()].sort((a, b) => b.priority - a.priority); // Array.sort is stable
    const isKeyBased = (manifest: ToolDialectManifest): boolean =>
      manifest.sections.length === 0 && manifest.nameKeys.length > 0;
    const structural = ordered.filter((manifest) => !isKeyBased(manifest));
    const keyBased = ordered.filter(isKeyBased);
    const nonGated = structural.filter((manifest) => !manifest.gated);
    const gated = structural.filter((manifest) => manifest.gated);

    const pushCall = (
      name: string,
      parameters: Record<string, unknown>,
      snippet: string,
      dialect: string,
      meta: { jsonRepaired: boolean; nameRepaired: boolean; argumentsUnparsed: boolean },
    ): void => {
      toolCalls.push({
        id: `call-emulated-${Date.now()}-${callCounter++}`,
        name,
        parameters,
        rawInvocationSnippet: snippet,
      });
      rawSnippets.push(snippet);
      if (!dialects.includes(dialect)) dialects.push(dialect);
      callMeta.push({ dialect, ...meta });
    };

    /**
     * Inline whole-text JSON scan shared by `json-scan` sections with empty
     * delimiters and by key-based sugar packs. The search position advances
     * past every balanced object regardless of resolution, which is what
     * makes grounding drops happen once per pass over the same object.
     */
    const runInlineJsonScan = (manifest: ToolDialectManifest, dialectTag: string): void => {
      let search = 0;
      while (search < text.length) {
        const jsonStart = text.indexOf('{', search);
        if (jsonStart < 0) break;
        const balanced = extractBalancedJson(text, jsonStart);
        if (!balanced) break;
        const parsed = jsonRepair.parseSafe<Record<string, unknown>>(balanced.json);
        const data = parsed.success ? parsed.data : null;
        const name = data ? resolveField(data, manifest.nameKeys) : null;
        const resolvedName = name ? resolveAcceptedName(name, manifest.trusted, balanced.json) : null;
        if (resolvedName) {
          pushCall(resolvedName, resolveArgsValue(data as Record<string, unknown>, manifest.argsKeys), balanced.json, dialectTag, {
            jsonRepaired: parsed.repaired,
            nameRepaired: resolvedName !== name,
            argumentsUnparsed: false,
          });
        }
        search = balanced.endIndex;
      }
    };

    /** Runs one manifest section with the exact semantics of the pass it encodes. */
    const runSection = (manifest: ToolDialectManifest, section: ToolDialectSection): void => {
      if (section.mode === 'name-tag-json-args') {
        const nameTagOpen = `<${section.nameTag ?? ''}>`;
        const nameTagClose = `</${section.nameTag ?? ''}>`;
        const argsTagOpen = `<${section.argsTag ?? ''}>`;
        const argsTagClose = `</${section.argsTag ?? ''}>`;
        let searchStart = 0;
        while (searchStart < text.length) {
          const openTagIdx = text.indexOf(section.open, searchStart);
          if (openTagIdx < 0) break;

          const closeTagIdx = text.indexOf(section.close, openTagIdx + section.open.length);
          if (closeTagIdx < 0) break;

          const blockSnippet = text.substring(openTagIdx, closeTagIdx + section.close.length);
          const innerContent = text.substring(openTagIdx + section.open.length, closeTagIdx);

          const nameStart = innerContent.indexOf(nameTagOpen);
          const nameEnd = innerContent.indexOf(nameTagClose, nameStart + nameTagOpen.length);

          let toolName = '';
          if (nameStart >= 0 && nameEnd > nameStart) {
            toolName = innerContent.substring(nameStart + nameTagOpen.length, nameEnd).trim();
          }

          const paramStart = innerContent.indexOf(argsTagOpen);
          let paramEnd = paramStart >= 0 ? innerContent.indexOf(argsTagClose, paramStart + argsTagOpen.length) : -1;
          if (paramStart >= 0 && paramEnd < 0 && section.argsTag === 'parameters') {
            paramEnd = innerContent.indexOf('</parameter>', paramStart + argsTagOpen.length);
          }

          let rawParamString = '{}';
          if (paramStart >= 0 && paramEnd > paramStart) {
            rawParamString = innerContent.substring(paramStart + argsTagOpen.length, paramEnd).trim();
          }

          const resolvedName = toolName ? resolveAcceptedName(toolName, manifest.trusted, blockSnippet) : null;
          if (resolvedName) {
            const repairRes = jsonRepair.parseSafe<Record<string, unknown>>(rawParamString, {});
            pushCall(resolvedName, repairRes.data || {}, blockSnippet, manifest.id, {
              jsonRepaired: repairRes.repaired,
              nameRepaired: resolvedName !== toolName,
              argumentsUnparsed: repairRes.success === false,
            });
          }

          searchStart = closeTagIdx + section.close.length;
        }
        return;
      }

      if (section.mode === 'name-tag-kv-args') {
        let searchIndex = 0;
        while (searchIndex < text.length) {
          const openTagIdx = text.indexOf(section.open, searchIndex);
          if (openTagIdx < 0) break;

          const closeTagIdx = text.indexOf(section.close, openTagIdx + section.open.length);
          if (closeTagIdx < 0) break;

          const blockSnippet = text.substring(openTagIdx, closeTagIdx + section.close.length);
          const innerContent = text.substring(openTagIdx + section.open.length, closeTagIdx);
          searchIndex = closeTagIdx + section.close.length;

          if (rawSnippets.includes(blockSnippet)) {
            continue; // already captured by an earlier section (e.g. the canonical <name>/<parameters> pass)
          }

          const toolName = innerContent.split('<')[0].trim();
          if (!toolName || !/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(toolName)) {
            continue;
          }

          const parameters: Record<string, unknown> = {};
          const pairRegex = new RegExp(
            `<${section.argKeyTag ?? ''}>([\\s\\S]*?)<\\/${section.argKeyTag ?? ''}>\\s*<${section.argValueTag ?? ''}>([\\s\\S]*?)<\\/${section.argValueTag ?? ''}>`,
            'g',
          );
          let pair: RegExpExecArray | null;
          while ((pair = pairRegex.exec(innerContent)) !== null) {
            const key = pair[1].trim();
            if (key) {
              parameters[key] = section.valueCoercion === 'string' ? pair[2].trim() : parseArgKeyValue(pair[2]);
            }
          }

          const resolvedName = resolveAcceptedName(toolName, manifest.trusted, blockSnippet);
          if (resolvedName) {
            pushCall(resolvedName, parameters, blockSnippet, manifest.id, {
              jsonRepaired: false,
              nameRepaired: resolvedName !== toolName,
              argumentsUnparsed: false,
            });
          }
        }
        return;
      }

      if (section.mode === 'invoke-attr-kv-args') {
        const openTags = [section.open, ...(section.openAlternatives ?? [])];
        const closeTags = [section.close, ...(section.closeAlternatives ?? [])];
        const findEarliest = (tags: readonly string[], from: number): { index: number; tag: string } | null => {
          let best: { index: number; tag: string } | null = null;
          for (const tag of tags) {
            const index = text.indexOf(tag, from);
            if (index >= 0 && (best === null || index < best.index)) {
              best = { index, tag };
            }
          }
          return best;
        };
        let searchIndex = 0;
        while (searchIndex < text.length) {
          const opened = findEarliest(openTags, searchIndex);
          if (!opened) break;
          const openIdx = opened.index;
          const tagEnd = text.indexOf('>', openIdx + opened.tag.length);
          if (tagEnd < 0) break;
          const closed = findEarliest(closeTags, tagEnd);
          if (!closed) break;
          const closeIdx = closed.index;
          const snippet = text.substring(openIdx, closeIdx + closed.tag.length);
          searchIndex = closeIdx + closed.tag.length;
          if (rawSnippets.includes(snippet)) continue;

          // Search up to the invoke close: malformed emissions may swallow
          // the attribute's closing quote into following markup, so the
          // well-formed tag slice alone may contain no closing quote.
          const attrSegment = text.substring(openIdx, Math.min(closeIdx, openIdx + 300));
          const nameMatch = /name\s*=\s*"?([^"\s<>]*)"?/.exec(attrSegment);
          // Malformed emissions can swallow the closing quote into following
          // markup ('name="workspace.write</name>...'); the name ends at '<'.
          const rawName = (nameMatch?.[1] ?? '').split('<')[0].trim();
          if (!rawName) continue;

          const inner = text.substring(tagEnd + 1, closeIdx);
          const parameters: Record<string, unknown> = {};
          const pairRegex = /<([A-Za-z_][\w.-]*)>([\s\S]*?)<\/\1>/g;
          let pair: RegExpExecArray | null;
          while ((pair = pairRegex.exec(inner)) !== null) {
            const key = pair[1];
            if (!key || key === 'invoke' || key === 'tool' || key === 'tool_call') continue;
            parameters[key] = section.valueCoercion === 'string' ? pair[2].trim() : parseArgKeyValue(pair[2]);
          }
          // Variant: a single <parameters>{json}</parameters> body
          // carries the whole argument object.
          const parametersBody = parameters.parameters;
          if (typeof parametersBody === 'string') {
            const parsedBody = jsonRepair.parseSafe<Record<string, unknown>>(parametersBody, {});
            if (parsedBody.success && parsedBody.data && typeof parsedBody.data === 'object') {
              for (const [key, value] of Object.entries(parsedBody.data)) {
                parameters[key] = value;
              }
              delete parameters.parameters;
            }
          }

          const resolvedName = resolveAcceptedName(rawName, manifest.trusted, snippet);
          if (resolvedName) {
            pushCall(resolvedName, parameters, snippet, manifest.id, {
              jsonRepaired: false,
              nameRepaired: resolvedName !== rawName,
              argumentsUnparsed: false,
            });
          }
        }
        return;
      }

      if (section.mode === 'function-json-body') {
        let functionSearch = 0;
        while (functionSearch < text.length) {
          const openIdx = text.indexOf(section.open, functionSearch);
          if (openIdx < 0) break;
          const nameStart = openIdx + section.open.length;
          const nameEnd = text.indexOf(section.close, nameStart);
          if (nameEnd < 0) break;
          const toolName = text.substring(nameStart, nameEnd).trim();
          const jsonStart = text.indexOf('{', nameEnd);
          if (jsonStart < 0) break;
          const balanced = extractBalancedJson(text, jsonStart);
          if (!balanced) break;
          const snippet = text.substring(openIdx, balanced.endIndex);
          const resolvedName = toolName ? resolveAcceptedName(toolName, manifest.trusted, snippet) : null;
          if (resolvedName) {
            const repairRes = jsonRepair.parseSafe<Record<string, unknown>>(balanced.json, {});
            pushCall(resolvedName, repairRes.data || {}, snippet, manifest.id, {
              jsonRepaired: repairRes.repaired,
              nameRepaired: resolvedName !== toolName,
              argumentsUnparsed: repairRes.success === false,
            });
          }
          functionSearch = balanced.endIndex;
        }
        return;
      }

      // section.mode === 'json-scan'
      if (section.open.length > 0) {
        let codeSearch = 0;
        while (codeSearch < text.length) {
          const fenceStart = text.indexOf(section.open, codeSearch);
          if (fenceStart < 0) break;

          const fenceEnd = text.indexOf(section.close, fenceStart + section.open.length);
          if (fenceEnd < 0) break;

          const snippet = text.substring(fenceStart, fenceEnd + section.close.length);
          const jsonContent = text.substring(fenceStart + section.open.length, fenceEnd).trim();
          const parsed = jsonRepair.parseSafe<Record<string, unknown>>(jsonContent);
          const data = parsed.success ? parsed.data : null;
          const name = data ? resolveField(data, manifest.nameKeys) : null;

          const resolvedName = name ? resolveAcceptedName(name, manifest.trusted, snippet) : null;
          if (resolvedName) {
            pushCall(resolvedName, resolveArgsValue(data as Record<string, unknown>, manifest.argsKeys), snippet, manifest.id, {
              jsonRepaired: parsed.repaired,
              nameRepaired: resolvedName !== name,
              argumentsUnparsed: false,
            });
          }

          codeSearch = fenceEnd + section.close.length;
        }
        return;
      }

      runInlineJsonScan(manifest, manifest.id);
    };

    // 2. Non-gated structural manifests in priority order (xml, xml-arg-key,
    //    function-block for the built-ins): always run.
    for (const manifest of nonGated) {
      for (const section of manifest.sections) {
        runSection(manifest, section);
      }
    }

    // 3. Gated structural manifests in priority order (fenced-json, inline-json
    //    for the built-ins): fallback tier, each gated on nothing extracted so far.
    for (const manifest of gated) {
      if (toolCalls.length === 0) {
        for (const section of manifest.sections) {
          runSection(manifest, section);
        }
      }
    }

    // 4. Key-based sugar packs: last tier, gated once; every pack scans the
    //    whole text regardless of what earlier packs in this tier extracted.
    if (toolCalls.length === 0) {
      for (const manifest of keyBased) {
        if (manifest.markers.length > 0 && !manifest.markers.some((marker) => text.includes(marker))) {
          continue;
        }
        runInlineJsonScan(manifest, `pack:${manifest.id}`);
      }
    }

    // 5. Typed forgiveness: coerce extracted arguments to the declared tool
    //    schemas and build per-call provenance receipts.
    const receipts: ToolCallReceipt[] = [];
    for (let i = 0; i < toolCalls.length; i += 1) {
      const call = toolCalls[i];
      if (!call) {
        continue;
      }
      const meta = callMeta[i] ?? {
        dialect: 'unknown',
        jsonRepaired: false,
        nameRepaired: false,
        argumentsUnparsed: false,
      };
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
        nameRepaired: meta.nameRepaired,
        argumentsUnparsed: meta.argumentsUnparsed,
      });
    }

    // Remove raw tool call snippets to produce clean conversational text.
    // Base is the marker-cleaned text snippets were matched against.
    let cleanText = text;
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
      droppedCandidates,
    };
  }
}
