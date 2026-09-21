export interface EmailAddress {
  name: string;
  address: string;
}

export interface EmailAttachment {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  hashSha256: string;
  isSandboxed: boolean;
}

export interface EmailAuthVerification {
  spf: 'pass' | 'fail' | 'neutral' | 'none';
  dkim: 'pass' | 'fail' | 'neutral' | 'none';
  dmarc?: 'pass' | 'fail' | 'none';
}

export type EmailFolder = 'inbox' | 'sent' | 'drafts' | 'archive' | 'spam' | 'trash';

export interface UnifiedEmailMessage {
  id: string;
  threadId: string;
  folder: EmailFolder;
  from: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc?: EmailAddress[];
  subject: string;
  date: string;
  bodyText: string;
  bodyHtml?: string;
  sanitizedHtml?: string;
  headers: Record<string, string>;
  authVerification: EmailAuthVerification;
  attachments: EmailAttachment[];
  unread: boolean;
}

export interface UnifiedEmailThread {
  id: string;
  subject: string;
  folder: EmailFolder;
  messageCount: number;
  lastActivityAt: string;
  hasUnread: boolean;
  messages: UnifiedEmailMessage[];
}

export interface SendEmailInput {
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  inReplyToMessageId?: string;
}

export interface UniversalMailboxAdapter {
  readonly providerId: string;
  fetchThreads(folder?: EmailFolder, limit?: number): Promise<UnifiedEmailThread[]>;
  fetchThreadById(threadId: string): Promise<UnifiedEmailThread | null>;
  sendEmail(input: SendEmailInput): Promise<{ messageId: string; threadId?: string }>;
  markAsRead(threadId: string): Promise<boolean>;
}
