import { afterEach, describe, expect, it } from 'vitest';
import {
  buildAnnotateEvidence,
  buildAnnotatePrompt,
  hashAnnotateAnnotations,
  packageAnnotatePin,
  peekAnnotateEvidenceForSession,
  prepareAnnotateSend,
  queueAnnotatePins,
  resetAnnotateEvidence,
  toAnnotateEvidenceWire,
} from '../src/core/workspace/annotateEvidence.js';
import type { AnnotatePin } from '../src/core/workspace/previewOverlayStore.js';

afterEach(() => {
  resetAnnotateEvidence();
});

function elementPin(overrides: Partial<AnnotatePin> = {}): AnnotatePin {
  return {
    id: 'pin-1',
    number: 1,
    note: 'Make the CTA primary',
    kind: 'element',
    pageUrl: 'http://localhost:3000/pricing',
    identity: {
      compact: 'button.cta "Start free"',
      selector: 'main > button.cta',
      tagName: 'BUTTON',
      elementText: 'Start free',
      htmlSnippet: '<button class="cta">Start free</button>',
      computedStyles: {
        color: 'rgb(255, 255, 255)',
        'background-color': 'rgb(17, 24, 39)',
      },
    },
    ...overrides,
  };
}

function areaPin(overrides: Partial<AnnotatePin> = {}): AnnotatePin {
  return {
    id: 'pin-area',
    number: 2,
    note: 'Too much empty space here',
    kind: 'area',
    rect: { x: 10, y: 20, width: 320, height: 180 },
    pageUrl: 'http://localhost:3000/pricing',
    ...overrides,
  };
}

describe('annotation hash', () => {
  it('is a stable FNV-1a over the packed comments', () => {
    expect(hashAnnotateAnnotations(['abc'])).toBe('fnv1a-1a47e90b');
    expect(hashAnnotateAnnotations(['abc'])).toBe(hashAnnotateAnnotations(['abc']));
  });

  it('changes when the reviewed set changes', () => {
    const base = [packageAnnotatePin(elementPin()).prompt];
    const edited = [packageAnnotatePin(elementPin({ note: 'Use the brand color' })).prompt];
    expect(hashAnnotateAnnotations(edited)).not.toBe(hashAnnotateAnnotations(base));
  });
});

describe('packaging', () => {
  it('names an element target from its compact identity and target line', () => {
    const packaged = packageAnnotatePin(elementPin());
    expect(packaged.item).toEqual({
      number: 1,
      kind: 'element',
      identity: 'button.cta "Start free"',
      note: 'Make the CTA primary',
    });
    expect(packaged.prompt).toContain('Target: button.cta "Start free"');
    expect(packaged.prompt).toContain('Selector: main > button.cta');
    expect(packaged.prompt).toContain(
      'Styles: color: rgb(255, 255, 255); background-color: rgb(17, 24, 39)',
    );
  });

  it('falls back to selector + text when no compact identity exists', () => {
    const packaged = packageAnnotatePin(
      elementPin({ identity: { selector: '#hero', elementText: 'Ship faster' } }),
    );
    expect(packaged.item.kind).toBe('element');
    expect(packaged.item.identity).toBe('#hero · Ship faster');
  });

  it('describes an area by its real rect and keeps it distinct from an element', () => {
    const packaged = packageAnnotatePin(areaPin());
    expect(packaged.item.kind).toBe('area');
    expect(packaged.item.identity).toBe('area on the page (320×180px)');
    expect(packaged.prompt).toContain('Note: Too much empty space here');
  });
});

describe('prompt block', () => {
  it('speaks in one focused request for one or many spots', () => {
    const one = buildAnnotatePrompt([packageAnnotatePin(elementPin())], 'http://x/pricing');
    expect(one.split('\n')[0]).toBe(
      'I annotated one spot on http://x/pricing. Address it and keep the change focused.',
    );

    const many = buildAnnotatePrompt(
      [packageAnnotatePin(elementPin()), packageAnnotatePin(areaPin())],
      null,
    );
    expect(many.split('\n')[0]).toBe(
      'I annotated 2 spots. Address them and keep the change focused.',
    );
    expect(buildAnnotatePrompt([], 'http://x')).toBe('');
  });
});

