import { createHash, randomUUID } from 'node:crypto';
import type {
  EmailAddress,
  EmailAttachment,
} from '../UniversalMailboxContract.js';
import { logger } from '../../../../../../logger.js';

export interface ParsedMimeResult {
  headers: Record<string, string>;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  subject: string;
  date: string;
  messageId: string;
  inReplyTo?: string;
  references?: string;
  bodyText: string;
  bodyHtml?: string;
  attachments: EmailAttachment[];
}

/**
 * Robust, pure TypeScript MIME codec adhering to RFC 2045, RFC 2046, RFC 2047,
 * and RFC 5322 standards. Handles multipart boundaries, transfer encodings,
 * encoded words, dot-stuffing, and attachment extraction.
 */
export class MimeCodec {
  /**
   * Decodes RFC 2047 MIME encoded words (=?charset?encoding?encoded_text?=).
   */
  public static decodeHeaderValue(val: string): string {
    if (!val || !val.includes('=?')) {
      return val;
    }

    const regex = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g;
    return val.replace(regex, (_match, charset, encoding, text) => {
      const upperEnc = String(encoding).toUpperCase();
      const lowerCharset = String(charset).toLowerCase();

      try {
        if (upperEnc === 'B') {
          const buf = Buffer.from(text, 'base64');
          return MimeCodec.decodeBufferToCharset(buf, lowerCharset);
        } else if (upperEnc === 'Q') {
          const replaced = text.replace(/_/g, ' ');
          const buf = MimeCodec.decodeQuotedPrintableToBuffer(replaced);
          return MimeCodec.decodeBufferToCharset(buf, lowerCharset);
        }
      } catch {
        return text;
      }
      return text;
    });
  }

  /**
   * Unfolds folded RFC 5322 header lines.
   */
  public static unfoldHeaders(rawHeaders: string): string {
    return rawHeaders.replace(/\r?\n[ \t]+/g, ' ');
  }

