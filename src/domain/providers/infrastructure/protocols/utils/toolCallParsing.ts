import type { ToolCall } from '../../../domain/ports/ILanguageModelProvider.js';

/**
 * Shared native tool-call parsing for protocol adapters (F10).
 *
 * The protocol adapters speak raw wire formats; providers expose tool calls in
 * a small number of shapes. These helpers are the single place where wire
 * payloads become canonical ToolCall values, so native parsing can never
 * diverge between adapters.
 */

/** Narrows an unknown value to a plain JSON object, excluding arrays and null. */
export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Normalizes a wire arguments value into canonical arguments.
 *
 * Accepts JSON strings (OpenAI style) and already-decoded objects (Ollama,
 * Gemini). Semantics mirror the legacy openaiToolCalls helper: non-object
 * JSON becomes { value }, unparseable text becomes { raw }, empty becomes {}.
 */
export function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw === undefined || raw === null) {
    return {};
  }
  const record = asRecord(raw);
  if (record) {
    return record;
  }
  const normalized = String(raw).trim();
  if (!normalized) {
    return {};
  }
  try {
    const parsed = JSON.parse(normalized) as unknown;
    const parsedRecord = asRecord(parsed);
    return parsedRecord ?? { value: parsed };
  } catch {
    return { raw: normalized };
  }
}

/**
 * Extracts canonical tool calls from OpenAI-style wire entries
 * (`{ id?, function: { name, arguments } }`), which Ollama and stdio
 * bridges also emit. Missing ids fall back to a stable `call_{position}`.
 */
export function extractNativeToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const calls: ToolCall[] = [];
  for (const entry of raw) {
    const record = asRecord(entry);
    const fn = record ? asRecord(record['function']) : null;
    const name = typeof fn?.['name'] === 'string' ? fn['name'].trim() : '';
    if (!record || !name) {
      continue;
    }
    const rawId = typeof record['id'] === 'string' ? record['id'].trim() : '';
    calls.push({
      id: rawId || `call_${calls.length}`,
      name,
      arguments: parseToolArguments(fn?.['arguments']),
    });
  }
  return calls;
}
