import type {
  CommercialSignal,
  SalesIntent,
  SalesObjection,
  SalesRiskLevel,
} from '../../contracts/SalesPackContract.js';
import type {
  EvaluateSalesSignalInput,
  GenerateSalesReplyInput,
  ISalesIntelligenceEngine,
  SalesClassificationContext,
  SalesIntentClassificationResult,
  SalesReplyResult,
} from '../../contracts/core/ISalesIntelligenceEngine.js';

export class HeuristicSalesIntelligenceAdapter implements ISalesIntelligenceEngine {
  public async classifyIntent(
    text: string,
    _context?: SalesClassificationContext,
  ): Promise<SalesIntentClassificationResult> {
    const lower = text.toLowerCase();
    let intent: SalesIntent = 'unknown';

    if (lower.includes('expensive') || lower.includes('price') || lower.includes('caro')) {
      intent = 'price_objection';
    } else if (lower.includes('availability') || lower.includes('available') || lower.includes('vaga')) {
      intent = 'availability';
    } else if (lower.includes('order') || lower.includes('status') || lower.includes('delivery') || lower.includes('pedido')) {
      intent = 'order_status';
    } else if (lower.includes('cancel') || lower.includes('refund') || lower.includes('return')) {
      intent = 'cancellation';
    } else if (lower.includes('payment') || lower.includes('pay')) {
      intent = 'payment';
    } else if (lower.includes('hi') || lower.includes('hello') || lower.includes('hey')) {
      intent = 'greeting';
    }

    return {
      intent,
      confidence: 0.7,
      entities: {},
      reasoning: 'Deterministic keyword matching [heuristic-fallback]',
      executedVia: 'heuristic-fallback',
    };
  }

  public async evaluateSignal(input: EvaluateSalesSignalInput): Promise<CommercialSignal> {
    const objection = this.resolveObjection(input.intent);
    const score = this.resolveLeadScore(input.intent);
    const nextAction = this.resolveNextAction(input.intent);
    const handoffRequired = input.intent === 'cancellation';
    const phase = handoffRequired
      ? 'handoff'
      : score >= 80
        ? 'hot'
        : score >= 60
          ? 'negotiating'
          : score >= 40
            ? 'qualifying'
            : 'new';
    const risk: SalesRiskLevel = handoffRequired ? 'critical' : score >= 80 ? 'high' : 'low';

    return {
      leadId: `lead-${input.tenantId}-${input.customerId}`,
      customerId: input.customerId,
      intent: input.intent,
      objection,
      leadScore: score,
      phase,
      nextAction,
      risk,
      explanation: `Intent=${input.intent}; objection=${objection}; lead_score=${score}. [heuristic-fallback]`,
      handoffRequired,
    };
  }

  public async generateReply(input: GenerateSalesReplyInput): Promise<SalesReplyResult> {
    const memoryHint = input.memories && input.memories[0] ? ` Context considered: ${input.memories[0]}` : '';
    let replyText: string;

    switch (input.intent) {
      case 'price_objection':
        replyText = `I understand your concern about the pricing. I can show you the most affordable option and compare what you get in each plan.${memoryHint}`;
        break;
      case 'order_status':
        replyText = 'I can help you with the order status. I will need to locate the registration or tracking number before confirming any deadlines.';
        break;
      case 'cancellation':
        replyText = 'I understand. I will have a team member handle this securely to avoid any incorrect promises.';
        break;
      case 'availability':
        replyText = 'Yes, I can still check availability for you. Given your interest, the best next step is to confirm your profile and timeline.';
        break;
      case 'payment':
        replyText = 'I can guide you on the payment, but sending links or charges goes through configured security rules.';
        break;
      case 'greeting':
        replyText = 'Hi. Tell me what you are looking for and I will help you find the best path.';
        break;
      default:
        replyText = 'I received your message. I will organize the context and indicate the best next action.';
        break;
    }

    return {
      replyText,
      reasoning: 'Static rule-based reply [heuristic-fallback]',
      executedVia: 'heuristic-fallback',
    };
  }

  private resolveObjection(intent: SalesIntent): SalesObjection {
    if (intent === 'price_objection') return 'price';
    if (intent === 'cancellation') return 'cancellation';
    return 'none';
  }

  private resolveLeadScore(intent: SalesIntent): number {
    switch (intent) {
      case 'payment': return 88;
      case 'availability': return 82;
      case 'price_objection': return 68;
      case 'order_status': return 40;
      case 'cancellation': return 35;
      default: return 50;
    }
  }

  private resolveNextAction(intent: SalesIntent): string {
    switch (intent) {
      case 'price_objection':
        return 'Send value comparison, social proof, and most affordable option.';
      case 'order_status':
        return 'Look up order before promising a deadline.';
      case 'cancellation':
        return 'Create immediate human handoff.';
      case 'availability':
        return 'Confirm profile and availability.';
      case 'payment':
        return 'Simulate link sending and request approval if necessary.';
      case 'greeting':
        return 'Qualify main need.';
      default:
        return 'Summarize context and ask for specific information.';
    }
  }
}
