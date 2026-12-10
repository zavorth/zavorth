import type {
  CommercialSignal,
  SalesIntent,
  SalesObjection,
  SalesRiskLevel,
} from '../../../../contracts/core/SalesPackContract.js';
import type {
  EvaluateSalesSignalInput,
  GenerateSalesReplyInput,
  ISalesIntelligenceEngine,
  SalesClassificationContext,
  SalesIntentClassificationResult,
  SalesReplyResult,
} from '../../../../contracts/core/ISalesIntelligenceEngine.js';
import type { LlmRuntimeService } from '../../../providers/infrastructure/llm/LlmRuntimeService.js';
import { ConservativeSalesIntelligenceFallback } from '../../application/sales-pack/ConservativeSalesIntelligenceFallback.js';
import { logger } from '../../../../logger.js';

export interface LlmSalesIntelligenceOptions {
  llmRuntime?: LlmRuntimeService | null;
  fallbackEngine?: ISalesIntelligenceEngine;
  modelName?: string;
  providerName?: string;
}

const VALID_INTENTS: ReadonlySet<SalesIntent> = new Set([
  'price_objection',
  'order_status',
  'cancellation',
  'availability',
  'payment',
  'greeting',
  'unknown',
]);

const VALID_OBJECTIONS: ReadonlySet<SalesObjection> = new Set([
  'price',
  'trust',
  'timing',
  'cancellation',
  'none',
]);

export class LlmSalesIntelligenceAdapter implements ISalesIntelligenceEngine {
  private readonly llmRuntime: LlmRuntimeService | null;
  private readonly fallbackEngine: ISalesIntelligenceEngine;
  private readonly modelName?: string;
  private readonly providerName?: string;

  constructor(options: LlmSalesIntelligenceOptions = {}) {
    this.llmRuntime = options.llmRuntime ?? null;
    this.fallbackEngine = options.fallbackEngine ?? new ConservativeSalesIntelligenceFallback();
    this.modelName = options.modelName;
    this.providerName = options.providerName;
  }

  public async classifyIntent(
    text: string,
    context?: SalesClassificationContext,
  ): Promise<SalesIntentClassificationResult> {
    if (!this.llmRuntime) {
      return this.fallbackEngine.classifyIntent(text, context);
    }

    const systemPrompt = [
      'You are the Zavorth Commercial Intent Classifier.',
      'Analyze the incoming customer message in any natural language and classify its commercial intent.',
      'Allowed intents: "price_objection", "order_status", "cancellation", "availability", "payment", "greeting", "unknown".',
      'Return ONLY a valid JSON object with the following schema:',
      '{',
      '  "intent": "string (one of allowed intents)",',
      '  "confidence": number (between 0.0 and 1.0),',
      '  "entities": { [key: string]: string },',
      '  "reasoning": "string concise explanation"',
      '}',
    ].join('\n');

    try {
      const response = await this.llmRuntime.chatDetailed(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Customer message: "${text}"` },
        ],
        [],
        {
          providerName: this.providerName,
          modelName: this.modelName,
        },
      );

      const parsed = this.extractJson<{
        intent?: string;
        confidence?: number;
        entities?: Record<string, string>;
        reasoning?: string;
      }>(response.response.content || '');

      if (parsed && typeof parsed.intent === 'string') {
        const rawIntent = parsed.intent.toLowerCase().trim() as SalesIntent;
        const intent: SalesIntent = VALID_INTENTS.has(rawIntent) ? rawIntent : 'unknown';
        const confidence = typeof parsed.confidence === 'number'
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.85;

        return {
          intent,
          confidence,
          entities: parsed.entities && typeof parsed.entities === 'object' ? parsed.entities : {},
          reasoning: parsed.reasoning || `Classified as ${intent} via LLM`,
          executedVia: 'llm',
        };
      }
    } catch (error: unknown) {
      logger.warn('[LlmSalesIntelligenceAdapter] Intent classification failed, degrading to fallback', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return this.fallbackEngine.classifyIntent(text, context);
  }

  public async evaluateSignal(input: EvaluateSalesSignalInput): Promise<CommercialSignal> {
    if (!this.llmRuntime) {
      return this.fallbackEngine.evaluateSignal(input);
    }

    const systemPrompt = [
      'You are the Zavorth Commercial Signal Evaluator.',
      'Evaluate customer purchase readiness and calculate commercial signals.',
      'Allowed objections: "price", "trust", "timing", "cancellation", "none".',
      'Allowed phases: "new", "qualifying", "negotiating", "hot", "support", "handoff".',
      'Return ONLY a valid JSON object with schema:',
      '{',
      '  "objection": "string (one of allowed objections)",',
      '  "leadScore": number (0 to 100 integer),',
      '  "phase": "string (one of allowed phases)",',
      '  "nextAction": "string actionable recommended next step",',
      '  "handoffRequired": boolean,',
      '  "explanation": "string summary reasoning"',
      '}',
    ].join('\n');

    try {
      const response = await this.llmRuntime.chatDetailed(
        [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Intent: ${input.intent}\nMessage: "${input.text}"\nCustomer ID: ${input.customerId}`,
          },
        ],
        [],
        {
          providerName: this.providerName,
          modelName: this.modelName,
        },
      );