  /**
   * Parses raw header text into a key-value dictionary with lowercase keys.
   */
  public static parseHeaders(rawHeaders: string): Record<string, string> {
    const unfolded = MimeCodec.unfoldHeaders(rawHeaders);
    const lines = unfolded.split(/\r?\n/);
    const headers: Record<string, string> = {};

    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex <= 0) {
        continue;
      }
      const key = line.slice(0, colonIndex).trim().toLowerCase();
      const value = line.slice(colonIndex + 1).trim();
      const decoded = MimeCodec.decodeHeaderValue(value);
      headers[key] = headers[key] ? `${headers[key]}, ${decoded}` : decoded;
    }

    return headers;
  }

  /**
   * Parses single or multiple email addresses from header string.
   */
  public static parseAddressList(raw: string): EmailAddress[] {
    if (!raw || !raw.trim()) {
      return [];
    }

    const results: EmailAddress[] = [];
    const parts = MimeCodec.splitAddressHeader(raw);

    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;

      const angleMatch = trimmed.match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>$/);
      if (angleMatch) {
        const name = (angleMatch[1] || '').trim();
        const address = angleMatch[2].trim().toLowerCase();
        results.push({ name: name || address, address });
        continue;
      }

      const bareMatch = trimmed.match(/^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/);
      if (bareMatch) {
        results.push({ name: bareMatch[1].toLowerCase(), address: bareMatch[1].toLowerCase() });
        continue;
      }

      results.push({ name: trimmed, address: trimmed.toLowerCase() });
    }

    return results;
  }

  private static splitAddressHeader(header: string): string[] {
    const addresses: string[] = [];
    let current = '';
    let inQuotes = false;
    let inAngle = false;

    for (let i = 0; i < header.length; i++) {
      const char = header[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === '<') {
        inAngle = true;
      } else if (char === '>') {
        inAngle = false;
      } else if (char === ',' && !inQuotes && !inAngle) {
        addresses.push(current.trim());
        current = '';
        continue;
      }
      current += char;
    }

    if (current.trim()) {
      addresses.push(current.trim());
    }

    return addresses;
  }

  /**
   * Decodes Quoted-Printable transfer encoding into a binary Buffer.
   */
  public static decodeQuotedPrintableToBuffer(input: string): Buffer {
    const unsoft = input.replace(/=\r?\n/g, '');
    const bytes: number[] = [];

    for (let i = 0; i < unsoft.length; i++) {
      if (unsoft[i] === '=' && i + 2 < unsoft.length) {
        const hex = unsoft.slice(i + 1, i + 3);
        if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
          bytes.push(parseInt(hex, 16));
          i += 2;
          continue;
        }
      }
      bytes.push(unsoft.charCodeAt(i));
    }

    return Buffer.from(bytes);
  }

  /**
   * Decodes a buffer using specified charset or fallback to UTF-8.
   */
  public static decodeBufferToCharset(buf: Buffer, charset = 'utf-8'): string {
    const lower = charset.toLowerCase();
    if (lower === 'iso-8859-1' || lower === 'latin1' || lower === 'windows-1252') {
      return buf.toString('latin1');
    } else if (lower === 'ascii' || lower === 'us-ascii') {
      return buf.toString('ascii');
    }
    return buf.toString('utf8');
  }

  /**
   * Extracts boundary parameter from Content-Type header.
   */
  public static extractBoundary(contentType?: string): string | null {
    if (!contentType) return null;
    const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
    return match ? match[1] || match[2] : null;
  }

  /**
   * Extracts parameter from a header field (e.g. filename="doc.pdf").
   */
  public static extractParam(header?: string, paramName = 'filename'): string | null {
    if (!header) return null;
    const regex = new RegExp(`${paramName}=(?:"([^"]+)"|([^;\\s]+))`, 'i');
    const match = header.match(regex);
    return match ? match[1] || match[2] : null;
  }

  /**
   * Parses full raw RFC 5322 MIME message into structured payload.
   */
  public static parseRawMessage(raw: string): ParsedMimeResult {
    let rawHeaders = '';
    let rawBody = '';

    const headerSplit = raw.indexOf('\r\n\r\n');
    if (headerSplit !== -1) {
      rawHeaders = raw.slice(0, headerSplit);
      rawBody = raw.slice(headerSplit + 4);
    } else {
      const unixSplit = raw.indexOf('\n\n');
      if (unixSplit !== -1) {
        rawHeaders = raw.slice(0, unixSplit);
        rawBody = raw.slice(unixSplit + 2);
      } else {
        rawHeaders = raw;
      }
    }

    const headers = MimeCodec.parseHeaders(rawHeaders);

    const fromList = MimeCodec.parseAddressList(headers['from'] || '');
    const from = fromList[0] || { name: 'unknown', address: 'unknown@example.com' };
    const to = MimeCodec.parseAddressList(headers['to'] || '');
    const cc = MimeCodec.parseAddressList(headers['cc'] || '');
    const bcc = MimeCodec.parseAddressList(headers['bcc'] || '');
    const subject = headers['subject'] || '(No Subject)';

    let date = new Date().toISOString();
    if (headers['date']) {
      try {
        const parsed = new Date(headers['date']);
        if (!isNaN(parsed.getTime())) {
          date = parsed.toISOString();
        }
      } catch (error) { logger.debug('Fallback to ISO timestamp', error); }
    }

    const rawMsgId = headers['message-id'] || '';
    const msgIdMatch = rawMsgId.match(/<([^>]+)>/) || rawMsgId.match(/([^\s]+)/);
    const messageId = msgIdMatch ? msgIdMatch[1] : `mime-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const rawInReplyTo = headers['in-reply-to'] || '';
    const inReplyToMatch = rawInReplyTo.match(/<([^>]+)>/) || rawInReplyTo.match(/([^\s]+)/);
    const inReplyTo = inReplyToMatch ? inReplyToMatch[1] : undefined;
    const references = headers['references'];

    const contentType = headers['content-type'] || 'text/plain';
    const encoding = headers['content-transfer-encoding'] || '7bit';

    const attachments: EmailAttachment[] = [];
    let bodyText = '';
    let bodyHtml: string | undefined;

    const parsePart = (partContentType: string, partEncoding: string, partHeaders: Record<string, string>, partContent: string) => {
      const boundary = MimeCodec.extractBoundary(partContentType);
      const isMultipart = partContentType.toLowerCase().startsWith('multipart/') && Boolean(boundary);

      if (isMultipart && boundary) {
        const delimiter = `--${boundary}`;
        const parts = partContent.split(delimiter);

        for (let i = 1; i < parts.length; i++) {
          const sub = parts[i];
          if (sub.trim().startsWith('--')) {
            break;
          }
          let subHeadersStr = '';
          let subBodyStr = '';
          const subSplit = sub.indexOf('\r\n\r\n');
          if (subSplit !== -1) {
            subHeadersStr = sub.slice(0, subSplit);
            subBodyStr = sub.slice(subSplit + 4);
          } else {
            const unixSub = sub.indexOf('\n\n');
            if (unixSub !== -1) {
              subHeadersStr = sub.slice(0, unixSub);
              subBodyStr = sub.slice(unixSub + 2);
            } else {
              subBodyStr = sub;
            }
          }

          const subHeaders = MimeCodec.parseHeaders(subHeadersStr);
          const subType = subHeaders['content-type'] || 'text/plain';
          const subEnc = subHeaders['content-transfer-encoding'] || '7bit';
          parsePart(subType, subEnc, subHeaders, subBodyStr);
        }
        return;
      }

      // Check if attachment
      const disposition = partHeaders['content-disposition'] || '';
      const filename = MimeCodec.extractParam(disposition, 'filename') || MimeCodec.extractParam(partContentType, 'name');
      const isAttachment = disposition.toLowerCase().includes('attachment') || Boolean(filename);

      let decodedBuffer: Buffer;
      const lowerEnc = partEncoding.toLowerCase().trim();
      if (lowerEnc === 'base64') {
        const sanitized = partContent.replace(/[\r\n\s]+/g, '');
        decodedBuffer = Buffer.from(sanitized, 'base64');
      } else if (lowerEnc === 'quoted-printable') {
        decodedBuffer = MimeCodec.decodeQuotedPrintableToBuffer(partContent);
      } else {
        decodedBuffer = Buffer.from(partContent, 'utf8');
      }

      if (isAttachment && filename) {
        const hashSha256 = createHash('sha256').update(decodedBuffer).digest('hex');
        attachments.push({
          id: `att-${randomUUID().slice(0, 8)}`,
          filename,
          mimeType: partContentType.split(';')[0].trim().toLowerCase() || 'application/octet-stream',
          sizeBytes: decodedBuffer.length,
          hashSha256,
          isSandboxed: true,
        });
        return;
      }

      // Plain or HTML body
      const charsetMatch = partContentType.match(/charset=(?:"([^"]+)"|([^;\s]+))/i);
      const charset = charsetMatch ? charsetMatch[1] || charsetMatch[2] : 'utf-8';
      const textDecoded = MimeCodec.decodeBufferToCharset(decodedBuffer, charset).trim();

      if (partContentType.toLowerCase().includes('text/html')) {
        bodyHtml = bodyHtml ? `${bodyHtml}\n${textDecoded}` : textDecoded;
      } else {
        bodyText = bodyText ? `${bodyText}\n${textDecoded}` : textDecoded;
      }
    };

    parsePart(contentType, encoding, headers, rawBody);

    return {
      headers,
      from,
      to,
      cc,
      bcc,
      subject,
      date,
      messageId,
      inReplyTo,
      references,
      bodyText,
      bodyHtml,
      attachments,
    };
  }

  /**
   * Applies SMTP dot-stuffing (RFC 5321 Section 4.5.2).
   * Any line beginning with a dot has a second dot added.
   */
  public static dotStuff(content: string): string {
    return content.replace(/(^|\r?\n)\./g, '$1..');
  }

  /**
   * Generates a fully compliant RFC 5322 MIME envelope for SMTP submission.
   */
  public static buildMimeEnvelope(params: {
    from: string;
    to: string[];
    cc?: string[];
    subject: string;
    bodyText: string;
    bodyHtml?: string;
    messageId: string;
    inReplyToMessageId?: string;
    host: string;
  }): string {
    const { from, to, cc, subject, bodyText, bodyHtml, messageId, inReplyToMessageId, host } = params;
    const boundary = `----=_Part_${randomUUID().replace(/-/g, '')}`;
    const dateStr = new Date().toUTCString();

    const headers: string[] = [
      `From: <${from}>`,
      `To: ${to.map((addr) => `<${addr}>`).join(', ')}`,
    ];

    if (cc && cc.length > 0) {
      headers.push(`Cc: ${cc.map((addr) => `<${addr}>`).join(', ')}`);
    }

    headers.push(`Subject: ${subject}`);
    headers.push(`Date: ${dateStr}`);
    headers.push(`Message-ID: <${messageId}@${host}>`);

    if (inReplyToMessageId) {
      headers.push(`In-Reply-To: <${inReplyToMessageId}>`);
      headers.push(`References: <${inReplyToMessageId}>`);
    }

    headers.push('MIME-Version: 1.0');

    if (bodyHtml) {
      headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
      const body = [
        headers.join('\r\n'),
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 8bit',
        '',
        bodyText,
        '',
        `--${boundary}`,
        'Content-Type: text/html; charset=utf-8',
        'Content-Transfer-Encoding: 8bit',
        '',
        bodyHtml,
        '',
        `--${boundary}--`,
        '',
      ].join('\r\n');
      return MimeCodec.dotStuff(body);
    }

    headers.push('Content-Type: text/plain; charset=utf-8; format=flowed');
    headers.push('Content-Transfer-Encoding: 8bit');

    const body = [
      headers.join('\r\n'),
      '',
      bodyText,
      '',
    ].join('\r\n');

    return MimeCodec.dotStuff(body);
  }
}
