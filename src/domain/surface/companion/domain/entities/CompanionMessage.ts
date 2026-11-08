import crypto from 'crypto';
import { CompanionAttachment } from './CompanionAttachment.js';

export type CompanionMessageRole = 'user' | 'assistant';

export interface CompanionMessageProperties {
  readonly id: string;
  readonly role: CompanionMessageRole;
  readonly content: string;
  readonly attachments?: readonly CompanionAttachment[];
  readonly createdAt: string;
}

/**
 * Domain entity representing an individual conversational turn within a companion session.
 */
export class CompanionMessage {
  public readonly id: string;
  public readonly role: CompanionMessageRole;
  public readonly content: string;
  public readonly attachments: readonly CompanionAttachment[];
  public readonly createdAt: string;

  constructor(properties: CompanionMessageProperties) {
    if (!properties.id || !properties.id.trim()) {
      throw new Error('Message id must not be empty.');
    }
    this.id = properties.id;
    this.role = properties.role;
    this.content = properties.content;
    this.attachments = properties.attachments ? Object.freeze([...properties.attachments]) : Object.freeze([]);
    this.createdAt = properties.createdAt || new Date().toISOString();

    Object.freeze(this);
  }

  public static createUserMessage(content: string, attachments: readonly CompanionAttachment[] = []): CompanionMessage {
    return new CompanionMessage({
      id: crypto.randomUUID(),
      role: 'user',
      content,
      attachments,
      createdAt: new Date().toISOString(),
    });
  }

  public static createAssistantMessage(content: string): CompanionMessage {
    return new CompanionMessage({
      id: crypto.randomUUID(),
      role: 'assistant',
      content,
      createdAt: new Date().toISOString(),
    });
  }
}
