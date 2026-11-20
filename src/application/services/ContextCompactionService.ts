import {
  ZAVORTH_MNEMOS_IDLE_MICROCOMPACT_MS,
  ZAVORTH_MNEMOS_RECENT_VERBATIM_TURNS,
  ZAVORTH_MNEMOS_RESERVED_TOKEN_BUFFER,
  type ZavorthMnemosCompactionMode,
} from '../../contracts/memory/ZavorthMnemosMemoryOsContract.js';
import { countTokens, countMessagesTokens } from '../../utils/tokenCounter.js';
import { redactSecrets as sanitizeSecretText } from '../../domain/security/domain/services/SecretSanitizer.js';
import { collapseWhitespace } from '../../i18n/caseInsensitiveReplace.js';

import type {
  DeterministicPruneConfig,
  DeterministicPruneResult,
  ILlmProvider,
  PrunedToolArtifact,
} from '../../domain/shared/ports/executionPorts.js';

export const DEFAULT_PRUNE_CACHE_TTL_MS = 300_000;
export const DEFAULT_SOFT_TRIM_THRESHOLD_CHARS = 4096;
export const DEFAULT_SOFT_TRIM_KEEP_HEAD_CHARS = 1536;
export const DEFAULT_SOFT_TRIM_KEEP_TAIL_CHARS = 1536;
export const DEFAULT_PRUNE_PROTECTED_TOOLS: readonly string[] = ['skill'];
export type ContextCompactionMessageRole = 'system' | 'user' | 'assistant' | 'tool';

export type ContextCompactionToolCall = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
};

export type ContextCompactionMessage = {
  id?: string;
  role: ContextCompactionMessageRole;
  content: string;
  createdAt?: string | Date | null;
  toolName?: string | null;
  status?: 'ok' | 'error' | 'blocked' | 'pending' | null;
  metadata?: Record<string, unknown>;
  toolCalls?: ContextCompactionToolCall[] | null;
  toolCallId?: string | null;
};

export type ContextCompactionInput = {
  messages: ContextCompactionMessage[];
  now?: Date;
  lastActivityAt?: string | Date | null;
  usableContextTokens?: number;
  reservedTokenBuffer?: number;
  recentVerbatimTurns?: number;
  preserveHeadTurns?: number;
  idleMicrocompactMs?: number;
  cacheTtlMs?: number;
  pruneConfig?: Partial<DeterministicPruneConfig>;
  existingAnchorSummary?: string | null;
};

export type ContextCompactionAnchorSummary = {
  primaryIntent: string;
  discardedPaths: string[];
  stateMap: string[];
  pendingChecklist: string[];
  modifiedPaths: string[];
  toolFailureLog: string[];
  securityApprovals: string[];
  verbatimUserDirectives: string[];
  nextPrescribedAction: string;
};

export type ContextCompactionDecision = {
  mode: ZavorthMnemosCompactionMode;
  triggered: boolean;
  reason: string;
  estimatedBeforeTokens: number;
  estimatedAfterTokens: number;
  reductionTokens: number;
  preservedRecentTurns: number;
  preservedHeadTurns?: number;
  clearedToolOutputs: number;
  compactedOlderMessages: number;
  anchorSummary: ContextCompactionAnchorSummary | null;
  compactedMessages: ContextCompactionMessage[];
  receipt: {
    id: string;
    generatedAt: string;
    durableMutation: false;
    providerCall: false;
    secretsRedacted: true;
    gatesToolAuthority: false;
  };
};

