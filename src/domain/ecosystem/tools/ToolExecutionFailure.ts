import { z } from 'zod';
import { asErrorLike } from '../../../utils/errorLike.js';

export const TOOL_FAILURE_CODES = [
  'PERMISSION_DENIED',
  'NOT_FOUND',
  'TIMEOUT',
  'VALIDATION_ERROR',
  'NETWORK_ERROR',
  'PROCESS_ERROR',
  'FILESYSTEM_ERROR',
  'PARSE_ERROR',
  'LIFECYCLE_ERROR',
  'UNKNOWN',
] as const;

export type ToolFailureCode = (typeof TOOL_FAILURE_CODES)[number];

/**
 * Canonical failure payload every tool must return (serialized) instead of an
 * empty string. Silent failure is forbidden: the agent reads the real cause
 * and self-heals.
 */
export interface ToolExecutionFailure {
  readonly success: false;
  readonly error: string;
  readonly code: ToolFailureCode;
  readonly details?: Record<string, unknown> | null;
  readonly recoverable: boolean;
  readonly suggestedAction?: string | null;
}

export const toolExecutionFailureSchema = z.object({
  success: z.literal(false),
  error: z.string().min(1),
  code: z.enum(TOOL_FAILURE_CODES),
  details: z.record(z.string(), z.unknown()).nullish(),
  recoverable: z.boolean(),
  suggestedAction: z.string().nullish(),
});

export function isToolExecutionFailure(value: unknown): value is ToolExecutionFailure {
  return toolExecutionFailureSchema.safeParse(value).success;
}

export function parseSerializedToolFailure(serialized: string): ToolExecutionFailure | null {
  try {
    const parsed: unknown = JSON.parse(serialized);
    return isToolExecutionFailure(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export type BuildToolFailureInput = {
  readonly error: unknown;
  readonly code?: ToolFailureCode;
  readonly operation?: string;
  readonly details?: Record<string, unknown> | null;
  readonly recoverable?: boolean;
  readonly suggestedAction?: string | null;
};

const OPERATION_CODE_MAP: ReadonlyArray<readonly [RegExp, ToolFailureCode]> = [
  [/process execution/i, 'PROCESS_ERROR'],
  [/filesystem|file system|resource cleanup|creation|delete operation|cache operation/i, 'FILESYSTEM_ERROR'],
  [/parse|parsing/i, 'PARSE_ERROR'],
  [/network request/i, 'NETWORK_ERROR'],
  [/validation/i, 'VALIDATION_ERROR'],
  [/lifecycle/i, 'LIFECYCLE_ERROR'],
];

const MESSAGE_CODE_MAP: ReadonlyArray<readonly [RegExp, ToolFailureCode]> = [
  [/EACCES|EPERM|permission denied/i, 'PERMISSION_DENIED'],
  [/ENOENT|no such file|not found/i, 'NOT_FOUND'],
  [/ETIMEDOUT|ESRCH.*timeout|timed? ?out|deadline/i, 'TIMEOUT'],
];

const RECOVERABLE_BY_CODE: Readonly<Record<ToolFailureCode, boolean>> = {
  PERMISSION_DENIED: false,
  NOT_FOUND: true,
  TIMEOUT: true,
  VALIDATION_ERROR: false,
  NETWORK_ERROR: true,
  PROCESS_ERROR: true,
  FILESYSTEM_ERROR: true,
  PARSE_ERROR: false,
  LIFECYCLE_ERROR: true,
  UNKNOWN: true,
};

const SUGGESTED_ACTION_BY_CODE: Readonly<Record<ToolFailureCode, string>> = {
  PERMISSION_DENIED: 'Request elevated approval or choose a permitted target.',
  NOT_FOUND: 'Verify the path or identifier and retry with an existing target.',
  TIMEOUT: 'Retry with a longer timeout or reduce the workload.',
  VALIDATION_ERROR: 'Fix the input arguments to satisfy the tool schema and retry.',
  NETWORK_ERROR: 'Check connectivity, then retry; the target may be unreachable.',
  PROCESS_ERROR: 'Inspect stderr in details, fix the underlying command, and retry.',
  FILESYSTEM_ERROR: 'Check the path, permissions, and available disk space, then retry.',
  PARSE_ERROR: 'Inspect the raw payload in details and fix or pre-validate the format.',
  LIFECYCLE_ERROR: 'Check the target lifecycle state (running/stopped) and retry.',
  UNKNOWN: 'Inspect the error message and retry; escalate if it persists.',
};

export function classifyToolFailureCode(operation: string | undefined, errorMessage: string): ToolFailureCode {
  if (operation) {
    for (const [pattern, code] of OPERATION_CODE_MAP) {
      if (pattern.test(operation)) return code;
    }
  }
  for (const [pattern, code] of MESSAGE_CODE_MAP) {
    if (pattern.test(errorMessage)) return code;
  }
  return 'UNKNOWN';
}

export function buildToolExecutionFailure(input: BuildToolFailureInput): ToolExecutionFailure {
  const err = asErrorLike(input.error);
  const message = err.message.trim().length > 0 ? err.message : 'Unknown tool failure';
  const code = input.code ?? classifyToolFailureCode(input.operation, message);
  return {
    success: false,
    error: message,
    code,
    ...(input.details ? { details: input.details } : {}),
    recoverable: input.recoverable ?? RECOVERABLE_BY_CODE[code],
    suggestedAction: input.suggestedAction ?? SUGGESTED_ACTION_BY_CODE[code],
  };
}

export function serializeToolFailure(failure: ToolExecutionFailure): string {
  return JSON.stringify(failure);
}
