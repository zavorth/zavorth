/**
 * RuntimeAutoHealService — orchestrates self-repair of a canvas document
 * after a preview runtime failure. Packages the structured runtime error,
 * the recent console tail and the current document into a
 * provider-agnostic heal prompt, delegates regeneration to the
 * ICanvasGenerationProviderPort and defensively validates the returned
 * payload against the canonical canvas document schema (no schema is
 * duplicated here — the single validation truth stays CanvasNodeSchemas).
 *
 * The heal prompt is deliberately technology-agnostic: it describes the
 * failure structurally (kind, message, sanitized stack, egress target)
 * without embedding language-specific keywords or pattern heuristics, so
 * any provider plugged behind the port can act on it.
 */

import { canvasDocumentSchema, type CanvasDocument } from '../../domain/CanvasNodeSchemas.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../domain/ICanvasGenerationProviderPort.js';
import {
  CanvasConsoleEntrySchema,
  CanvasRuntimeErrorSchema,
  type CanvasConsoleEntry,
  type CanvasRuntimeError,
} from '../../infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { logger } from '../../../../../logger.js';

/** Number of recent console entries included in the heal prompt (most recent last). */
const CONSOLE_TAIL_SIZE = 20;
/** Prompt sanitization caps keep the heal request bounded. */
const MAX_STACK_LENGTH = 2000;
const MAX_SOURCE_LENGTH = 8000;
const MAX_DOCUMENT_JSON_LENGTH = 12000;
const MAX_CONSOLE_MESSAGE_LENGTH = 500;
const MAX_ISSUES_REPORTED = 8;

export interface RuntimeAutoHealInput {
  /** Structured runtime failure captured by the telemetry bridge. */
  error: CanvasRuntimeError;
  /** Recent console activity (oldest first); only the last entries are used. */
  consoleEntries: readonly CanvasConsoleEntry[];
  /** Optional source code of the failing artifact when no document exists. */
  sourceCode?: string;
  /** Current canvas document to repair. */
  document?: CanvasDocument;
  /** BCP-47 tag of the session language the healed document must use. */
  outputLanguage: string;
  /** Optional canvas node id the failure is attributed to. */
  nodeId?: string;
}

export interface AutoHealResult {
  status: 'healed' | 'failed';
  document?: CanvasDocument;
  message?: string;
}

/**
 * Requests an auto-healed replacement document for a failed canvas. Never
 * throws: every failure path (invalid input, provider exception, payload
 * failing canonical validation) resolves with status 'failed' and a
 * diagnostic message.
 */
