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

/**
 * Conservative, fail-safe offline fallback for commercial intelligence.
 * Handles standard English commercial intents when offline and defaults
 * to human supervisor handoff whenever there is commercial ambiguity.
 */
/**
 * Deterministic commercial-intent heuristic shared by the synchronous inbound
 * path and the async engine fallback. The pack ships with Portuguese-first
 * operator copy, so both languages are recognized; anything else stays
 * `unknown` and is routed to conservative human review.
 */
export function classifySalesIntentText(text: string): SalesIntent {
  const trimmed = text.trim();
  if (/\b(expensive|price|pricing|cost|budget|caro|caros|preco|preço|preços|custo|orçamento)\b/i.test(trimmed)) {
    return 'price_objection';
  }
  if (/\b(availability|available|slot|slots|vaga|vagas|disponivel|disponível|disponibilidade|horario|horário|agenda)\b/i.test(trimmed)) {
    return 'availability';
  }
  if (/\b(order|status|delivery|shipping|tracking|pedido|pedidos|entrega|entregue|rastreio|rastreamento|encomenda)\b/i.test(trimmed)) {
    return 'order_status';
  }
  if (/\b(cancel|refund|return|cancelar|cancelamento|reembolso|devolver|devolucao|devolução)\b/i.test(trimmed)) {
    return 'cancellation';
  }
  if (/\b(payment|pay|checkout|pagamento|pagar|pix|boleto)\b/i.test(trimmed)) {
    return 'payment';
  }
  if (/^(hi|hello|hey|good\s+(morning|afternoon|evening)|oi|ola|olá|bom\s+dia|boa\s+tarde|boa\s+noite)\b/i.test(trimmed)) {
    return 'greeting';
  }
  return 'unknown';
}

export class ConservativeSalesIntelligenceFallback implements ISalesIntelligenceEngine {
  public async classifyIntent(
    text: string,
    _context?: SalesClassificationContext,
  ): Promise<SalesIntentClassificationResult> {
    const intent = classifySalesIntentText(text);

    return {
      intent,
      confidence: intent === 'unknown' ? 0.4 : 0.7,
      entities: {},
      reasoning: intent === 'unknown'
        ? 'Ambiguous commercial input routed to conservative evaluation [fail-safe offline fallback]'
        : 'Standard commercial intent identified [fail-safe offline fallback]',
      executedVia: 'heuristic-fallback',
    };
  }

  public async evaluateSignal(input: EvaluateSalesSignalInput): Promise<CommercialSignal> {
    const isGreeting = input.intent === 'greeting';
    const isPriceObjection = input.intent === 'price_objection';
    const isCancellation = input.intent === 'cancellation';
    const isPayment = input.intent === 'payment';
    const isAvailability = input.intent === 'availability';

    const handoffRequired = !isGreeting && (isCancellation || input.intent === 'unknown');
    const objection: SalesObjection = isPriceObjection ? 'price' : isCancellation ? 'cancellation' : 'none';

    let leadScore = 50;
    if (isPayment) leadScore = 88;
    else if (isAvailability) leadScore = 82;
    else if (isPriceObjection) leadScore = 68;
    else if (isCancellation) leadScore = 35;
    else if (input.intent === 'order_status') leadScore = 40;
    else if (isGreeting) leadScore = 45;

    const phase = handoffRequired
      ? 'handoff'
      : leadScore >= 80
        ? 'hot'
        : leadScore >= 60
          ? 'negotiating'
          : 'qualifying';

    const risk: SalesRiskLevel = handoffRequired ? 'critical' : leadScore >= 80 ? 'high' : 'low';

    return {
      leadId: `lead-${input.tenantId}-${input.customerId}`,
      customerId: input.customerId,
      intent: input.intent,
      objection,
      leadScore,
      phase,
      nextAction: handoffRequired
        ? 'Escalate to human supervisor for governed review.'
        : isGreeting
          ? 'Qualify customer inquiry.'
          : isPriceObjection
            ? 'Send value comparison, social proof, and most affordable option.'
            : 'Provide structured product information.',
      risk,
      explanation: `Intent=${input.intent}; objection=${objection}; lead_score=${leadScore}. [heuristic-fallback]`,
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
        replyText = 'I received your message. A commercial specialist will review your request shortly.';
        break;
    }

    return {
      replyText,
      reasoning: 'Static rule-based reply [heuristic-fallback]',
      executedVia: 'heuristic-fallback',
    };
  }
}
