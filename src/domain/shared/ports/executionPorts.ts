/**
 * Canonical domain ports and cross-module contracts for runtime execution,
 * mid-turn steering, KV-cache prefix stability, code-mode governance,
 * zero-token watches, quality gates, and sanitized offline replay.
 */

export type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolCall,
  ToolDefinition,
} from '../../providers/domain/ports/ILanguageModelProvider.js';

export type {
  ISandboxRuntime,
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
} from '../../governance/infrastructure/sandbox/ISandboxRuntime.js';

import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ProviderChatOptions,
  ToolDefinition,
} from '../../providers/domain/ports/ILanguageModelProvider.js';

export type SessionSteerAction = 'add' | 'cancel' | 'replace';

export interface SessionSteerInput {
  sessionId: string;
  runId?: string | null;
  text: string;
  action?: SessionSteerAction;
  source?: string | null;
  steeringId?: string | null;
  queueItemId?: string | null;
  replaceTargetId?: string | null;
  metadata?: Record<string, unknown>;
}

export type SessionSteerDeliveryMode =
  | 'live-run'
  | 'interjection-queue'
  | 'injected-dep'
  | 'rejected';

export interface SessionSteerResult {
  ok: boolean;
  sessionId: string;
  runId?: string | null;
  steered: boolean;
  deliveryMode: SessionSteerDeliveryMode;
  errorCode?: string;
  reason?: string;
  queueDepth?: number;
  steeringId?: string;
}

export interface ISessionSteerPort {
  steer(input: SessionSteerInput): Promise<SessionSteerResult> | SessionSteerResult;
}

export interface LlmPrefixSnapshot {
  systemPrompt: string;
  toolSignatures: readonly string[];
  inheritedMemory: readonly ChatMessage[];
  prefixDigest: string;
  frozenAtIso: string;
}

export type DynamicContextCategory =
  | 'steering'
  | 'tool-disclosure'
  | 'runtime-notice'
  | 'workspace-delta'
  | 'memory-delta';

export interface DynamicContextReminder {
  category: DynamicContextCategory;
  content: string;
  source?: string;
  recordedAtIso?: string;
}

export interface PrefixStabilityInput {
  baseSystemPrompt: string;
  toolSignatures: readonly string[];
  inheritedMemory?: readonly ChatMessage[];
  userMessage: ChatMessage;
  conversationHistory?: readonly ChatMessage[];
  frozenPrefix?: LlmPrefixSnapshot | null;
  dynamicReminders?: readonly DynamicContextReminder[];
}

export interface PrefixStabilityOutput {
  messages: ChatMessage[];
  prefix: LlmPrefixSnapshot;
  reusedFrozenPrefix: boolean;
  appendedReminderCount: number;
}

export interface DeterministicPruneConfig {
  cacheTtlMs: number;
  softTrimThresholdChars: number;
  keepHeadChars: number;
  keepTailChars: number;
  protectedTools: readonly string[];
  maxEstimatedTokens?: number;
  recentVerbatimTurns?: number;
  preserveHeadTurns?: number;
}

export interface PrunedToolArtifact {
  messageIndex: number;
  toolName: string;
  originalChars: number;
  trimmedChars: number;
  reason: 'cold-cache-prune' | 'soft-trim' | 'protected-kept';
}

export interface DeterministicPruneResult {
  messages: ChatMessage[];
  cacheCold: boolean;
  estimatedTokensBefore: number;
  estimatedTokensAfter: number;
  trimmedArtifacts: readonly PrunedToolArtifact[];
}

export const CODE_MODE_REPEAT_THRESHOLDS = [3, 5, 8] as const;

export type CodeModeRepeatThreshold = (typeof CODE_MODE_REPEAT_THRESHOLDS)[number];

export type CodeModeRepeatAction = 'allow' | 'warn' | 'escalate' | 'block';

export interface CodeModeRepeatVerdict {
  hash: string;
  count: number;
  thresholdHit: CodeModeRepeatThreshold | null;
  action: CodeModeRepeatAction;
  reason?: string;
}

export interface CodeModeSpillResult {
  spilled: boolean;
  preview: string;
  totalBytes: number;
  totalLines: number;
  spillPath?: string;
}

export interface ICodeModeSecurityGuard {
  evaluateToolCall(input: {
    toolName: string;
    args: Record<string, unknown>;
    canonicalHash: string;
    count: number;
  }): Promise<{ allowed: boolean; reason?: string }> | { allowed: boolean; reason?: string };
}

export interface ICodeModeSpillStore {
  writeSpill(input: {
    toolName: string;
    payloadText: string;
    totalBytes: number;
    totalLines: number;
  }): Promise<string> | string;
}

export type WatchKind = 'file' | 'port' | 'command';

export interface WatchTargetConfig {
  id: string;
  kind: WatchKind;
  target: string;
  args?: readonly string[];
  cwd?: string;
  host?: string;
  port?: number;
  timeoutMs?: number;
  debounceMs?: number;
  cooldownMs?: number;
  maxWakes: number;
  enabled?: boolean;
}

export type WatchSuppressedReason =
  | 'unchanged'
  | 'debounce'
  | 'cooldown'
  | 'max-wakes-reached'
  | 'turn-rebaselined'
  | 'disabled'
  | 'probe-error';

export interface WatchEvaluationResult {
  watchId: string;
  kind: WatchKind;
  changed: boolean;
  wakeAllowed: boolean;
  suppressedReason?: WatchSuppressedReason;
  digest: string;
  previousDigest: string | null;
  wakeCount: number;
  remainingWakes: number;
  llmCallsTriggered: 0;
  checkedAtMs: number;
  detail?: string;
  error?: string;
}

export interface ShellQualityCheckInput {
  name: string;
  command: string;
  args?: readonly string[];
  cwd?: string;
  timeoutMs?: number;
  required?: boolean;
}

export interface ShellQualityCheckOutcome {
  name: string;
  command: string;
  required: boolean;
  passed: boolean;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  stdoutTail: string;
  stderrTail: string;
  error?: string;
}

export interface ShellQualityGateVerdict {
  passed: boolean;
  failedChecks: readonly ShellQualityCheckOutcome[];
  outcomes: readonly ShellQualityCheckOutcome[];
  reason: string;
}

export interface SessionSnapshotTurn {
  turnIndex: number;
  requestMessages: ChatMessage[];
  tools?: ToolDefinition[];
  options?: ProviderChatOptions;
  response: LlmResponse;
  recordedAtIso: string;
  metadata?: Record<string, unknown>;
}

export interface SanitizedSessionSnapshot {
  schemaVersion: 1;
  sessionId: string;
  recordedAtIso: string;
  sanitized: true;
  redactionCount: number;
  metadata?: Record<string, unknown>;
  turns: SessionSnapshotTurn[];
}

export interface ISessionSnapshotRecorder {
  recordTurn(
    input: Omit<SessionSnapshotTurn, 'turnIndex' | 'recordedAtIso'> & { turnIndex?: number },
  ): SessionSnapshotTurn;
  exportSnapshot(): SanitizedSessionSnapshot;
}

export interface ILlmReplayDriver extends ILlmProvider {
  readonly remainingTurns: number;
  reset(): void;
}

export interface PendingHumanApprovalRecord {
  approvalId: string;
  targetType: 'skill' | 'memory';
  targetId: string;
  action: 'create' | 'update' | 'install' | 'promote';
  summary: string;
  stagedPayloadDigest: string;
  stagedAtIso: string;
  status: 'pending_human_approval' | 'approved' | 'rejected';
}