export async function requestRuntimeAutoHeal(
  provider: ICanvasGenerationProviderPort,
  input: RuntimeAutoHealInput,
): Promise<AutoHealResult> {
  if (!provider || typeof provider.generateCanvasPayload !== 'function') {
    return { status: 'failed', message: 'auto-heal requires a canvas generation provider' };
  }
  const outputLanguage = typeof input.outputLanguage === 'string' ? input.outputLanguage.trim() : '';
  if (outputLanguage.length === 0) {
    return { status: 'failed', message: 'auto-heal requires a non-empty outputLanguage (BCP-47 tag)' };
  }
  const errorParsed = CanvasRuntimeErrorSchema.safeParse(input.error);
  if (!errorParsed.success) {
    return { status: 'failed', message: 'auto-heal input error is not a valid canvas runtime error' };
  }
  const error = errorParsed.data;
  const consoleTail = collectConsoleTail(input.consoleEntries);

  const request: CanvasGenerationRequest = {
    prompt: buildAutoHealPrompt(input, error, consoleTail, outputLanguage),
    context: buildAutoHealContext(input, error, consoleTail, outputLanguage),
  };

  let payload: unknown;
  try {
    payload = await provider.generateCanvasPayload(request);
  } catch (providerError: unknown) {
    const reason = providerError instanceof Error ? providerError.message : String(providerError);
    return { status: 'failed', message: `auto-heal provider failed: ${reason}` };
  }

  const parsedDocument = canvasDocumentSchema.safeParse(payload);
  if (!parsedDocument.success) {
    const issues = parsedDocument.error.issues
      .slice(0, MAX_ISSUES_REPORTED)
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`);
    return {
      status: 'failed',
      message: `auto-heal payload failed canvas document validation: ${issues.join('; ')}`,
    };
  }

  return { status: 'healed', document: parsedDocument.data };
}

/** Keeps the last CONSOLE_TAIL_SIZE schema-valid console entries (most recent last). */
function collectConsoleTail(entries: readonly CanvasConsoleEntry[]): readonly CanvasConsoleEntry[] {
  const valid: CanvasConsoleEntry[] = [];
  try {
    for (const candidate of entries) {
      const parsed = CanvasConsoleEntrySchema.safeParse(candidate);
      if (parsed.success) {
        valid.push(parsed.data);
      }
    }
  } catch {
    // A non-iterable consoleEntries value degrades to an empty tail.
    return [];
  }
  return valid.slice(-CONSOLE_TAIL_SIZE);
}

/**
 * Builds the provider-agnostic heal prompt: structured failure facts,
 * recent console activity, current source/document and the mandatory
 * output language. No language-specific keywords, no pattern heuristics.
 */
function buildAutoHealPrompt(
  input: RuntimeAutoHealInput,
  error: CanvasRuntimeError,
  consoleTail: readonly CanvasConsoleEntry[],
  outputLanguage: string,
): string {
  const lines: string[] = [
    'A Z-Canvas document failed inside its preview runtime and must be repaired.',
    'Return a complete replacement Z-Canvas document as JSON with the shape:',
    '{ "schemaVersion": "1.0.0", "canvasId": string, "title": string, "nodes": CanvasNode[] }.',
    'Supported node families (discriminated by "type"): container, card, metric, flow, ticker.',
    'Rules: every node id unique inside the document; containers may nest; no other node types.',
    '',
    'Runtime failure report (structured):',
    `- kind: ${error.kind}`,
    `- message: ${error.message}`,
  ];
  const stack = sanitizeStack(error.stack);
  if (stack.length > 0) {
    lines.push(`- stack (sanitized): ${stack}`);
  }
  if (error.source) {
    lines.push(`- origin source: ${error.source}`);
  }
  if (typeof error.line === 'number') {
    lines.push(`- origin line: ${error.line}`);
  }
  if (typeof error.column === 'number') {
    lines.push(`- origin column: ${error.column}`);
  }
  if (error.targetUrl) {
    lines.push(`- egress target: ${error.targetUrl}`);
  }
  if (typeof input.nodeId === 'string' && input.nodeId.length > 0) {
    lines.push(`- attributed canvas node: ${input.nodeId}`);
  }
  if (consoleTail.length > 0) {
    lines.push('', 'Recent console activity (most recent last):');
    for (const entry of consoleTail) {
      lines.push(`- [${entry.level}] ${truncateForPrompt(entry.message, MAX_CONSOLE_MESSAGE_LENGTH)}`);
    }
  }
  if (typeof input.sourceCode === 'string' && input.sourceCode.trim().length > 0) {
    lines.push('', 'Current artifact source code:', truncateForPrompt(input.sourceCode, MAX_SOURCE_LENGTH));
  }
  if (input.document) {
    lines.push(
      '',
      'Current canvas document (JSON):',
      serializeCurrentDocument(input.document),
      `Keep the canvasId unchanged: ${input.document.canvasId}`,
    );
  }
  lines.push(
    '',
    'Repair the document so the reported runtime failure cannot recur, preserving its intent and structure.',
    `All human-readable text in the repaired document (titles, bodies, labels, step and item text) MUST be written in this language: ${outputLanguage} (BCP-47 tag).`,
  );
  return lines.join('\n');
}

/** Structured mirror of the heal request for providers that prefer machine-readable context. */
function buildAutoHealContext(
  input: RuntimeAutoHealInput,
  error: CanvasRuntimeError,
  consoleTail: readonly CanvasConsoleEntry[],
  outputLanguage: string,
): Record<string, unknown> {
  const context: Record<string, unknown> = {
    purpose: 'canvas-runtime-auto-heal',
    runtimeError: error,
    consoleEntries: consoleTail,
    outputLanguage,
  };
  if (typeof input.nodeId === 'string' && input.nodeId.length > 0) {
    context.nodeId = input.nodeId;
  }
  if (typeof input.sourceCode === 'string') {
    context.sourceCode = input.sourceCode;
  }
  if (input.document) {
    context.document = input.document;
  }
  return context;
}

/** Drops blank frames and caps the length — no pattern-based filtering by design. */
function sanitizeStack(stack: string | undefined): string {
  if (typeof stack !== 'string') {
    return '';
  }
  const meaningful = stack
    .split('\n')
    .filter((frame) => frame.trim().length > 0)
    .join('\n')
    .trim();
  return truncateForPrompt(meaningful, MAX_STACK_LENGTH);
}

function serializeCurrentDocument(document: CanvasDocument): string {
  try {
    return truncateForPrompt(JSON.stringify(document, null, 2), MAX_DOCUMENT_JSON_LENGTH);
  } catch {
    return '[current document could not be serialized]';
  }
}

function truncateForPrompt(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxLength)}\n...[truncated ${trimmed.length - maxLength} characters]`;
}
