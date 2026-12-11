/**
 * LlmCanvasCodeRepairAdapter — concrete adapter implementing
 * ICanvasCodeRepairPort on top of the monorepo's canonical model execution
 * client. Reuses the structural LlmChatClient port introduced by
 * LlmCanvasGenerationAdapter — every ILlmProvider-shaped client with
 * chat(messages) -> { content } satisfies it — no SDK imports, no
 * duplicated client types.
 *
 * Wire contract:
 * - SYSTEM message: strict code-repair instructions demanding the repaired
 *   source code ONLY (no prose); a single fenced code block is tolerated.
 * - USER message: the technology-AGNOSTIC repair payload rendered from the
 *   structured request — structured failure facts, sanitized stack,
 *   egress target, recent console tail, artifact language token, current
 *   source and the mandatory output language. No language-specific
 *   keywords or pattern heuristics.
 * - Response handling: prefers the first fenced code block when present,
 *   else the raw completion text; empty results resolve as
 *   { status: 'error', message } — the adapter NEVER throws (the heal
 *   service owns the never-throws fallback).
 */

import type {
  CanvasCodeRepairOutcome,
  CanvasCodeRepairRequest,
  ICanvasCodeRepairPort,
} from '../../application/services/CanvasEditorCodeHealService.js';
import type {
  LlmChatClient,
  LlmChatCompletion,
  LlmChatMessage,
} from './LlmCanvasGenerationAdapter.js';

/** Prompt sanitization caps keep the repair request bounded. */
const MAX_STACK_LENGTH = 2000;
const MAX_SOURCE_LENGTH = 8000;
const MAX_CONSOLE_MESSAGE_LENGTH = 500;

const SYSTEM_INSTRUCTION = [
  'You are a source-code repair engine for a sandboxed canvas preview.',
  'Return the COMPLETE repaired source code and NOTHING else:',
  'no explanations, no commentary, no surrounding prose — the code only.',
  'A single fenced code block is tolerated; its content must be the full repaired source.',
  'Preserve the artifact intent, structure and naming; change only what is necessary',
  'so the reported failure cannot recur.',
].join('\n');

export interface LlmCanvasCodeRepairAdapterOptions {
  client: LlmChatClient;
  /** Optional provider hint surfaced inside the system message. */
  modelHint?: string;
}

export class LlmCanvasCodeRepairAdapter implements ICanvasCodeRepairPort {
  private readonly client: LlmChatClient;
  private readonly modelHint: string | undefined;

  constructor(options: LlmCanvasCodeRepairAdapterOptions) {
    this.client = options.client;
    this.modelHint = options.modelHint;
  }

  public async repairCode(request: CanvasCodeRepairRequest): Promise<CanvasCodeRepairOutcome> {
    let completion: LlmChatCompletion;
    try {
      completion = await this.client.chat(this.buildMessages(request));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { status: 'error', message: `canvas code repair transport failed: ${reason}` };
    }
    const content = completion?.content ?? null;
    if (content === null || content.trim().length === 0) {
      return { status: 'error', message: 'canvas code repair returned an empty completion' };
    }
    const code = extractRepairedCode(content);
    if (code.length === 0) {
      return { status: 'error', message: 'canvas code repair returned no usable code' };
    }
    return { status: 'ready', code };
  }

  /** System: strict code-only contract. User: the agnostic repair payload. */
  private buildMessages(request: CanvasCodeRepairRequest): LlmChatMessage[] {
    const systemLines = [SYSTEM_INSTRUCTION];
    if (this.modelHint) {
      systemLines.push(`Target model hint: ${this.modelHint}.`);
    }
    return [
      { role: 'system', content: systemLines.join('\n') },
      { role: 'user', content: buildRepairPayload(request) },
    ];
  }
}

/**
 * Renders the technology-agnostic repair payload: structured failure
 * facts, sanitized stack, egress target, recent console activity, the
 * artifact language token, the current source and the mandatory output
 * language. No language-specific keywords, no pattern heuristics.
 */
function buildRepairPayload(request: CanvasCodeRepairRequest): string {
  const lines: string[] = [
    'A source artifact failed inside its sandboxed canvas preview and must be repaired.',
    'Return the complete repaired source code only.',
    '',
    'Runtime failure report (structured):',
    `- kind: ${request.error.kind}`,
    `- message: ${request.error.message}`,
  ];
  const stack = sanitizeStack(request.error.stack);
  if (stack.length > 0) {
    lines.push(`- stack (sanitized): ${stack}`);
  }
  if (request.error.source) {
    lines.push(`- origin source: ${request.error.source}`);
  }
  if (typeof request.error.line === 'number') {
    lines.push(`- origin line: ${request.error.line}`);
  }
  if (typeof request.error.column === 'number') {
    lines.push(`- origin column: ${request.error.column}`);
  }
  if (request.error.targetUrl) {
    lines.push(`- egress target: ${request.error.targetUrl}`);
  }
  if (request.consoleTail.length > 0) {
    lines.push('', 'Recent console activity (most recent last):');
    for (const entry of request.consoleTail) {
      lines.push(`- [${entry.level}] ${truncateForPrompt(entry.message, MAX_CONSOLE_MESSAGE_LENGTH)}`);
    }
  }
  lines.push(
    '',
    `Artifact language token: ${request.languageToken}`,
    '',
    'Current artifact source code:',
    truncateForPrompt(request.sourceCode, MAX_SOURCE_LENGTH),
    '',
    'Repair the source so the reported runtime failure cannot recur, preserving its intent and structure.',
    `Any human-readable text you emit (comments and string values) MUST be written in this language: ${request.outputLanguage} (BCP-47 tag).`,
  );
  return lines.join('\n');
}

/**
 * Prefers the content of the first fenced code block when the completion
 * contains one; otherwise returns the trimmed raw text. Fences are a
 * markdown convention — language-agnostic by construction.
 */
function extractRepairedCode(content: string): string {
  const fenceMatch = /```[^\n]*\n([\s\S]*?)(?:```|$)/.exec(content);
  const fenced = fenceMatch !== null ? fenceMatch[1].trim() : '';
  if (fenced.length > 0) {
    return fenced;
  }
  return content.trim();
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

function truncateForPrompt(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxLength)}\n...[truncated ${trimmed.length - maxLength} characters]`;
}
