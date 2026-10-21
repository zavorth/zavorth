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
      maxIterations: {
        type: 'number',
        description: 'Maximum authoring attempts before the loop gives up (default 3).',
      },
    },
    required: ['providerId', 'baseUrl', 'docs'],
  },
  execute: async (args, context) => {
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

    const service = new ProviderAuthoringService({
      approval: createProviderAuthoringApprovalPort(),
    });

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
