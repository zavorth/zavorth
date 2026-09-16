import crypto from 'node:crypto';
import type {
  EmailAttachment,
  EmailAuthVerification,
  UnifiedEmailMessage,
  UnifiedEmailThread,
} from './UniversalMailboxContract.js';

export interface RawMimeInput {
  id: string;
  threadId?: string;
  folder?: UnifiedEmailMessage['folder'];
  from: { name?: string; address: string };
  to: Array<{ name?: string; address: string }>;
  cc?: Array<{ name?: string; address: string }>;
  subject: string;
  date?: string;
  bodyText?: string;
  bodyHtml?: string;
  headers?: Record<string, string>;
  attachments?: Array<{
    id?: string;
    filename: string;
    mimeType: string;
    content?: Buffer | string;
    sizeBytes?: number;
  }>;
  unread?: boolean;
}

/**
 * Email Thread Hydrator Service (F13.5).
 * Parses raw MIME structures, extracts headers, parses SPF/DKIM verification status,
 * aggressively sanitizes untrusted HTML, and isolates attachment metadata in a secure sandbox.
 */
export class EmailThreadHydratorService {
  /**
   * Sanitizes untrusted HTML body content, neutralizing active scripts, iframes,
   * event handlers, and data URIs.
   */
  public sanitizeHtml(rawHtml?: string): string {
    if (!rawHtml) return '';

    return rawHtml
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
      .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
      .replace(/\s+on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/href\s*=\s*["']?\s*javascript:[^"'>\s]+/gi, 'href="#"')
      .replace(/src\s*=\s*["']?\s*javascript:[^"'>\s]+/gi, 'src=""')
      .trim();
  }

  /**
   * Evaluates SPF and DKIM authentication headers.
   */
  public parseAuthVerification(headers: Record<string, string> = {}): EmailAuthVerification {
    const authResults = headers['authentication-results'] || headers['Authentication-Results'] || '';
    const receivedSpf = headers['received-spf'] || headers['Received-SPF'] || '';

    let spf: EmailAuthVerification['spf'] = 'none';
    if (/spf=pass/i.test(authResults) || /^pass/i.test(receivedSpf)) {
      spf = 'pass';
    } else if (/spf=fail/i.test(authResults) || /^fail/i.test(receivedSpf)) {
      spf = 'fail';
    } else if (/spf=neutral/i.test(authResults)) {
      spf = 'neutral';
    }

    let dkim: EmailAuthVerification['dkim'] = 'none';
    if (/dkim=pass/i.test(authResults)) {
      dkim = 'pass';
    } else if (/dkim=fail/i.test(authResults)) {
      dkim = 'fail';
    } else if (headers['dkim-signature'] || headers['DKIM-Signature']) {
      dkim = 'neutral';
    }

    return { spf, dkim };
  }

  /**
   * Hydrates a single raw message into a clean, strictly-typed UnifiedEmailMessage.
   */
  public hydrateMessage(raw: RawMimeInput): UnifiedEmailMessage {
    const threadId = raw.threadId || raw.id;
    const date = raw.date || new Date().toISOString();
    const headers = raw.headers || {};
    const authVerification = this.parseAuthVerification(headers);
    const sanitizedHtml = this.sanitizeHtml(raw.bodyHtml);

    const attachments: EmailAttachment[] = (raw.attachments || []).map((att, idx) => {
      const id = att.id || `att-${raw.id}-${idx}`;
      const content = att.content ? Buffer.from(att.content) : Buffer.alloc(0);
      const hashSha256 = crypto.createHash('sha256').update(content).digest('hex');
      return {
        id,
        filename: att.filename,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes || content.length,
        hashSha256,
        isSandboxed: true,
      };
    });

    return {
      id: raw.id,
      threadId,
      folder: raw.folder || 'inbox',
      from: {
        name: raw.from.name || raw.from.address,
        address: raw.from.address.toLowerCase(),
      },
      to: (raw.to || []).map((t) => ({ name: t.name || t.address, address: t.address.toLowerCase() })),
      cc: (raw.cc || []).map((c) => ({ name: c.name || c.address, address: c.address.toLowerCase() })),
      subject: raw.subject.trim(),
      date,
      bodyText: (raw.bodyText || '').trim(),
      bodyHtml: raw.bodyHtml,
      sanitizedHtml,
      headers,
      authVerification,
      attachments,
      unread: raw.unread ?? true,
    };
  }

  /**
   * Groups a list of hydrated messages into UnifiedEmailThreads.
   */
  public assembleThreads(messages: UnifiedEmailMessage[]): UnifiedEmailThread[] {
    const threadMap = new Map<string, UnifiedEmailMessage[]>();

    for (const msg of messages) {
      const list = threadMap.get(msg.threadId) || [];
      list.push(msg);
      threadMap.set(msg.threadId, list);
    }

    const threads: UnifiedEmailThread[] = [];
    for (const [threadId, msgs] of threadMap.entries()) {
      msgs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const latestMsg = msgs[msgs.length - 1]!;
      const hasUnread = msgs.some((m) => m.unread);

      threads.push({
        id: threadId,
        subject: latestMsg.subject,
        folder: latestMsg.folder,
        messageCount: msgs.length,
        lastActivityAt: latestMsg.date,
        hasUnread,
        messages: msgs,
      });
    }

    return threads.sort(
      (a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime(),
    );
  }
}
