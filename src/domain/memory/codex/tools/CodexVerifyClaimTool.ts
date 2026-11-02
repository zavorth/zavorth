/**
 * Codex Verify Claim Tool
 *
 * Verifies factual assertions against active Codex sources using Natural Language Inference (NLI)
 * and citation attribution, preventing agent hallucinations.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type { CodexFacade } from '../CodexFacade.js';
import { CodexVerifyClaimSchema } from '../../../../contracts/codex/CodexMcpContracts.js';

export class CodexVerifyClaimTool extends BaseTool {
  public readonly name = 'codex_verify_claim';
  public readonly description =
    'Verify factual assertions and claims against active sources in a MNEMOS Codex using Natural Language Inference (NLI) to prevent hallucinations.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      codexId: {
        type: 'string',
        description: 'The target Codex identifier',
      },
      claimText: {
        type: 'string',
        description: 'Factual claim or generated statement to verify against grounded sources',
      },
      sourceIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional subset of source IDs to evaluate against',
      },
    },
    required: ['codexId', 'claimText'],
  };

  public constructor(private readonly facade: CodexFacade) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    try {
      const parsed = CodexVerifyClaimSchema.parse(args);
      const audit = await this.facade.verifyClaims(
        parsed.codexId,
        parsed.claimText,
        parsed.sourceIds
      );

      const isGrounded = audit.contradictedCount === 0 && audit.insufficientCount === 0;

      return JSON.stringify({
        isGrounded,
        totalClaims: audit.totalClaims,
        supportedClaimsCount: audit.supportedCount,
        unsupportedClaimsCount: audit.insufficientCount,
        contradictedClaimsCount: audit.contradictedCount,
        reports: audit.reports.map((r) => ({
          claimText: r.claimText,
          classification: r.classification,
          entailmentScore: r.entailmentScore,
          citationPill: r.citationPill,
          evidence: r.evidence,
        })),
        annotatedResponse: audit.annotatedResponse,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: `Failed to execute codex_verify_claim: ${message}` });
    }
  }
}
