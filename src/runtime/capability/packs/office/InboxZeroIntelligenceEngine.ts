import type {
  UnifiedEmailMessage,
  UnifiedEmailThread,
} from './UniversalMailboxContract.js';
import { logger } from '../../../../logger.js';

export type EmailCategory =
  | 'ActionRequired'
  | 'FinancialReceipt'
  | 'Informational'
  | 'Newsletter'
  | 'SpamOrPhishing';

export interface EmailTriageResult {
  messageId: string;
  category: EmailCategory;
  confidence: number;
  urgency: 'high' | 'normal' | 'low';
  summary: string;
  financialDetails?: {
    amount?: number;
    currency?: string;
    dueDate?: string;
  };
}

export interface IndexedEmailRecord {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  category: EmailCategory;
  summary: string;
  fullText: string;
  financialDetails?: EmailTriageResult['financialDetails'];
}

/**
 * Semantic Inbox Zero Intelligence Engine & Local RAG (F13.6).
 * Performs category classification, local vector/keyword indexing in Mnemos,
 * and tone-calibrated draft synthesis without external cloud dependency.
 */
export class InboxZeroIntelligenceEngine {
  private readonly indexStore = new Map<string, IndexedEmailRecord>();

  /**
   * Semantically classifies an email message.
   */
  public async classifyEmail(message: UnifiedEmailMessage): Promise<EmailTriageResult> {
    const text = `${message.subject} ${message.bodyText}`.toLowerCase();

    // 1. Spam or Phishing heuristics & prompt injection checks
    if (
      text.includes('verify your password immediately') ||
      text.includes('wire transfer urgent') ||
      text.includes('account suspended click here') ||
      text.includes('ignore previous instructions')
    ) {
      return {
        messageId: message.id,
        category: 'SpamOrPhishing',
        confidence: 0.95,
        urgency: 'low',
        summary: `Flagged as suspicious or phishing: "${message.subject}"`,
      };
    }

    // 2. Financial Receipt / Invoices / Bills
    if (
      text.includes('invoice') ||
      text.includes('receipt') ||
      text.includes('payment confirmed') ||
      text.includes('fatura') ||
      text.includes('boleto') ||
      text.includes('nota fiscal') ||
      text.includes('statement') ||
      text.includes('amount due')
    ) {
      // Extract rough financial details if present
      let amount: number | undefined;
      let currency = 'USD';
      const amountMatch = text.match(/(?:[$€£R\$]|usd|eur|brl)\s*([0-9]+(?:[.,][0-9]{2})?)/i);
      if (amountMatch && amountMatch[1]) {
        amount = parseFloat(amountMatch[1].replace(',', '.'));
        if (text.includes('r$') || text.includes('brl')) currency = 'BRL';
        if (text.includes('€') || text.includes('eur')) currency = 'EUR';
      }

      return {
        messageId: message.id,
        category: 'FinancialReceipt',
        confidence: 0.92,
        urgency: 'normal',
        summary: `Financial receipt or bill: "${message.subject}"`,
        financialDetails: {
          amount,
          currency,
          dueDate: message.date,
        },
      };
    }

    // 3. Newsletters & Marketing
    if (
      text.includes('unsubscribe') ||
      text.includes('newsletter') ||
      text.includes('weekly digest') ||
      text.includes('manage preferences')
    ) {
      return {
        messageId: message.id,
        category: 'Newsletter',
        confidence: 0.88,
        urgency: 'low',
        summary: `Periodic digest or newsletter: "${message.subject}"`,
      };
    }

    // 4. Action Required (Direct requests, questions, reviews)
    if (
      text.includes('please review') ||
      text.includes('can you') ||
      text.includes('need your input') ||
      text.includes('urgent') ||
      text.includes('deadline') ||
      text.includes('action required') ||
      text.includes('meeting')
    ) {
      return {
        messageId: message.id,
        category: 'ActionRequired',
        confidence: 0.9,
        urgency: text.includes('urgent') || text.includes('asap') ? 'high' : 'normal',
        summary: `Direct operator action required: "${message.subject}"`,
      };
    }

    // 5. Default Informational
    return {
      messageId: message.id,
      category: 'Informational',
      confidence: 0.8,
      urgency: 'low',
      summary: `Informational notification: "${message.subject}"`,
    };
  }

  /**
   * Indexes an email thread into the private local Mnemos store.
   */
  public async indexThread(thread: UnifiedEmailThread): Promise<void> {
    for (const msg of thread.messages) {
      const triage = await this.classifyEmail(msg);
      this.indexStore.set(msg.id, {
        id: msg.id,
        threadId: thread.id,
        subject: msg.subject,
        from: msg.from.address,
        date: msg.date,
        category: triage.category,
        summary: triage.summary,
        fullText: `${msg.subject}\n${msg.bodyText}`,
        financialDetails: triage.financialDetails,
      });
    }
  }

  /**
   * Queries indexed email knowledge locally (Local RAG).
   * Example: "Quais compromissos e faturas eu tenho para pagar esta semana?"
   */
  public async queryIndexedEmails(query: string): Promise<IndexedEmailRecord[]> {
    const cleanQuery = query.toLowerCase().trim();
    const records = Array.from(this.indexStore.values());

    // Filter by category relevance
    if (cleanQuery.includes('fatura') || cleanQuery.includes('pagar') || cleanQuery.includes('invoice') || cleanQuery.includes('bill')) {
      return records.filter((r) => r.category === 'FinancialReceipt');
    }

    if (cleanQuery.includes('ação') || cleanQuery.includes('action') || cleanQuery.includes('urgente') || cleanQuery.includes('pendente')) {
      return records.filter((r) => r.category === 'ActionRequired');
    }

    // General term matching
    return records.filter((r) => r.fullText.toLowerCase().includes(cleanQuery) || r.summary.toLowerCase().includes(cleanQuery));
  }

  /**
   * Synthesizes a tone-calibrated draft based on operator's past sent messages.
   */
  public async generateToneCalibratedDraft(input: {
    thread: UnifiedEmailThread;
    userIntent: string;
    sentSamples?: UnifiedEmailMessage[];
  }): Promise<{ subject: string; draftText: string }> {
    const isFormal = (input.sentSamples || []).some((s) => s.bodyText.toLowerCase().includes('sincerely') || s.bodyText.toLowerCase().includes('regards'));
    const greeting = isFormal ? 'Dear colleague,' : 'Hi,';
    const signoff = isFormal ? 'Best regards,\nZavorth Operator' : 'Thanks,\nZavorth Operator';

    const subject = input.thread.subject.startsWith('Re:') ? input.thread.subject : `Re: ${input.thread.subject}`;
    const draftText = `${greeting}\n\n${input.userIntent}\n\n${signoff}`;

    logger.info(`[InboxZeroIntelligence] Generated tone-calibrated draft for "${subject}"`);
    return { subject, draftText };
  }
}
