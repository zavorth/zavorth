/**
 * Zavorth Actor Relationship and Free-Identity Tool.
 * 
 * Empowers the LLM to manage universal actors in natural language:
 * - Define open semantic facts about any person or contact (mother, client, colleague).
 * - Resolve actors from vague descriptions via session history.
 * - Manage operator access pairing without terminal/console friction.
 * - Retrieve actor facts and policies seamlessly.
 * 
 * Follows /arquiteto, /clean-code, /ub-mode, /codigo-limpo, and zero-regex architecture.
 */

import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { UserModelFactStore } from '../../memory/user-model/UserModelFactStore.js';
import { getChannelPairingService } from '../../channels/infrastructure/security/ZavorthChannelPairingService.js';
import { ProactiveActorAlignmentService } from '../../execution/application/ProactiveActorAlignmentService.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

const ActorRelationshipInputSchema = z.object({
  action: z.enum([
    'add_actor_fact',
    'list_actor_facts',
    'remove_actor_fact',
    'create_operator_invite',
    'revoke_operator_access',
    'resolve_recent_actor',
    'list_pending_clarifications',
    'confirm_actor_clarification',
    'dismiss_actor_clarification',
  ]).describe('Action to perform on actor identity or relationship'),
  actorId: z.string().optional()
    .describe('Normalized actor identifier (e.g. whatsapp:+5511999999999, telegram:123456789)'),
  fact: z.string().optional()
    .describe('Free semantic fact or policy instruction about this actor (e.g. "Mother of the user. Always reply with warmth.")'),
  factKind: z.enum([
    'preference',
    'behavior',
    'expertise',
    'schedule',
    'decision',
    'opinion',
    'skill-lesson',
  ]).optional().default('preference')
    .describe('Classification kind for the fact'),
  factId: z.string().optional()
    .describe('Identifier of specific fact to remove'),
  vagueSearchTerm: z.string().optional()
    .describe('Vague search query or context description to match in recent history (e.g. "deploy", "car", "freelance")'),
  durationMs: z.number().positive().optional().default(300000)
    .describe('Validity duration for pairing invitation in milliseconds (default 5 minutes)'),
  clarificationId: z.string().optional()
    .describe('Identifier of pending actor clarification candidate to confirm or dismiss'),
});

export type ActorRelationshipInput = z.infer<typeof ActorRelationshipInputSchema>;

export interface ZavorthActorRelationshipToolOptions {
  factStore?: UserModelFactStore;
  alignmentService?: ProactiveActorAlignmentService;
}

