/**
 * Normalized tool call mapper (Phase 3 of the runtime unification plan).
 *
 * Maps a provider response — native tool calls or decorator-emulated ones —
 * into the canonical `NormalizedModelResponse`, running every call through the
 * single `ToolCallValidationBoundary`. Native and emulated calls leave this
 * mapper in the exact same internal shape, and the validation outcome is
 * reported on the response metadata so the loop treats both modes under the
 * same policy/approval/receipt path (plan §7.3).
 */

import type { LlmResponse, ToolDefinition } from '../../providers/ILlmProvider.js';
import {
  normalizeModelResponse,
  type NormalizedModelResponse,
  type ResolvedModelRoute,
} from '../../contracts/runtime/model/index.js';
import {
  ToolCallValidationBoundary,
  type ToolCallValidationResult,
} from './ToolCallValidationBoundary.js';

export type NormalizedToolCallMapping = {
  response: NormalizedModelResponse;
  validation: ToolCallValidationResult;
};

export class NormalizedToolCallMapper {
  constructor(private readonly boundary = new ToolCallValidationBoundary()) {}

  public map(input: {
    response: LlmResponse;
    route: ResolvedModelRoute;
    declaredTools?: ToolDefinition[];
  }): NormalizedToolCallMapping {
    const validation = this.boundary.validate(input.response.toolCalls, input.declaredTools);
    const normalized = normalizeModelResponse({
      response: { ...input.response, toolCalls: validation.valid },
      route: input.route,
      repaired: validation.repaired,
    });
    return {
      response: {
        ...normalized,
        metadata: {
          ...normalized.metadata,
          diagnostics: {
            ...(normalized.metadata.diagnostics ?? {}),
            toolCallValidation: {
              validCount: validation.valid.length,
              rejected: validation.rejected,
              repaired: validation.repaired,
            },
          },
        },
      },
      validation,
    };
  }
}
