import type {
  CommercialSignal,
  SalesIntent,
  SalesObjection,
  SalesRiskLevel,
} from './SalesPackContract.js';

export interface SalesClassificationContext {
  conversationId?: string;
  customerId?: string;
  tenantId?: string;
  channelAccountId?: string;
  recentMessages?: Array<{ role: 'user' | 'assistant'; text: string }>;
  metadata?: Record<string, unknown>;
}

export interface SalesIntentClassificationResult {
  intent: SalesIntent;
  confidence: number;
  entities: Record<string, string>;
  reasoning: string;
  executedVia: 'llm' | 'heuristic-fallback';
}

export interface EvaluateSalesSignalInput {
  tenantId: string;
  customerId: string;
  conversationId: string;
  intent: SalesIntent;
  text: string;
  recentMessages?: Array<{ role: 'user' | 'assistant'; text: string }>;
  metadata?: Record<string, unknown>;
}

export interface GenerateSalesReplyInput {
  intent: SalesIntent;
  signal: CommercialSignal;
  text: string;
  agentRole?: string;
  voiceTone?: string;
  memories?: string[];
  recentMessages?: Array<{ role: 'user' | 'assistant'; text: string }>;
  policyConstraints?: string[];
  maxDiscountPercent?: number;
}

export interface SalesReplyResult {
  replyText: string;
  reasoning?: string;
  executedVia: 'llm' | 'heuristic-fallback';
}

/**
 * Universal interface for sales intelligence engines.
 * Decouples commercial classification, scoring, and text generation from static heuristics.
 */
export interface ISalesIntelligenceEngine {
  classifyIntent(text: string, context?: SalesClassificationContext): Promise<SalesIntentClassificationResult>;
  evaluateSignal(input: EvaluateSalesSignalInput): Promise<CommercialSignal>;
  generateReply(input: GenerateSalesReplyInput): Promise<SalesReplyResult>;
}
