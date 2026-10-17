/**
 * VisualArtifactKindResolver tests — tier-2 LLM kind escalation. Verifies
 * that structural evidence is never overridden, plain prose never escalates,
 * and every proposal failure mode degrades safely to `document` with
 * content-hash caching for in-process determinism.
 */

import { describe, expect, it } from '@jest/globals';
import {
  VisualArtifactKindResolver,
  type VisualArtifactKindClient,
} from '../../../../src/domain/ecosystem/tools/VisualArtifactKindResolver.js';
import type { CanvasNode } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const card = (title: string, body: string): CanvasNode => ({
  id: `card-${Math.abs(title.length)}-${body.length}`,
  type: 'card',
  title,
  body,
});

const METRIC_NODE: CanvasNode = { id: 'm1', type: 'metric', label: 'Latency', value: 42, unit: 'ms' };

/** Prose with 4+ numeric tokens and no structural syntax: ambiguous. */
const NUMERIC_PROSE =
  'Revenue grew by 15 while costs fell by 8 across 3 regions in 2 quarters of the year.';

/** Plain prose with almost no numbers: never ambiguous. */
const PLAIN_PROSE = 'The gateway restarted during the deploy window without user impact.';

/** Stub client that counts calls and replies from a scripted function. */
class StubKindClient implements VisualArtifactKindClient {
  public calls = 0;
  public lastMessages: ReadonlyArray<{ role: string; content: string }> = [];

  public constructor(private readonly reply: () => Promise<{ content: string }>) {}

  public async chat(
    messages: ReadonlyArray<{ role: 'system' | 'user'; content: string }>,
  ): Promise<{ content: string }> {
    this.calls += 1;
    this.lastMessages = messages;
    return this.reply();
  }
}

describe('VisualArtifactKindResolver — structural tier is authoritative', () => {
  it('returns the structural verdict without calling the client', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table","confidence":0.9}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    const verdict = await resolver.resolveKind({ title: 'Weekly', nodes: [METRIC_NODE] });
    expect(verdict).toBe('chart');
    expect(client.calls).toBe(0);
  });

  it('never escalates plain prose (no ambiguity, no call)', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table","confidence":0.9}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    const verdict = await resolver.resolveKind({ title: 'Incident', nodes: [card('Body', PLAIN_PROSE)] });
    expect(verdict).toBe('document');
    expect(client.calls).toBe(0);
  });
});

describe('VisualArtifactKindResolver — tier-2 proposal acceptance', () => {
  it('accepts a schema-valid, confident proposal for an ambiguous payload', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table","confidence":0.9}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    const verdict = await resolver.resolveKind({ title: 'Summary', nodes: [card('Rows', NUMERIC_PROSE)] });
    expect(verdict).toBe('table');
    expect(client.calls).toBe(1);
    expect(client.lastMessages[0]?.role).toBe('system');
    expect(client.lastMessages[1]?.content).toContain('Summary');
  });

  it('accepts a proposal wrapped in prose (tolerant JSON extraction)', async () => {
    const client = new StubKindClient(async () => ({
      content: 'Sure! {"kind":"chart","confidence":0.85} — hope this helps.',
    }));
    const resolver = new VisualArtifactKindResolver({ client });
    const verdict = await resolver.resolveKind({ title: 'Summary', nodes: [card('Rows', NUMERIC_PROSE)] });
    expect(verdict).toBe('chart');
  });
});

describe('VisualArtifactKindResolver — every failure mode degrades to document', () => {
  const ambiguousInput = { title: 'Summary', nodes: [card('Rows', NUMERIC_PROSE)] as CanvasNode[] };

  it('rejects a low-confidence proposal', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table","confidence":0.4}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });

  it('rejects an unparseable proposal', async () => {
    const client = new StubKindClient(async () => ({ content: 'I am not sure at all.' }));
    const resolver = new VisualArtifactKindResolver({ client });
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });

  it('rejects a kind outside the governed enum', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"spreadsheet","confidence":0.99}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });

  it('rejects a proposal missing the confidence field', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table"}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });

  it('degrades to document when the client throws', async () => {
    const client = new StubKindClient(async () => {
      throw new Error('provider outage');
    });
    const resolver = new VisualArtifactKindResolver({ client });
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });

  it('never escalates when no client is configured', async () => {
    const resolver = new VisualArtifactKindResolver();
    expect(await resolver.resolveKind(ambiguousInput)).toBe('document');
  });
});

describe('VisualArtifactKindResolver — determinism through the verdict cache', () => {
  it('caches the verdict: the same input calls the client only once', async () => {
    const client = new StubKindClient(async () => ({ content: '{"kind":"table","confidence":0.9}' }));
    const resolver = new VisualArtifactKindResolver({ client });
    const input = { title: 'Summary', nodes: [card('Rows', NUMERIC_PROSE)] as CanvasNode[] };
    expect(await resolver.resolveKind(input)).toBe('table');
    expect(await resolver.resolveKind(input)).toBe('table');
    expect(client.calls).toBe(1);
  });
});
