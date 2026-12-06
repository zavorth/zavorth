export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export type EffortLevel = 'low' | 'standard' | 'high' | 'ultra-code';

export interface TurnTokenomics {
  readonly promptTokens: number;
  readonly reasoningTokens: number;
  readonly completionTokens: number;
  readonly cacheReadTokens?: number;
  readonly costCents: number;
  readonly modelName: string;
  readonly durationMs?: number;
}

import type { DecisionCardAnsweredSummary, DecisionCardQuestion } from '../decision/DecisionCard';

export type ApprovalRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'deferred';

export interface ApprovalRequest {
  readonly id: string;
  readonly toolName: string;
  readonly title: string;
  readonly description?: string;
  readonly commandOrDetails: string;
  readonly diff?: string;
  readonly riskLevel: ApprovalRiskLevel;
  readonly blastRadius: string;
  readonly status: ApprovalStatus;
  readonly decisionReason?: string;
  readonly questions?: readonly DecisionCardQuestion[];
  readonly answers?: readonly DecisionCardAnsweredSummary[];
}

export interface ToolCallItem {
  readonly id: string;
  readonly toolName: string;
  readonly args?: Record<string, unknown>;
  readonly result?: string;
  readonly status: 'pending' | 'running' | 'completed' | 'error';
}

export type ChatAttachmentKind = 'image' | 'audio' | 'video' | 'file';

/**
 * Completed Gateway upload record for an attachment whose bytes live on the
 * host. The control socket reads the real file only when this identity travels
 * with the attachment; without it the model receives a 0-byte metadata stub.
 */
export interface ChatAttachmentUpload {
  readonly uploadId: string;
  readonly filePath: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly mimeType: string;
}

export interface ChatAttachment {
  readonly id: string;
  readonly kind: ChatAttachmentKind;
  readonly name: string;
  readonly mimeType: string;
  readonly url?: string;
  readonly dataUrl?: string;
  readonly filePath?: string;
  readonly artifactId?: string;
  readonly sizeBytes?: number;
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
  readonly previewText?: string;
  readonly origin?: 'upload' | 'paste' | 'agent' | 'artifact';
  /** Upload identity the Gateway control socket resolves to the stored bytes. */
  readonly uploadId?: string;
  /** Full upload receipt, including the checksum the host verifies. */
  readonly uploadReceipt?: ChatAttachmentUpload;
}

export interface ChatMessage {
  readonly id: string;
  readonly role: MessageRole;
  readonly content: string;
  readonly timestamp: number;
  readonly thoughtProcess?: string;
  readonly thinkingDurationMs?: number;
  readonly isStreaming?: boolean;
  readonly tokenomics?: TurnTokenomics;
  readonly approvalRequest?: ApprovalRequest;
  readonly toolCalls?: readonly ToolCallItem[];
  readonly attachments?: readonly ChatAttachment[];
  readonly widgetIds?: readonly string[];
}

export interface EffortConfig {
  readonly level: EffortLevel;
  readonly label: string;
  readonly description: string;
  readonly maxSubagents: number;
  readonly maxToolCalls: number;
  readonly maxContextWindows: number;
  readonly maxCents: number;
  readonly workerModel: string;
  readonly synthesisModel: string;
  readonly routeReason: string;
  readonly requiresApproval: boolean;
}

export const CANONICAL_EFFORT_CONFIGS: Record<EffortLevel, EffortConfig> = {
  low: {
    level: 'low',
    label: 'Low (Fast)',
    description: 'Quick sanity checks, isolated fixes, and minimal latency.',
    maxSubagents: 0,
    maxToolCalls: 5,
    maxContextWindows: 1,
    maxCents: 5,
    workerModel: 'DeepSeek-V4.1-Flash',
    synthesisModel: 'DeepSeek-V4.1-Flash',
    routeReason: 'Fast single-pass evaluation without agent delegation.',
    requiresApproval: false,
  },
  standard: {
    level: 'standard',
    label: 'Standard (Balanced)',
    description: 'Everyday software engineering, unit tests, and multi-file reasoning.',
    maxSubagents: 2,
    maxToolCalls: 20,
    maxContextWindows: 2,
    maxCents: 25,
    workerModel: 'DeepSeek-V4.1-Flash',
    synthesisModel: 'Claude 3.7 Sonnet',
    routeReason: 'Fast worker dispatch with synthesis validation.',
    requiresApproval: true,
  },
  high: {
    level: 'high',
    label: 'High (Deep)',
    description: 'Deep architectural verification, extensive refactorings, and edge cases.',
    maxSubagents: 5,
    maxToolCalls: 50,
    maxContextWindows: 4,
    maxCents: 100,
    workerModel: 'Claude 3.7 Sonnet',
    synthesisModel: 'Claude 3.7 Sonnet',
    routeReason: 'High cognitive depth with rigorous multi-step cross validation.',
    requiresApproval: true,
  },
  'ultra-code': {
    level: 'ultra-code',
    label: 'Ultra Code (Swarm)',
    description: 'Full codebase transformation, parallel agent swarms, and exhaustive verification.',
    maxSubagents: 12,
    maxToolCalls: 150,
    maxContextWindows: 8,
    maxCents: 500,
    workerModel: 'Claude 3.7 Sonnet',
    synthesisModel: 'DeepSeek-R1',
    routeReason: 'Autonomous multi-worker swarm with adversarial reviewer.',
    requiresApproval: true,
  },
};

export function normalizeEffortAlias(alias: string): EffortLevel {
  const clean = alias.trim().toLowerCase();
  if (['ultra', 'ultra-code', 'max', 'xhigh', 'exhaustive'].includes(clean)) {
    return 'ultra-code';
  }
  if (['high', 'deep', 'heavy'].includes(clean)) {
    return 'high';
  }
  if (['low', 'fast', 'minimal', 'none', 'light'].includes(clean)) {
    return 'low';
  }
  return 'standard';
}
