/**
 * Provider Authoring Tool.
 *
 * Exposes the provider authoring capability to the agent as a runtime tool.
 * The tool drafts and verifies a provider plugin and submits it for operator
 * approval; it never publishes. Publishing is a separate, approval-gated step,
 * so an agent cannot install its own adapter without a human decision.
 *
 * The credential is never an argument: the tool only names the environment
 * variable that holds it, and the durable pointer is the vault reference.
 */

import { z } from 'zod';
import type { IZavorthTool, ToolCategory, ToolDangerLevel, ToolExecutionResult } from '../../types/IZavorthTool.js';
import { ProviderAuthoringService } from '../../../../providers/infrastructure/authoring/ProviderAuthoringService.js';
import { createProviderAuthoringBudgetPort } from '../../../../../shared/infrastructure/providers/ProviderAuthoringBudgetAdapter.js';

const providerAuthorSchema = z.object({
  providerId: z.string().min(2).max(48).regex(/^[a-z][a-z0-9-]*$/).describe(
    'Slug of the provider to author (lowercase, e.g. "my-api").',
  ),
  baseUrl: z.string().url().describe('Base URL of the provider API (e.g. https://api.example.com).'),
  docs: z.string().min(1).describe('Provider documentation used to brief the authoring agent.'),
  defaultModel: z.string().min(1).optional().describe('Model id used by the contract harness.'),
  apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional().describe(
    'Name of the environment variable that holds the credential. The credential itself is never passed here: it stays in the encrypted vault.',
  ),
  sessionId: z.string().min(1).optional().describe('Session that owns the approval decision window.'),
});

export type ProviderAuthorToolDeps = {
  /** Authoring service; the default opens no approval window and drafts only. */
  authoringService?: ProviderAuthoringService;
};

export class ProviderAuthorTool implements IZavorthTool {
  public readonly name = 'provider_author';
  public readonly description =
    'Authors a provider plugin from documentation, verifies it against the provider contract harness ' +
    '(streaming, tool calling, model catalog) and submits it for operator approval. It never publishes ' +
    'by itself: the drafted artifact waits for an explicit approval decision.';
  public readonly schema = providerAuthorSchema;
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'dangerous';
  public readonly requiresPermission = true;

  private readonly authoringService: ProviderAuthoringService;

  constructor(deps: ProviderAuthorToolDeps = {}) {
    this.authoringService = deps.authoringService || new ProviderAuthoringService({
      // An agent-driven drafting run is priced by the platform's cost guard:
      // the loop stops when the budget is exhausted.
      budget: createProviderAuthoringBudgetPort({ request: 'Author a provider plugin' }),
    });
  }
  public async execute(params: Record<string, unknown>): Promise<ToolExecutionResult> {
    const parsed = providerAuthorSchema.safeParse(params);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'argument'}: ${issue.message}`)
        .join('; ');
      return {
        success: false,
        message: `Invalid provider authoring request. ${issues}`,
        error: 'INVALID_ARGUMENTS',
      };
    }

    const input = parsed.data;
    try {
      const outcome = await this.authoringService.authorProvider({
        providerId: input.providerId,
        baseUrl: input.baseUrl,
        docs: input.docs,
        ...(input.defaultModel ? { defaultModel: input.defaultModel } : {}),
        ...(input.apiKeyEnv ? { apiKeyEnv: input.apiKeyEnv } : {}),
        ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      });

      if (outcome.outcome === 'failed') {
        return {
          success: false,
          message: outcome.message,
          error: 'AUTHORING_FAILED',
        };
      }

      return {
        success: true,
        message: outcome.message,
        data: {
          providerId: outcome.providerId,
          outcome: outcome.outcome,
          approvalId: outcome.approvalId ?? null,
          harnessPassed: outcome.harnessReport?.allPassed ?? false,
          harnessPassedCount: outcome.harnessReport?.passedCount ?? 0,
          candidateDir: outcome.candidateDir,
          sandboxProfile: outcome.profile?.sandboxProfile ?? null,
          permissions: outcome.profile?.permissions.map((permission) => `${permission.kind}/${permission.scope}`) ?? [],
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message,
        error: 'AUTHORING_ERROR',
      };
    }
  }
}
