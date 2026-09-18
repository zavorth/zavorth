/**
 * Public contracts for the Mnemos Prospective Memory & Intentions Store.
 * Phase 21 (F21.3) — Prospective memory for intentions triggered by time, events, or context.
 */

export type IntentionTriggerType = 'time' | 'event' | 'context';

export type IntentionTrigger = {
  readonly type: IntentionTriggerType;
  readonly timeThreshold?: string | null;
  readonly eventName?: string | null;
  readonly contextKeywords?: readonly string[];
};

export type IntentionStatus = 'pending' | 'completed' | 'cancelled' | 'expired';

export type ProspectiveIntention = {
  readonly id: string;
  readonly description: string;
  readonly trigger: IntentionTrigger;
  readonly status: IntentionStatus;
  readonly isIncognito: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string | null;
  readonly actionPayload?: Readonly<Record<string, unknown>> | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
};

export type CreateIntentionInput = {
  readonly description: string;
  readonly trigger: IntentionTrigger;
  readonly isIncognito?: boolean;
  readonly actionPayload?: Readonly<Record<string, unknown>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
};

export type IntentionQueryFilter = {
  readonly status?: IntentionStatus;
  readonly includeIncognito?: boolean;
};

export type IntentionTriggerEvaluationContext = {
  readonly currentTime?: Date;
  readonly events?: readonly string[];
  readonly contextText?: string;
  readonly includeIncognito?: boolean;
};

export interface IProspectiveIntentionStore {
  createIntention(input: CreateIntentionInput): Promise<ProspectiveIntention>;
  getIntention(id: string): Promise<ProspectiveIntention | null>;
  listIntentions(filter?: IntentionQueryFilter): Promise<readonly ProspectiveIntention[]>;
  getPendingTriggeredIntentions(
    context: IntentionTriggerEvaluationContext,
  ): Promise<readonly ProspectiveIntention[]>;
  markCompleted(id: string): Promise<boolean>;
  cancelIntention(id: string): Promise<boolean>;
  clearIncognitoSession(): Promise<number>;
  close(): void;
}