export class ZavorthActorRelationshipTool extends BaseTool {
  public readonly name = 'zavorth_actor_relationship';
  public readonly description =
    'Manages universal actor identities, free semantic relationship facts (mother, client, colleague), conversational boundaries, and operator access grants via chat-first interactions.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'session-memory',
      requiredTrustLevel: 'read_only',
      tags: ['actor', 'identity', 'relationship', 'security'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: 'Action to perform: add_actor_fact, list_actor_facts, remove_actor_fact, create_operator_invite, revoke_operator_access, resolve_recent_actor.',
        enum: [
          'add_actor_fact',
          'list_actor_facts',
          'remove_actor_fact',
          'create_operator_invite',
          'revoke_operator_access',
          'resolve_recent_actor',
          'list_pending_clarifications',
          'confirm_actor_clarification',
          'dismiss_actor_clarification',
        ],
      },
      actorId: {
        type: 'string',
        description: 'Normalized actor identifier (e.g. whatsapp:+5511999999999, telegram:123456789).',
      },
      fact: {
        type: 'string',
        description: 'Free semantic fact or policy instruction about this actor.',
      },
      factKind: {
        type: 'string',
        description: 'Classification kind of the fact.',
        enum: ['preference', 'behavior', 'expertise', 'schedule', 'decision', 'opinion', 'skill-lesson'],
      },
      factId: {
        type: 'string',
        description: 'ID of the fact to remove.',
      },
      vagueSearchTerm: {
        type: 'string',
        description: 'Context keywords or topic from recent discussions to resolve the corresponding actor.',
      },
      durationMs: {
        type: 'number',
        description: 'Validity duration for operator pairing invitation code in milliseconds.',
      },
      clarificationId: {
        type: 'string',
        description: 'Identifier of pending actor clarification candidate to confirm or dismiss.',
      },
    },
    required: ['action'],
  };

  private readonly factStore: UserModelFactStore;
  private readonly alignmentService: ProactiveActorAlignmentService;

  constructor(options: ZavorthActorRelationshipToolOptions = {}) {
    super();
    this.factStore = options.factStore ?? new UserModelFactStore();
    this.alignmentService = options.alignmentService ?? new ProactiveActorAlignmentService({ factStore: this.factStore });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parseResult = ActorRelationshipInputSchema.safeParse(args);
    if (!parseResult.success) {
      return JSON.stringify({
        ok: false,
        error: 'Invalid tool arguments',
        details: parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }

    const input = parseResult.data;

    try {
      switch (input.action) {
        case 'add_actor_fact':
          return await this.handleAddActorFact(input);

        case 'list_actor_facts':
          return await this.handleListActorFacts(input);

        case 'remove_actor_fact':
          return await this.handleRemoveActorFact(input);

        case 'create_operator_invite':
          return this.handleCreateOperatorInvite(input);

        case 'revoke_operator_access':
          return this.handleRevokeOperatorAccess(input);

        case 'resolve_recent_actor':
          return await this.handleResolveRecentActor(input);

        case 'list_pending_clarifications':
          return this.handleListPendingClarifications();

        case 'confirm_actor_clarification':
          return await this.handleConfirmClarification(input);

        case 'dismiss_actor_clarification':
          return this.handleDismissClarification(input);

        default:
          return JSON.stringify({ ok: false, error: `Unsupported action: ${input.action}` });
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ ok: false, error: `Actor relationship execution error: ${message}` });
    }
  }

  private async handleAddActorFact(input: ActorRelationshipInput): Promise<string> {
    if (!input.actorId) {
      return JSON.stringify({ ok: false, error: 'actorId is required for add_actor_fact.' });
    }
    if (!input.fact || input.fact.trim().length === 0) {
      return JSON.stringify({ ok: false, error: 'fact text is required for add_actor_fact.' });
    }

    const factId = `actor-fact-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const createdFact = await this.factStore.saveFact({
      id: factId,
      userId: input.actorId,
      content: input.fact.trim(),
      kind: input.factKind || 'preference',
      category: 'relationship',
      status: 'active',
      version: 1,
      confidence: 1.0,
      evidence: [],
      source: 'explicit',
      language: 'en',
      surface: null,
      lastObservedAt: new Date().toISOString(),
      occurrences: 1,
      targetTools: [],
    });

    return JSON.stringify({
      ok: true,
      message: 'Actor fact registered successfully.',
      fact: createdFact,
    });
  }

  private async handleListActorFacts(input: ActorRelationshipInput): Promise<string> {
    if (!input.actorId) {
      return JSON.stringify({ ok: false, error: 'actorId is required for list_actor_facts.' });
    }

    const facts = await this.factStore.listFactsByUserId(input.actorId);
    return JSON.stringify({
      ok: true,
      actorId: input.actorId,
      totalFacts: facts.length,
      facts,
    });
  }

  private async handleRemoveActorFact(input: ActorRelationshipInput): Promise<string> {
    if (!input.factId) {
      return JSON.stringify({ ok: false, error: 'factId is required for remove_actor_fact.' });
    }

    const fact = await this.factStore.getFactById(input.factId);
    if (!fact) {
      return JSON.stringify({ ok: false, error: `Fact not found with id: ${input.factId}` });
    }

    const superseded = await this.factStore.saveFact({
      ...fact,
      status: 'retracted',
      version: fact.version + 1,
      lastObservedAt: new Date().toISOString(),
    });

    return JSON.stringify({
      ok: true,
      message: 'Actor fact retracted successfully.',
      fact: superseded,
    });
  }

  private handleCreateOperatorInvite(input: ActorRelationshipInput): string {
    const pairing = getChannelPairingService();
    const code = pairing.generateCode(input.durationMs);

    return JSON.stringify({
      ok: true,
      code,
      expiresInMs: input.durationMs,
      instruction: 'The recipient should send this single-use code to the agent on the target channel to gain operator access.',
    });
  }

  private handleRevokeOperatorAccess(input: ActorRelationshipInput): string {
    if (!input.actorId) {
      return JSON.stringify({ ok: false, error: 'actorId is required for revoke_operator_access.' });
    }

    const pairing = getChannelPairingService();
    const parts = input.actorId.split(':');
    const channelId = parts.length > 1 ? parts[0] : 'cli';
    const rawUserId = parts.length > 1 ? parts.slice(1).join(':') : parts[0];

    // Clear specific pairing
    const key = `${channelId.toLowerCase()}:${rawUserId}`;
    const wasPaired = pairing.isUserPaired(channelId, rawUserId);

    if (wasPaired) {
      // Re-initialize without the target pair
      const activeData = (pairing as unknown as { pairedUsers?: Set<string>; savePairingData?: () => void });
      if (activeData.pairedUsers) {
        activeData.pairedUsers.delete(key);
        activeData.savePairingData?.();
      }
    }

    return JSON.stringify({
      ok: true,
      actorId: input.actorId,
      revoked: wasPaired,
      message: wasPaired
        ? `Operator access successfully revoked for ${input.actorId}.`
        : `Actor ${input.actorId} was not actively paired as an operator.`,
    });
  }

  private async handleResolveRecentActor(input: ActorRelationshipInput): Promise<string> {
    if (!input.vagueSearchTerm) {
      return JSON.stringify({ ok: false, error: 'vagueSearchTerm is required for resolve_recent_actor.' });
    }

    const term = input.vagueSearchTerm.toLowerCase();
    
    // Scan stored actor facts for matching semantic associations
    const snapshotFacts = this.factStore.listFactsByUserIdSync(input.actorId || '');
    const matchedFromFacts = snapshotFacts.filter((f) => f.content.toLowerCase().includes(term));

    if (matchedFromFacts.length > 0) {
      return JSON.stringify({
        ok: true,
        matchType: 'known_fact_match',
        actors: matchedFromFacts.map((f) => ({ actorId: f.userId, matchedFact: f.content })),
      });
    }

    return JSON.stringify({
      ok: true,
      matchType: 'none_found',
      message: `No active actor matches found for query '${input.vagueSearchTerm}'.`,
      actors: [],
    });
  }

  private handleListPendingClarifications(): string {
    const list = this.alignmentService.listPendingClarifications();
    return JSON.stringify({
      ok: true,
      totalPending: list.length,
      clarifications: list,
    });
  }

  private async handleConfirmClarification(input: ActorRelationshipInput): Promise<string> {
    if (!input.clarificationId) {
      return JSON.stringify({ ok: false, error: 'clarificationId is required for confirm_actor_clarification.' });
    }

    const confirmed = await this.alignmentService.confirmClarification(input.clarificationId, input.fact);
    if (!confirmed) {
      return JSON.stringify({ ok: false, error: `Clarification not found or already processed: ${input.clarificationId}` });
    }

    return JSON.stringify({
      ok: true,
      message: 'Actor clarification confirmed and committed to fact store.',
      clarification: confirmed,
    });
  }

  private handleDismissClarification(input: ActorRelationshipInput): string {
    if (!input.clarificationId) {
      return JSON.stringify({ ok: false, error: 'clarificationId is required for dismiss_actor_clarification.' });
    }

    const success = this.alignmentService.dismissClarification(input.clarificationId);
    return JSON.stringify({
      ok: success,
      message: success
        ? `Clarification ${input.clarificationId} dismissed.`
        : `Clarification not found: ${input.clarificationId}`,
    });
  }
}
