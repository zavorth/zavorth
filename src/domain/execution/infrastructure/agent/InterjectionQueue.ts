/**
 * Mid-Turn Interjection & Steering Queue.
 * Allows queueing asynchronous operator hints and directives during active execution loops
 * and injecting them into the next model step without breaking in-flight tool progress.
 */

import type { ChatMessage } from '../../../providers/infrastructure/adapters/LLMAdapterContract.js';

export const STEERING_ENVELOPE_VERSION = '2026-09-14.steering-v1' as const;

export interface VersionedInterjectionEnvelope {
  version: typeof STEERING_ENVELOPE_VERSION;
  sourceApprovalId: string;
  sourceSurface: string;
  directives: string[];
  timestamp: string;
}

export function formatSteeringEnvelopeToMessage(
  envelope: VersionedInterjectionEnvelope,
): ChatMessage {
  const directives = envelope.directives.map((d) => `- ${d}`).join('\n');
  return {
    role: 'user',
    content: `<operator_steering_note version="${envelope.version}" source="${envelope.sourceSurface}" approval="${envelope.sourceApprovalId}">\n${directives}\n</operator_steering_note>`,
  };
}

export interface InterjectionItem {
  id: string;
  text: string;
  source: string;
  timestamp: string;
  envelope?: VersionedInterjectionEnvelope;
}

export class InterjectionQueue {
  private static queue: InterjectionItem[] = [];

  static enqueue(text: string, source = 'operator-cli'): InterjectionItem {
    const trimmed = text.trim();
    const existing = this.queue.find((item) => item.text.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      const skippedItem: InterjectionItem = {
        id: `steer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        source,
        timestamp: new Date().toISOString(),
      };
      this.recordSkipped(skippedItem, 'deduplicated');
      return skippedItem;
    }

    const item: InterjectionItem = {
      id: `steer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      source,
      timestamp: new Date().toISOString(),
    };
    this.queue.push(item);
    return item;
  }

  static enqueueEnvelope(envelope: VersionedInterjectionEnvelope): InterjectionItem[] {
    const created: InterjectionItem[] = [];
    for (const directive of envelope.directives) {
      const trimmed = directive.trim();
      if (!trimmed) continue;
      const existing = this.queue.find((item) => item.text.toLowerCase() === trimmed.toLowerCase());
      const item: InterjectionItem = {
        id: `steer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        source: envelope.sourceSurface,
        timestamp: envelope.timestamp || new Date().toISOString(),
        envelope,
      };
      if (existing) {
        this.recordSkipped(item, 'deduplicated');
      } else {
        this.queue.push(item);
        created.push(item);
      }
    }
    return created;
  }

  static hasPending(): boolean {
    return this.queue.length > 0;
  }

  static peekAll(): InterjectionItem[] {
    return [...this.queue];
  }

  static dequeueAll(): InterjectionItem[] {
    const items = [...this.queue];
    this.queue = [];
    return items;
  }

  static clear(): void {
    this.queue = [];
  }

  /**
   * Formats pending interjections into a canonical user steering message.
   */
  static formatAsMessage(items: InterjectionItem[]): ChatMessage | null {
    if (items.length === 0) return null;

    const directives = items.map((it) => `- ${it.text}`).join('\n');
    const content = `<operator_steering_note>\nThe operator provided live directives while tools were executing:\n${directives}\n\nIncorporate these directives into your current step.\n</operator_steering_note>`;

    return {
      role: 'user',
      content,
    };
  }

  private static skipped: SkippedInterjectionRecord[] = [];

  /**
   * Records a steering note that was deferred or skipped without blaming the message or operator.
   */
  static recordSkipped(item: InterjectionItem, reason = 'run_concluded'): SkippedInterjectionRecord {
    const politeNotice =
      reason === 'deduplicated'
        ? 'Steering note deferred cleanly: an identical directive is already queued for processing.'
        : 'Steering note deferred cleanly: run concluded before directive application.';
    const record: SkippedInterjectionRecord = {
      item,
      reason,
      politeNotice,
      timestamp: new Date().toISOString(),
    };
    this.skipped.push(record);
    return record;
  }

  static getSkipped(): SkippedInterjectionRecord[] {
    return [...this.skipped];
  }

  static clearSkipped(): void {
    this.skipped = [];
  }
}

export interface SkippedInterjectionRecord {
  item: InterjectionItem;
  reason: string;
  politeNotice: string;
  timestamp: string;
}

