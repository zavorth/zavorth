/**
 * Provider authoring universal command descriptor.
 *
 * Registering this descriptor in the universal command registry is what makes
 * the capability reachable from every surface and channel that consumes the
 * registry (agent chat, desktop, CLI fast path, channels) and exposes it to
 * the LLM as the `provider_author` tool through the command-to-tool adapter.
 *
 * The command drafts and verifies a provider plugin and submits it for
 * approval. It never publishes: activation is a separate, approval-gated step
 * (`provider author approve`), so an agent cannot install its own adapter
 * without an operator decision.
 */

import type { UniversalCommandDescriptor } from '../../../../../contracts/commands/UniversalCommandContract.js';
import { ProviderAuthoringService } from '../../../../providers/infrastructure/authoring/ProviderAuthoringService.js';
import { createProviderAuthoringApprovalPort } from '../../../../../shared/infrastructure/providers/ProviderAuthoringApprovalAdapter.js';
import { createProviderAuthoringBudgetPort } from '../../../../../shared/infrastructure/providers/ProviderAuthoringBudgetAdapter.js';

export const defaultProviderAuthoringCommandDescriptor: UniversalCommandDescriptor = {
  id: 'provider.author',
  name: 'Provider Authoring',
  description:
    'Authors a provider plugin from documentation, verifies it against the provider contract harness ' +
    '(streaming, tool calling, model catalog) and submits it for operator approval. It never publishes by itself.',
  toolName: 'provider_author',
  slashAliases: ['/provider-author', '/provider_author'],
  group: 'general',
  riskLevel: 'sensitive_approval_required',
  requiresApproval: true,
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description:
          'Action to perform: draft (author and verify a provider), list (show the providers waiting for a decision), ' +
          'approve (publish a drafted provider once its approval was granted), rollback (restore the archived version).',
        enum: ['draft', 'list', 'approve', 'rollback'],
      },
      providerId: {
        type: 'string',
        description: 'Slug of the provider to author (lowercase, e.g. "my-api").',
      },
      baseUrl: {
        type: 'string',
        description: 'Base URL of the provider API (e.g. https://api.example.com).',
      },
      docs: {
        type: 'string',
        description: 'Provider documentation used to brief the authoring agent.',
      },
      defaultModel: {
        type: 'string',
        description: 'Model id used by the contract harness.',
      },
      apiKeyEnv: {
        type: 'string',
        description:
          'Name of the environment variable that holds the credential. The credential itself is never passed here: ' +
          'it stays in the encrypted vault.',
      },
      approvalId: {
        type: 'string',
        description: 'The approval decision that authorizes the publication (required by the approve action).',
      },
      maxIterations: {
        type: 'number',
        description: 'Maximum authoring attempts before the loop gives up (default 3).',
      },
    },
    required: [],
  },
  execute: async (args, context) => {
    const action = String(args.action || 'draft').trim().toLowerCase();
    const service = new ProviderAuthoringService({
      approval: createProviderAuthoringApprovalPort(),
      budget: createProviderAuthoringBudgetPort({
        request: `Author the provider ${String(args.providerId || '')}`.trim(),
      }),
    });

    if (action === 'list') {
      const candidates = service.listAuthoredCandidates();
      if (candidates.length === 0) {
        return {
          success: true,
          message: 'No provider plugin is waiting for a decision.',
          data: { candidates: [] },
          formattedOutput: '[Provider Author] Nothing is waiting for a decision.',
        };
      }
      return {
        success: true,
        message: `${candidates.length} provider plugin(s) waiting for a decision.`,
        data: { candidates },
        formattedOutput: [
          '[Provider Author] Waiting for a decision:',
          ...candidates.map((candidate) => `  • ${candidate.providerId} (${candidate.baseUrl || 'no base url'})`),
        ].join('\n'),
      };
    }

    if (action === 'approve') {
      const providerId = String(args.providerId || '').trim().toLowerCase();
      const approvalId = String(args.approvalId || '').trim();
      if (!providerId || !approvalId) {
        return {
          success: false,
          message: 'providerId and approvalId are required to publish a drafted provider.',
          error: 'MISSING_ARGUMENTS',
        };
      }
      try {
        const activated = await service.activateAuthoredProvider({ providerId, approvalId });
        return {
          success: true,
          message: activated.message,
          data: { providerId, published: true },
          formattedOutput: `[Provider Author] ${activated.message}`,
        };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, message, error: 'ACTIVATION_FAILED' };
      }
    }

    if (action === 'rollback') {
      const providerId = String(args.providerId || '').trim().toLowerCase();
      if (!providerId) {
        return {
          success: false,
          message: 'providerId is required to roll back a provider.',
          error: 'MISSING_ARGUMENTS',
        };
      }
      try {
        const rolled = await service.rollbackAuthoredProvider({ providerId });
        return {
          success: true,
          message: rolled.message,
          data: { providerId, rolledBack: true },
          formattedOutput: `[Provider Author] ${rolled.message}`,
        };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return { success: false, message, error: 'ROLLBACK_FAILED' };
      }
    }

    const providerId = String(args.providerId || '').trim().toLowerCase();
    const baseUrl = String(args.baseUrl || '').trim();
    const docs = String(args.docs || '').trim();

    if (!providerId || !baseUrl || !docs) {
      return {
        success: false,
        message: 'providerId, baseUrl and docs are required to author a provider.',
        error: 'MISSING_ARGUMENTS',
      };
    }

    try {
      const outcome = await service.authorProvider({
        providerId,
        baseUrl,
        docs,
        defaultModel: String(args.defaultModel || 'default'),
        ...(args.apiKeyEnv ? { apiKeyEnv: String(args.apiKeyEnv) } : {}),
        ...(typeof args.maxIterations === 'number' ? { maxIterations: args.maxIterations } : {}),
        ...(context?.sessionId ? { sessionId: context.sessionId } : {}),
      });

      if (outcome.outcome === 'failed') {
        return {
          success: false,
          message: outcome.message,
          data: outcome,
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
          harnessChecks: outcome.harnessReport?.passedCount ?? 0,
          candidateDir: outcome.candidateDir,
        },
        formattedOutput: [
          `[Provider Author] ${outcome.providerId}: drafted and harness-verified.`,
          outcome.approvalId
            ? `Approval "${outcome.approvalId}" is required before it is published.`
            : 'No approval window could be opened; the artifact stays unpublished.',
        ].join('\n'),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        message,
        error: 'AUTHORING_ERROR',
      };
    }
  },
};