function normalizeDate(value: string | Date | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function compactWhitespace(value: string): string {
  return collapseWhitespace(String(value || '')).trim();
}

function redactSecrets(value: string): string {
  return sanitizeSecretText(value);
}

function truncate(value: string, limit: number): string {
  const text = compactWhitespace(redactSecrets(value));
  if (text.length <= limit) {
    return text;
  }
  return `${text.slice(0, Math.max(0, limit - 3)).trim()}...`;
}

function stableId(input: string): string {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = ((hash << 5) - hash + input.charCodeAt(index)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function extractPathMentions(text: string): string[] {
  const matches = text.match(/(?:[A-Za-z]:\\[^\s"'`]+|(?:src|tests|scripts|docs|data|skill-library|\.zavorth)\/[^\s"'`]+)/g) || [];
  return Array.from(new Set(matches.map((entry) => entry.replace(/[),.;]+$/g, '')))).slice(0, 12);
}

function hasApprovalSignal(value: string): boolean {
  const normalized = String(value || '').toLowerCase();
  const tokens = new Set(normalized.split(/[^a-z0-9]+/u).filter(Boolean));
  if (tokens.has('approval') || tokens.has('approve') || tokens.has('approved') || tokens.has('permit')) return true;
  return normalized.split('break glass').length > 1 || normalized.split('persistent permission').length > 1;
}

function hasUnresolvedToolCalls(
  message: ContextCompactionMessage,
  respondedToolCallIds: ReadonlySet<string>,
): boolean {
  if (message.role !== 'assistant' || !Array.isArray(message.toolCalls) || message.toolCalls.length === 0) {
    return false;
  }
  return message.toolCalls.some((tc) => Boolean(tc.id) && !respondedToolCallIds.has(tc.id));
}

function classifyPendingMessage(
  message: ContextCompactionMessage,
  respondedToolCallIds: ReadonlySet<string>,
): boolean {
  if (message.status === 'pending' || message.status === 'blocked') {
    return true;
  }
  if (message.metadata?.pending === true || message.metadata?.resolved === false) {
    return true;
  }
  if (hasUnresolvedToolCalls(message, respondedToolCallIds)) {
    return true;
  }
  const text = String(message.content || '');
  if (/(?:^|\n)\s*(?:[-*+]|\d+\.)\s+\[\s\]\s+\S/u.test(text)) {
    return true;
  }
  return /\bstatus\s*[:=]\s*pending\b/iu.test(text);
}

function classifyDiscardedMessage(message: ContextCompactionMessage): boolean {
  if (message.status === 'error' || message.status === 'blocked') {
    return true;
  }
  if (
    message.metadata?.discarded === true ||
    message.metadata?.superseded === true ||
    message.metadata?.abandoned === true
  ) {
    return true;
  }
  const text = String(message.content || '');
  if (/~~[^~\n]+~~/u.test(text)) {
    return true;
  }
  return /\b(?:status\s*[:=]\s*(?:error|failed|discarded|aborted)|exit_?code\s*[:=]\s*[1-9]\d*)\b/iu.test(
    text,
  );
}

export type DeterministicPruneCachePolicy = 'ttl-aware' | 'force-cold' | 'pre-summarize';

export interface DeterministicCompactionPruneInput {
  messages: ContextCompactionMessage[];
  now?: Date;
  lastActivityAt?: string | Date | null;
  cachePolicy?: DeterministicPruneCachePolicy;
  config?: Partial<DeterministicPruneConfig>;
}

export interface DeterministicCompactionPruneOutput {
  messages: ContextCompactionMessage[];
  cacheCold: boolean;
  estimatedTokensBefore: number;
  estimatedTokensAfter: number;
  trimmedArtifacts: readonly PrunedToolArtifact[];
}

export interface SemanticCompactionOptions {
  targetTokenBudget?: number;
  lastActivityAt?: string | Date | null;
  now?: Date;
  pruneConfig?: Partial<DeterministicPruneConfig>;
}

/**
 * Applies deterministic, TTL-aware head/tail pruning to bulky tool outputs
 * outside protected head/recent windows while preserving protected tools (e.g. skill).
 */
export function pruneCompactionMessages(
  input: DeterministicCompactionPruneInput,
): DeterministicCompactionPruneOutput {
  const now = input.now ?? new Date();
  const lastActivity = normalizeDate(input.lastActivityAt);
  const cacheTtlMs = Math.max(0, input.config?.cacheTtlMs ?? DEFAULT_PRUNE_CACHE_TTL_MS);
  const idleMs = lastActivity ? Math.max(0, now.getTime() - lastActivity.getTime()) : 0;
  const cacheCold = lastActivity !== null && idleMs >= cacheTtlMs;
  const cachePolicy = input.cachePolicy ?? 'ttl-aware';

  const softTrimThresholdChars = Math.max(
    64,
    input.config?.softTrimThresholdChars ?? DEFAULT_SOFT_TRIM_THRESHOLD_CHARS,
  );
  const keepHeadChars = Math.max(16, input.config?.keepHeadChars ?? DEFAULT_SOFT_TRIM_KEEP_HEAD_CHARS);
  const keepTailChars = Math.max(16, input.config?.keepTailChars ?? DEFAULT_SOFT_TRIM_KEEP_TAIL_CHARS);
  const recentVerbatimTurns = Math.max(
    1,
    input.config?.recentVerbatimTurns ?? ZAVORTH_MNEMOS_RECENT_VERBATIM_TURNS,
  );
  const preserveHeadTurns = Math.max(0, input.config?.preserveHeadTurns ?? 0);
  const protectedTools = new Set(
    (input.config?.protectedTools ?? DEFAULT_PRUNE_PROTECTED_TOOLS).map((tool) =>
      tool.trim().toLowerCase(),
    ),
  );

  const normalizedMessages = input.messages.map((msg) => ({ ...msg }));
  const estimatedTokensBefore = countMessagesTokens(normalizedMessages);

  if (cachePolicy === 'ttl-aware' && !cacheCold) {
    return {
      messages: normalizedMessages,
      cacheCold: false,
      estimatedTokensBefore,
      estimatedTokensAfter: estimatedTokensBefore,
      trimmedArtifacts: [],
    };
  }

  const protectedTailStart = Math.max(preserveHeadTurns, normalizedMessages.length - recentVerbatimTurns);
  const trimmedArtifacts: PrunedToolArtifact[] = [];

  const prunedMessages = normalizedMessages.map((message, index) => {
    const inProtectedWindow = index < preserveHeadTurns || index >= protectedTailStart;
    if (inProtectedWindow || message.role !== 'tool') {
      return message;
    }

    const toolName = String(message.toolName || 'tool');
    if (protectedTools.has(toolName.trim().toLowerCase())) {
      if (message.content.length > softTrimThresholdChars) {
        trimmedArtifacts.push({
          messageIndex: index,
          toolName,
          originalChars: message.content.length,
          trimmedChars: 0,
          reason: 'protected-kept',
        });
      }
      return message;
    }

    if (message.content.length <= softTrimThresholdChars || message.content.length <= keepHeadChars + keepTailChars + 64) {
      return message;
    }

    const head = message.content.slice(0, keepHeadChars).trimEnd();
    const tail = message.content.slice(-keepTailChars).trimStart();
    const removedChars = Math.max(0, message.content.length - head.length - tail.length);
    const trimmedContent = `${head}\n\n... [deterministically trimmed ${removedChars} chars to preserve head/tail; original=${message.content.length} chars] ...\n\n${tail}`;

    trimmedArtifacts.push({
      messageIndex: index,
      toolName,
      originalChars: message.content.length,
      trimmedChars: removedChars,
      reason: cacheCold ? 'cold-cache-prune' : 'soft-trim',
    });

    return {
      ...message,
      content: trimmedContent,
    };
  });

  const estimatedTokensAfter = countMessagesTokens(prunedMessages);
  return {
    messages: prunedMessages,
    cacheCold,
    estimatedTokensBefore,
    estimatedTokensAfter,
    trimmedArtifacts,
  };
}

export class ContextCompactionService {
  public compact(input: ContextCompactionInput): ContextCompactionDecision {
    const now = input.now || new Date();
    const messages = input.messages.map((message, index) => this.normalizeMessage(message, index));
    const estimatedBeforeTokens = this.estimateTokensForMessages(messages);
    const usableContextTokens = Math.max(1, Number(input.usableContextTokens || 128000));
    const reservedTokenBuffer = Math.max(0, Number(input.reservedTokenBuffer ?? ZAVORTH_MNEMOS_RESERVED_TOKEN_BUFFER));
    const preserveHeadTurns = Math.max(0, Number(input.preserveHeadTurns || 0));
    const recentVerbatimTurns = Math.max(1, Math.min(Number(input.recentVerbatimTurns || ZAVORTH_MNEMOS_RECENT_VERBATIM_TURNS), 12));
    const idleThreshold = Math.max(1, Number(input.idleMicrocompactMs || ZAVORTH_MNEMOS_IDLE_MICROCOMPACT_MS));
    const cacheTtlMs = Math.max(1, Number(input.cacheTtlMs || DEFAULT_PRUNE_CACHE_TTL_MS));
    const lastActivity = normalizeDate(input.lastActivityAt);
    const idleMs = lastActivity ? Math.max(0, now.getTime() - lastActivity.getTime()) : 0;
    const shouldMicrocompact = idleMs >= idleThreshold;
    const isCacheCold = lastActivity !== null && idleMs >= cacheTtlMs;
    const shouldAnchor = estimatedBeforeTokens > Math.max(1, usableContextTokens - reservedTokenBuffer);

    let compactedMessages = messages;
    let mode: ZavorthMnemosCompactionMode = 'none';
    let reason = 'Context is inside budget and not idle enough for compaction.';
    let clearedToolOutputs = 0;
    let compactedOlderMessages = 0;
    let anchorSummary: ContextCompactionAnchorSummary | null = null;

    if (shouldMicrocompact) {
      mode = 'time-based-microcompact';
      reason = `Idle threshold reached (${Math.round(idleMs / 60000)}m). Old bulky tool output was replaced with semantic labels.`;
      const micro = this.microcompact(messages, recentVerbatimTurns);
      compactedMessages = micro.messages;
      clearedToolOutputs = micro.clearedToolOutputs;
    } else if (isCacheCold || shouldAnchor) {
      const pruned = this.pruneDeterministic({
        messages: compactedMessages,
        now,
        lastActivityAt: lastActivity,
        cachePolicy: shouldAnchor ? 'pre-summarize' : 'ttl-aware',
        config: {
          ...input.pruneConfig,
          cacheTtlMs,
          recentVerbatimTurns,
          preserveHeadTurns,
        },
      });
      const trimmedCount = pruned.trimmedArtifacts.filter(
        (artifact) => artifact.reason !== 'protected-kept',
      ).length;
      if (trimmedCount > 0) {
        compactedMessages = pruned.messages;
        clearedToolOutputs += trimmedCount;
        mode = 'time-based-microcompact';
        reason = `Cold cache TTL reached (${Math.round(idleMs / 1000)}s). Deterministic head/tail pruning trimmed bulky older tool outputs.`;
      }
    }

    const postPruneTokens = this.estimateTokensForMessages(compactedMessages);
    if (postPruneTokens > Math.max(1, usableContextTokens - reservedTokenBuffer)) {
      mode = 'incremental-anchored-compaction';
      reason = `Estimated context exceeds usable budget (${postPruneTokens} > ${usableContextTokens - reservedTokenBuffer}). Older turns were anchored.`;
      const anchor = this.anchorCompact(compactedMessages, recentVerbatimTurns, input.existingAnchorSummary || null, preserveHeadTurns);
      compactedMessages = anchor.messages;
      compactedOlderMessages = anchor.compactedOlderMessages;
      anchorSummary = anchor.anchorSummary;
    }

    compactedMessages = this.enforceToolCoherence(compactedMessages);

    const estimatedAfterTokens = this.estimateTokensForMessages(compactedMessages);
    const triggered = mode !== 'none';
    const generatedAt = now.toISOString();

    return {
      mode,
      triggered,
      reason,
      estimatedBeforeTokens,
      estimatedAfterTokens,
      reductionTokens: Math.max(0, estimatedBeforeTokens - estimatedAfterTokens),
      preservedRecentTurns: Math.min(recentVerbatimTurns, messages.length),
      preservedHeadTurns: preserveHeadTurns > 0 ? Math.min(preserveHeadTurns, messages.length) : 0,
      clearedToolOutputs,
      compactedOlderMessages,
      anchorSummary,
      compactedMessages,
      receipt: {
        id: `ctx-compact-${stableId(`${generatedAt}:${mode}:${estimatedBeforeTokens}:${estimatedAfterTokens}`)}`,
        generatedAt,
        durableMutation: false,
        providerCall: false,
        secretsRedacted: true,
        gatesToolAuthority: false,
      },
    };
  }

  public estimateTokensForMessages(messages: ContextCompactionMessage[]): number {
    return countMessagesTokens(messages);
  }

  public estimateTokens(text: string): number {
    return countTokens(text);
  }

  public pruneDeterministic(
    input: DeterministicCompactionPruneInput,
  ): DeterministicCompactionPruneOutput {
    return pruneCompactionMessages(input);
  }

  private normalizeMessage(message: ContextCompactionMessage, index: number): ContextCompactionMessage {
    return {
      ...message,
      id: message.id || `msg-${index + 1}`,
      content: redactSecrets(String(message.content || '')),
      toolName: message.toolName || null,
      status: message.status || null,
      toolCalls: message.toolCalls || null,
      toolCallId: message.toolCallId || null,
    };
  }

  private microcompact(messages: ContextCompactionMessage[], recentVerbatimTurns: number): {
    messages: ContextCompactionMessage[];
    clearedToolOutputs: number;
  } {
    const protectedStart = Math.max(0, messages.length - recentVerbatimTurns);
    let clearedToolOutputs = 0;
    const compacted = messages.map((message, index) => {
      const isOldTool = index < protectedStart && message.role === 'tool';
      const isBulky = this.estimateTokens(message.content) > 80;
      if (!isOldTool || !isBulky) {
        return message;
      }
      clearedToolOutputs += 1;
      const tool = message.toolName || 'tool';
      const status = message.status || 'ok';
      return {
        ...message,
        content: `[Old tool result cleared (${tool}) - status=${status}; context preserved by receipt.]`,
      };
    });

    return { messages: compacted, clearedToolOutputs };
  }

  private anchorCompact(
    messages: ContextCompactionMessage[],
    recentVerbatimTurns: number,
    existingAnchorSummary: string | null,
    preserveHeadTurns = 0,
  ): {
    messages: ContextCompactionMessage[];
    compactedOlderMessages: number;
    anchorSummary: ContextCompactionAnchorSummary;
  } {
    const headCount = Math.max(0, preserveHeadTurns);
    const splitIndex = Math.max(headCount, messages.length - recentVerbatimTurns);
    const head = messages.slice(0, headCount);
    const middle = messages.slice(headCount, splitIndex);
    const recent = messages.slice(splitIndex);

    const anchorSummary = this.buildAnchorSummary(
      middle.length > 0 ? middle : (headCount === 0 ? messages.slice(0, splitIndex) : head),
      existingAnchorSummary,
    );
    const anchorMessage: ContextCompactionMessage = {
      id: 'zavorth-session-summary',
      role: 'system',
      content: this.renderAnchorSummary(anchorSummary),
      metadata: {
        generatedBy: 'ContextCompactionService',
        compactedOlderMessages: middle.length || (headCount === 0 ? messages.length - recent.length : 0),
      },
    };

    let resultMessages: ContextCompactionMessage[];
    if (middle.length > 0) {
      resultMessages = [...head, anchorMessage, ...recent];
    } else if (headCount === 0 && messages.length > recentVerbatimTurns) {
      resultMessages = [anchorMessage, ...recent];
    } else {
      resultMessages = messages;
    }

    return {
      messages: resultMessages,
      compactedOlderMessages: middle.length || (headCount === 0 ? messages.length - recent.length : 0),
      anchorSummary,
    };
  }

  private buildAnchorSummary(messages: ContextCompactionMessage[], existingAnchorSummary: string | null): ContextCompactionAnchorSummary {
    const userMessages = messages.filter((message) => message.role === 'user').map((message) => truncate(message.content, 220));
    const assistantMessages = messages.filter((message) => message.role === 'assistant').map((message) => truncate(message.content, 180));
    const toolMessages = messages.filter((message) => message.role === 'tool');
    const allText = messages.map((message) => message.content).join('\n');
    const pathMentions = extractPathMentions(allText);
    const respondedToolCallIds = new Set<string>(
      toolMessages
        .map((message) => message.toolCallId || '')
        .filter(Boolean),
    );
    const failures = messages
      .filter((message) => classifyDiscardedMessage(message))
      .map((message) => `${message.toolName || message.role}: ${truncate(message.content, 180)}`)
      .slice(0, 8);
    const pending = messages
      .filter((message) => classifyPendingMessage(message, respondedToolCallIds))
      .map((message) => truncate(message.content, 180))
      .slice(0, 8);
    const approvals = messages
      .filter((message) => hasApprovalSignal(message.content))
      .map((message) => truncate(message.content, 180))
      .slice(0, 8);

    return {
      primaryIntent: userMessages[0] || assistantMessages[0] || 'No older user intent was available.',
      discardedPaths: failures.length ? failures : ['No discarded path recorded in compacted turns.'],
      stateMap: [
        existingAnchorSummary ? `Previous anchor existed: ${truncate(existingAnchorSummary, 180)}` : 'No previous anchor summary provided.',
        `${toolMessages.length} older tool result(s) represented by compacted context.`,
        `${messages.length} older message(s) compacted into this anchor.`,
      ],
      pendingChecklist: pending.length ? pending : ['Continue from the most recent verbatim turns.'],
      modifiedPaths: pathMentions.length ? pathMentions : ['No explicit modified path detected in compacted turns.'],
      toolFailureLog: failures.length ? failures : ['No tool failure detected in compacted turns.'],
      securityApprovals: approvals.length ? approvals : ['No security approval detected in compacted turns.'],
      verbatimUserDirectives: userMessages.slice(-12),
      nextPrescribedAction: pending[0] || 'Read the recent verbatim turns and continue the active task.',
    };
  }

  private renderAnchorSummary(summary: ContextCompactionAnchorSummary): string {
    const section = (title: string, lines: string[]) => [
      `## ${title}`,
      ...lines.map((line) => `- ${line}`),
    ].join('\n');

    return [
      '<zavorth-session-summary>',
      section('Primary Intent', [summary.primaryIntent]),
      section('Discarded Paths', summary.discardedPaths),
      section('State Map', summary.stateMap),
      section('Pending Checklist', summary.pendingChecklist),
      section('Modified Paths', summary.modifiedPaths),
      section('Tool Failure Log', summary.toolFailureLog),
      section('Security Approvals Granted', summary.securityApprovals),
      section('Verbatim User Directives', summary.verbatimUserDirectives.length ? summary.verbatimUserDirectives : ['No user directives in compacted turns.']),
      section('Next Prescribed Action', [summary.nextPrescribedAction]),
      '</zavorth-session-summary>',
    ].join('\n\n');
  }

  private enforceToolCoherence(messages: ContextCompactionMessage[]): ContextCompactionMessage[] {
    const result: ContextCompactionMessage[] = [];
    const existingToolResponses = new Set<string>();
    const existingToolResponsesByName = new Set<string>();

    for (const msg of messages) {
      if (msg.role === 'tool') {
        if (msg.toolCallId) {
          existingToolResponses.add(msg.toolCallId);
        }
        if (msg.toolName) {
          existingToolResponsesByName.add(msg.toolName);
        }
      }
    }

    const declaredToolCalls = new Set<string>();
    const declaredToolCallsByName = new Set<string>();

    for (const msg of messages) {
      if (msg.role === 'assistant' && Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          if (tc.id) {
            declaredToolCalls.add(tc.id);
          }
          if (tc.name) {
            declaredToolCallsByName.add(tc.name);
          }
        }
      }
    }

    for (const msg of messages) {
      if (msg.role === 'tool') {
        const hasMatchingCall = (msg.toolCallId && declaredToolCalls.has(msg.toolCallId)) ||
                                (msg.toolName && declaredToolCallsByName.has(msg.toolName));
        if (!hasMatchingCall) {
          continue; // Filter out orphan tool outputs
        }
      }

      result.push(msg);

      if (msg.role === 'assistant' && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        for (const tc of msg.toolCalls) {
          const hasResponse = (tc.id && existingToolResponses.has(tc.id)) ||
                              (tc.name && existingToolResponsesByName.has(tc.name));
          if (!hasResponse) {
            const local: ContextCompactionMessage = {
              id: `local-tool-${tc.id || tc.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              role: 'tool',
              toolName: tc.name || 'unknown_tool',
              toolCallId: tc.id || null,
              content: '[Context compacted: The return of this tool execution was archived in episodic memory]',
              status: 'ok',
            };
            result.push(local);

            if (tc.id) existingToolResponses.add(tc.id);
            if (tc.name) existingToolResponsesByName.add(tc.name);
          }
        }
      }
    }

    return result;
  }

  public async compactSemanticAsync(
    messages: ContextCompactionMessage[],
    provider: ILlmProvider,
    recentVerbatimTurns: number,
    modelName?: string,
    options?: SemanticCompactionOptions,
  ): Promise<{ messages: ContextCompactionMessage[]; clearedToolOutputs: number }> {
    const normalized = messages.map((message, index) => this.normalizeMessage(message, index));
    const pruned = this.pruneDeterministic({
      messages: normalized,
      now: options?.now,
      lastActivityAt: options?.lastActivityAt,
      cachePolicy: 'pre-summarize',
      config: {
        ...options?.pruneConfig,
        recentVerbatimTurns,
      },
    });
    const preTrimmedIndices = new Set(
      pruned.trimmedArtifacts
        .filter((artifact) => artifact.reason !== 'protected-kept')
        .map((artifact) => artifact.messageIndex),
    );
    const preTrimmedCount = preTrimmedIndices.size;

    if (
      options?.targetTokenBudget !== undefined &&
      pruned.estimatedTokensAfter <= options.targetTokenBudget
    ) {
      const coherent = this.enforceToolCoherence(pruned.messages);
      return { messages: coherent, clearedToolOutputs: preTrimmedCount };
    }

    const protectedTools = new Set(
      (options?.pruneConfig?.protectedTools ?? DEFAULT_PRUNE_PROTECTED_TOOLS).map((tool) =>
        tool.trim().toLowerCase(),
      ),
    );
    const protectedStart = Math.max(0, pruned.messages.length - recentVerbatimTurns);
    let clearedToolOutputs = preTrimmedCount;

    const compacted: ContextCompactionMessage[] = [];

    for (let index = 0; index < pruned.messages.length; index += 1) {
      const message = pruned.messages[index];
      const toolName = String(message.toolName || 'tool');
      const isProtectedTool = protectedTools.has(toolName.trim().toLowerCase());
      const isOldTool = index < protectedStart && message.role === 'tool' && !isProtectedTool;
      const isBulky = countTokens(message.content) > 80;

      if (isOldTool && isBulky) {
        if (!preTrimmedIndices.has(index)) {
          clearedToolOutputs += 1;
        }

        try {
          const prompt = `Summarize this tool's execution result. Outline only the main output paths, actions taken, and errors. Limit the response to 120 words.\n\nTool Name: ${toolName}\nResult:\n${message.content}`;
          const response = await provider.chat(
            [{ role: 'user', content: prompt }],
            undefined,
            modelName ? { modelName } : undefined,
          );

          const summary = response.content?.trim() || '[Empty summary]';
          compacted.push({
            ...message,
            content: `[Old tool result summarized (${toolName}) - ${summary}]`,
          });
        } catch (_error: unknown) {
          const status = message.status || 'ok';
          compacted.push({
            ...message,
            content: `[Old tool result cleared (${toolName}) - status=${status}; context preserved by receipt.]`,
          });
        }
      } else {
        compacted.push(message);
      }
    }

    const coherent = this.enforceToolCoherence(compacted);
    return { messages: coherent, clearedToolOutputs };
  }
}
