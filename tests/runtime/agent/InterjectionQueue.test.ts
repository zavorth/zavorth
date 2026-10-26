import { describe, it, expect, beforeEach } from '@jest/globals';
import {
  InterjectionQueue,
  STEERING_ENVELOPE_VERSION,
  type VersionedInterjectionEnvelope,
  formatSteeringEnvelopeToMessage,
} from '../../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';


describe('InterjectionQueue (Mid-Turn Live Steering)', () => {
  beforeEach(() => {
    InterjectionQueue.clear();
  });

  it('should enqueue, peek, and dequeue live operator directives', () => {
    expect(InterjectionQueue.hasPending()).toBe(false);

    InterjectionQueue.enqueue('Focus on authentication tests first');
    InterjectionQueue.enqueue('Change HTTP port to 3000');

    expect(InterjectionQueue.hasPending()).toBe(true);
    expect(InterjectionQueue.peekAll().length).toBe(2);

    const items = InterjectionQueue.dequeueAll();
    expect(items.length).toBe(2);
    expect(items[0].text).toBe('Focus on authentication tests first');
    expect(items[1].text).toBe('Change HTTP port to 3000');
    expect(InterjectionQueue.hasPending()).toBe(false);
  });

  it('should format dequeued interjections into a structured user steering message', () => {
    InterjectionQueue.enqueue('Prioritize TypeScript strict mode');
    InterjectionQueue.enqueue('Avoid external cloud dependencies');

    const dequeued = InterjectionQueue.dequeueAll();
    const message = InterjectionQueue.formatAsMessage(dequeued);

    expect(message).not.toBeNull();
    expect(message?.role).toBe('user');
    expect(message?.content).toContain('<operator_steering_note>');
    expect(message?.content).toContain('Prioritize TypeScript strict mode');
    expect(message?.content).toContain('Avoid external cloud dependencies');
  });

  it('should return null when formatting an empty list', () => {
    const message = InterjectionQueue.formatAsMessage([]);
    expect(message).toBeNull();
  });

  it('should handle versioned steering envelopes with STEERING_ENVELOPE_VERSION', () => {
    expect(STEERING_ENVELOPE_VERSION).toBe('2026-09-14.steering-v1');

    const envelope: VersionedInterjectionEnvelope = {
      version: STEERING_ENVELOPE_VERSION,
      sourceApprovalId: 'appr-12345',
      sourceSurface: 'telegram',
      directives: [
        'Use port 8080 instead',
        'Enable verbose debug logs',
      ],
      timestamp: '2026-09-14T02:00:00.000Z',
    };

    const formatted = formatSteeringEnvelopeToMessage(envelope);
    expect(formatted.role).toBe('user');
    expect(formatted.content).toContain(
      '<operator_steering_note version="2026-09-14.steering-v1" source="telegram" approval="appr-12345">',
    );
    expect(formatted.content).toContain('- Use port 8080 instead');
    expect(formatted.content).toContain('- Enable verbose debug logs');
    expect(formatted.content).toContain('</operator_steering_note>');

    const enqueued = InterjectionQueue.enqueueEnvelope(envelope);
    expect(enqueued.length).toBe(2);
    expect(enqueued[0].text).toBe('Use port 8080 instead');
    expect(enqueued[0].source).toBe('telegram');
    expect(enqueued[0].envelope).toEqual(envelope);
    expect(InterjectionQueue.hasPending()).toBe(true);

    const dequeued = InterjectionQueue.dequeueAll();
    expect(dequeued.length).toBe(2);
    expect(InterjectionQueue.hasPending()).toBe(false);
  });

  describe('Non-blaming steering skips (F17.3)', () => {
    it('records skipped notes with polite non-blaming notices when runs conclude', () => {
      InterjectionQueue.clearSkipped();
      const item = InterjectionQueue.enqueue('Refactor cache layer', 'desktop-composer');
      const skipped = InterjectionQueue.recordSkipped(item, 'run_concluded');

      expect(skipped.reason).toBe('run_concluded');
      expect(skipped.politeNotice).toBe(
        'Steering note deferred cleanly: run concluded before directive application.',
      );
      expect(InterjectionQueue.getSkipped()).toHaveLength(1);
      expect(InterjectionQueue.getSkipped()[0].item.text).toBe('Refactor cache layer');
    });

    it('records clean deduplication notices without blaming the operator', () => {
      InterjectionQueue.clearSkipped();
      const item = InterjectionQueue.enqueue('Pause on warning', 'cli');
      const skipped = InterjectionQueue.recordSkipped(item, 'deduplicated');

      expect(skipped.reason).toBe('deduplicated');
      expect(skipped.politeNotice).toBe(
        'Steering note deferred cleanly: an identical directive is already queued for processing.',
      );
      expect(InterjectionQueue.getSkipped()).toHaveLength(1);
    });
  });
});