      const parsed = this.extractJson<{
        objection?: string;
        leadScore?: number;
        phase?: string;
        nextAction?: string;
        handoffRequired?: boolean;
        explanation?: string;
      }>(response.response.content || '');

      if (parsed) {
        const rawObjection = String(parsed.objection || 'none').toLowerCase().trim() as SalesObjection;
        const objection: SalesObjection = VALID_OBJECTIONS.has(rawObjection) ? rawObjection : 'none';
        const leadScore = typeof parsed.leadScore === 'number'
          ? Math.max(0, Math.min(100, Math.round(parsed.leadScore)))
          : 50;
        const handoffRequired = Boolean(parsed.handoffRequired) || input.intent === 'cancellation';
        const phase = handoffRequired
          ? 'handoff'
          : (parsed.phase as CommercialSignal['phase']) || 'qualifying';
        const risk: SalesRiskLevel = handoffRequired ? 'critical' : leadScore >= 80 ? 'high' : 'low';

        return {
          leadId: `lead-${input.tenantId}-${input.customerId}`,
          customerId: input.customerId,
          intent: input.intent,
          objection,
          leadScore,
          phase,
          nextAction: parsed.nextAction || 'Provide tailored product details.',
          risk,
          explanation: parsed.explanation || `LLM evaluated: score=${leadScore}, phase=${phase}`,
          handoffRequired,
        };
      }
    } catch (error: unknown) {
      logger.warn('[LlmSalesIntelligenceAdapter] Signal evaluation failed, degrading to fallback', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return this.fallbackEngine.evaluateSignal(input);
  }

  public async generateReply(input: GenerateSalesReplyInput): Promise<SalesReplyResult> {
    if (!this.llmRuntime) {
      return this.fallbackEngine.generateReply(input);
    }

    const contextLines: string[] = [
      `Customer message: "${input.text}"`,
      `Detected intent: ${input.intent}`,
      `Lead score: ${input.signal.leadScore}/100, Phase: ${input.signal.phase}`,
      `Recommended next action: ${input.signal.nextAction}`,
    ];

    if (input.agentRole) contextLines.push(`Your role: ${input.agentRole}`);
    if (input.voiceTone) contextLines.push(`Voice & tone: ${input.voiceTone}`);
    if (input.maxDiscountPercent) contextLines.push(`Maximum permitted discount: ${input.maxDiscountPercent}%`);
    if (input.memories && input.memories.length > 0) {
      contextLines.push(`Organizational knowledge: ${input.memories.join('; ')}`);
    }
    if (input.policyConstraints && input.policyConstraints.length > 0) {
      contextLines.push(`Safety constraints: ${input.policyConstraints.join('; ')}`);
    }

    const systemPrompt = [
      'You are a professional, helpful commercial assistant for Zavorth.',
      'Compose a concise, natural, and persuasive reply aligned with the customer message and constraints.',
      'Never fabricate pricing or unauthorized commitments.',
      'Return ONLY the reply text, without markdown quotes or system formatting.',
    ].join('\n');

    try {
      const response = await this.llmRuntime.chatDetailed(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: contextLines.join('\n') },
        ],
        [],
        {
          providerName: this.providerName,
          modelName: this.modelName,
        },
      );

      const replyText = (response.response.content || '').trim();
      if (replyText.length > 0) {
        return {
          replyText,
          reasoning: 'Generated contextually via LLM runtime',
          executedVia: 'llm',
        };
      }
    } catch (error: unknown) {
      logger.warn('[LlmSalesIntelligenceAdapter] Reply generation failed, degrading to fallback', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return this.fallbackEngine.generateReply(input);
  }

  private extractJson<T>(text: string): T | null {
    try {
      const trimmed = text.trim();
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        return JSON.parse(trimmed) as T;
      }
      const match = trimmed.match(/\{[\s\S]*\}/);
      if (match) {
        return JSON.parse(match[0]) as T;
      }
    } catch (error) { logger.debug('JSON parse error', error); }
    return null;
  }
}