describe('evidence record', () => {
  it('returns null when there is nothing to prove', () => {
    expect(buildAnnotateEvidence([], 'session-1', 'http://x')).toBeNull();
  });

  it('binds the set to the session/page and marks runtime ownership', () => {
    const evidence = buildAnnotateEvidence(
      [elementPin(), areaPin()],
      ' session-1 ',
      ' http://localhost:3000/pricing ',
    );
    expect(evidence).not.toBeNull();
    expect(evidence?.sessionId).toBe('session-1');
    expect(evidence?.pageUrl).toBe('http://localhost:3000/pricing');
    expect(evidence?.pinCount).toBe(2);
    expect(evidence?.items.map((item) => item.number)).toEqual([1, 2]);
    expect(evidence?.annotationsHash).toMatch(/^fnv1a-[0-9a-f]{8}$/);
    expect(evidence?.durability).toBe('runtime-proof-ledger');
    expect(evidence?.prompt.startsWith('I annotated 2 spots')).toBe(true);
  });

  it('strips the packed prompt and local durability from the wire shape', () => {
    const evidence = buildAnnotateEvidence([elementPin()], 'session-1', 'http://x');
    expect(evidence).not.toBeNull();
    const wire = toAnnotateEvidenceWire(evidence!);
    expect(wire).not.toHaveProperty('prompt');
    expect(wire).not.toHaveProperty('durability');
    expect(wire.items).toEqual(evidence?.items);
    expect(wire.annotationsHash).toBe(evidence?.annotationsHash);
  });
});

describe('one-shot queue', () => {
  it('merges repeated attachments in the same session and dedupes by pin id', () => {
    queueAnnotatePins([elementPin()], 'session-a');
    const merged = queueAnnotatePins(
      [elementPin({ id: 'pin-2', number: 2, note: 'Second note' })],
      'session-a',
    );
    expect(merged?.evidence.pinCount).toBe(2);

    queueAnnotatePins([elementPin({ note: 'Updated note' })], 'session-a');
    const pending = peekAnnotateEvidenceForSession('session-a');
    expect(pending?.evidence.pinCount).toBe(2);
    expect(pending?.evidence.items[0]?.note).toBe('Updated note');
  });

  it('never carries one session evidence into another session or a draft', () => {
    queueAnnotatePins([elementPin()], 'session-a');
    expect(peekAnnotateEvidenceForSession('session-b')).toBeNull();
    expect(peekAnnotateEvidenceForSession(null)).toBeNull();

    queueAnnotatePins([areaPin()], 'session-b');
    expect(peekAnnotateEvidenceForSession('session-a')).toBeNull();
    expect(peekAnnotateEvidenceForSession('session-b')?.evidence.pinCount).toBe(1);
  });

  it('lets unbound evidence ride the first send that names a session', () => {
    queueAnnotatePins([elementPin()], null);
    expect(peekAnnotateEvidenceForSession('session-a')?.evidence.pinCount).toBe(1);
  });

  it('keeps the last page URL the pins were attached from', () => {
    const pending = queueAnnotatePins(
      [
        elementPin({ pageUrl: 'http://localhost:3000/pricing' }),
        areaPin({ pageUrl: 'http://localhost:3000/checkout' }),
      ],
      'session-a',
    );
    expect(pending?.evidence.pageUrl).toBe('http://localhost:3000/checkout');
  });
});

describe('send envelope', () => {
  it('prepends the packed block without mutating the caller text', () => {
    queueAnnotatePins([elementPin()], 'session-a');
    const envelope = prepareAnnotateSend('session-a', 'Please fix this');
    expect(envelope.content.startsWith('I annotated one spot')).toBe(true);
    expect(envelope.content.endsWith('\n\nPlease fix this')).toBe(true);
    expect(envelope.evidence?.pinCount).toBe(1);
    expect(envelope.evidence).not.toHaveProperty('prompt');
  });

  it('survives a failed send and clears only the envelope the gateway accepted', () => {
    queueAnnotatePins([elementPin()], 'session-a');
    const first = prepareAnnotateSend('session-a', 'First try');
    expect(peekAnnotateEvidenceForSession('session-a')).not.toBeNull();

    // A newer attach between attempt and acceptance owns the next send; the
    // stale commit must not drop it.
    queueAnnotatePins([areaPin()], 'session-a');
    first.commit();
    expect(peekAnnotateEvidenceForSession('session-a')).not.toBeNull();

    const second = prepareAnnotateSend('session-a', 'Second try');
    second.commit();
    expect(peekAnnotateEvidenceForSession('session-a')).toBeNull();
  });

  it('is a pass-through when nothing is pending', () => {
    const envelope = prepareAnnotateSend('session-a', 'plain text');
    expect(envelope.content).toBe('plain text');
    expect(envelope.evidence).toBeNull();
    expect(() => envelope.commit()).not.toThrow();
  });
});
