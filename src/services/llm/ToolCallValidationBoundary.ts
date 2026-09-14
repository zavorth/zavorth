/**
 * Tool call validation boundary (Phase 3 of the runtime unification plan).
 *
 * The single place where every tool call — native or emulated alike — is
 * validated before leaving the canonical runtime: the name must exist in the
 * declared tool set, and the arguments must be a plain object. JSON-string
 * argument payloads are passed through the centralized JSON repair service
 * before being rejected, so a broken quote does not discard a valid intent.
 * Invalid calls are reported, never executed and never fabricated.
 */

import type { ToolCall, ToolDefinition } from '../../providers/ILlmProvider.js';
import { ZavorthJsonSchemaRepairService } from './repair/ZavorthJsonSchemaRepairService.js';

export type InvalidToolCallReason = 'unknown_tool' | 'invalid_arguments';

export type InvalidToolCall = {
  index: number;
  name: string;
  reason: InvalidToolCallReason;
};

export type ToolCallValidationResult = {
  valid: ToolCall[];
  rejected: InvalidToolCall[];
  repaired: boolean;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class ToolCallValidationBoundary {
  constructor(private readonly repairService = new ZavorthJsonSchemaRepairService()) {}

  /**
   * @param declaredTools the tools offered to the model on this request;
   *                      when provided, any call to a name outside it is
   *                      rejected as `unknown_tool`.
   */
  public validate(calls: ToolCall[], declaredTools?: ToolDefinition[]): ToolCallValidationResult {
    const valid: ToolCall[] = [];
    const rejected: InvalidToolCall[] = [];
    let repaired = false;
    const knownNames = declaredTools?.length
      ? new Set(declaredTools.map((tool) => String(tool.name || '').trim()))
      : null;

    calls.forEach((call, index) => {
      const name = String(call?.name ?? '').trim();
      if (!name) {
        rejected.push({ index, name: '', reason: 'invalid_arguments' });
        return;
      }
      if (knownNames && !knownNames.has(name)) {
        rejected.push({ index, name, reason: 'unknown_tool' });
        return;
      }
      const argumentsValue: unknown = call.arguments;
      if (isPlainRecord(argumentsValue)) {
        valid.push(call);
        return;
      }
      if (typeof argumentsValue === 'string' && argumentsValue.trim()) {
        const parsed = this.repairService.parseSafe<Record<string, unknown>>(argumentsValue);
        if (parsed.success && isPlainRecord(parsed.data)) {
          repaired = repaired || parsed.repaired;
          valid.push({ ...call, arguments: parsed.data });
          return;
        }
      }
      rejected.push({ index, name, reason: 'invalid_arguments' });
    });

    return { valid, rejected, repaired };
  }
}
