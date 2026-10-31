/**
 * Proactive Actor Alignment Clarification Service.
 * 
 * Implements Phase 4: Non-invasive Proactive Alignment Loop.
 * When an unknown or unconfirmed actor interacts with the agent (e.g. mentions proximity,
 * kinship like "filho"/"chefe", or initiates a business negotiation), the agent buffers
 * a discreet clarification candidate instead of interrupting the conversation flow or
 * guessing blindly.
 * 
 * The operator can inspect, confirm, or dismiss pending actor clarifications via chat-first
 * meta tools or during scheduled turn wrap-ups.
 * 
 * Evaluation is LLM-centered: intent classification and relationship suggestion are produced
 * by semantic LLM inference (or structured reflection), never by hardcoded keyword heuristics or regex.
 * 
 * Strictly complies with /arquiteto, /clean-code, /ub-mode, and /codigo-limpo.
 */

import { z } from 'zod';
import type { UserModelFactStore } from '../../memory/user-model/UserModelFactStore.js';
import { logger } from '../../../logger.js';

export const PendingActorClarificationSchema = z.object({
  clarificationId: z.string().min(1),
  actorId: z.string().min(1),
  detectedIntent: z.string().min(1),
  suggestedRelationship: z.string().min(1),
  evidenceSnippet: z.string().min(1),
  confidence: z.number().min(0).max(1),
  status: z.enum(['pending', 'confirmed', 'dismissed']),
  createdAt: z.string(),
  confirmedFactContent: z.string().optional(),
});

export type PendingActorClarification = z.infer<typeof PendingActorClarificationSchema>;

export interface ActorAlignmentServiceDeps {
  factStore?: UserModelFactStore;
  now?: () => Date;
}

export class ProactiveActorAlignmentService {
  private static instance: ProactiveActorAlignmentService | null = null;
  private readonly pendingClarifications: Map<string, PendingActorClarification> = new Map();
  private readonly factStore?: UserModelFactStore;
  private readonly now: () => Date;

  constructor(deps: ActorAlignmentServiceDeps = {}) {
    this.factStore = deps.factStore;
    this.now = deps.now ?? (() => new Date());
  }

  public static getInstance(deps?: ActorAlignmentServiceDeps): ProactiveActorAlignmentService {
    if (!ProactiveActorAlignmentService.instance) {
      ProactiveActorAlignmentService.instance = new ProactiveActorAlignmentService(deps);
    }
    return ProactiveActorAlignmentService.instance;
  }

  public static resetInstanceForTesting(): void {
    ProactiveActorAlignmentService.instance = null;
  }

  public registerClarificationCandidate(input: {
    actorId: string;
    detectedIntent: string;
    suggestedRelationship: string;
    evidenceSnippet: string;
    confidence?: number;
  }): PendingActorClarification {
    const existing = Array.from(this.pendingClarifications.values()).find(
      (c) => c.actorId === input.actorId && c.status === 'pending'
    );

    if (existing) {
      existing.evidenceSnippet = input.evidenceSnippet;
      existing.confidence = Math.max(existing.confidence, input.confidence ?? 0.8);
      return existing;
    }

    const clarification: PendingActorClarification = {
      clarificationId: `clarify-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      actorId: input.actorId,
      detectedIntent: input.detectedIntent,
      suggestedRelationship: input.suggestedRelationship,
      evidenceSnippet: input.evidenceSnippet,
      confidence: input.confidence ?? 0.8,
      status: 'pending',
      createdAt: this.now().toISOString(),
    };

    this.pendingClarifications.set(clarification.clarificationId, clarification);
    logger.info('[ProactiveActorAlignment] Registered pending actor clarification', {
      clarificationId: clarification.clarificationId,
      actorId: clarification.actorId,
      relationship: clarification.suggestedRelationship,
    });

    return clarification;
  }

  public listPendingClarifications(): PendingActorClarification[] {
    return Array.from(this.pendingClarifications.values()).filter(
      (c) => c.status === 'pending'
    );
  }

  public async confirmClarification(
    clarificationId: string,
    operatorFactOverride?: string
  ): Promise<PendingActorClarification | null> {
    const item = this.pendingClarifications.get(clarificationId);
    if (!item || item.status !== 'pending') {
      return null;
    }

    item.status = 'confirmed';
    const factText = operatorFactOverride || item.suggestedRelationship;
    item.confirmedFactContent = factText;

    if (this.factStore) {
      await this.factStore.saveFact({
        id: `fact-aligned-${Date.now()}`,
        userId: item.actorId,
        content: factText,
        kind: 'preference',
        category: 'relationship',
        status: 'active',
        version: 1,
        confidence: 1.0,
        evidence: [{ citation: item.evidenceSnippet, timestamp: this.now().toISOString() }],
        source: 'explicit',
        language: 'en',
        surface: null,
        lastObservedAt: this.now().toISOString(),
        occurrences: 1,
        targetTools: [],
      });
    }

    return item;
  }

  public dismissClarification(clarificationId: string): boolean {
    const item = this.pendingClarifications.get(clarificationId);
    if (!item || item.status !== 'pending') {
      return false;
    }

    item.status = 'dismissed';
    return true;
  }
}
