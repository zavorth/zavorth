/**
 * The design export contract - the registry and the request semantics.
 *
 * These tests prove the plug-in seam: registering a renderer makes a format
 * exist, duplicates and malformed ids are refused with both names in the
 * error, an unknown format is a failure that lists what is available, and a
 * request with no content is never rendered as an empty success.
 */

import { describe, expect, it } from '@jest/globals';
import {
  DESIGN_EXPORT_FORMAT_PDF,
  DesignExportRendererRegistry,
  designExportFileStem,
  designExportFormatIdSchema,
  extractDesignExportLines,
  paginateDesignExportLines,
  type DesignExportRenderer,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignExportContract.js';

function rendererFor(format: string): DesignExportRenderer {
  return {
    format,
    label: `Renderer for ${format}`,
    description: 'A test renderer.',
    render: async () => {
      throw new Error('not implemented in fixtures');
    },
  };
}

describe('the design export renderer registry', () => {
  it('registers, resolves and lists in registration order', () => {
    const registry = new DesignExportRendererRegistry();
    const pdf = rendererFor(DESIGN_EXPORT_FORMAT_PDF);
    const deck = rendererFor('pptx');
    registry.register(pdf);
    registry.register(deck);

    expect(registry.resolve('pdf')).toEqual({ ok: true, renderer: pdf });
    expect(registry.list()).toEqual([pdf, deck]);
    expect(registry.supports('pptx')).toBe(true);
  });

  it('refuses a duplicate format naming both renderers', () => {
    const registry = new DesignExportRendererRegistry();
    registry.register(rendererFor('pdf'));
    expect(() => registry.register(rendererFor('pdf'))).toThrow(
      /already registered by "Renderer for pdf"/,
    );
  });

  it('refuses a malformed format id with the schema message', () => {
    const registry = new DesignExportRendererRegistry();
    expect(() => registry.register(rendererFor('Not A Slug'))).toThrow(/lowercase slug/);
    expect(designExportFormatIdSchema.safeParse('PDF').success).toBe(false);
    expect(designExportFormatIdSchema.safeParse('google-slides').success).toBe(true);
  });

  it('resolves an unknown format as a named failure listing the available ones', () => {
    const registry = new DesignExportRendererRegistry();
    registry.register(rendererFor('pdf'));

    const resolution = registry.resolve('sparkol');
    expect(resolution.ok).toBe(false);
    if (!resolution.ok) {
      expect(resolution.issues[0]).toContain('No design export renderer is registered for "sparkol"');
      expect(resolution.issues[0]).toContain('Registered formats: pdf');
    }
  });

  it('makes a format disappear when unregistered', () => {
    const registry = new DesignExportRendererRegistry();
    registry.register(rendererFor('pdf'));
    expect(registry.unregister('pdf')).toBe(true);
    expect(registry.supports('pdf')).toBe(false);
    expect(registry.unregister('pdf')).toBe(false);
  });
});

describe('the design export request semantics', () => {
  it('walks card, metric, flow, ticker and container nodes in order', () => {
    const extraction = extractDesignExportLines({
      format: 'pdf',
      title: 'Launch Plan',
      author: 'Ops',
      nodes: [
        { id: 'n1', type: 'card', title: 'The pitch', body: 'Ship the export chain.' },
        { id: 'n2', type: 'metric', label: 'Coverage', value: 96, unit: '%' },
        { id: 'n3', type: 'flow', title: 'Rollout', steps: [{ label: 'Canary' }, { label: 'GA', status: 'done' }] },
        { id: 'n4', type: 'ticker', items: [{ label: 'A', value: '1' }, { label: 'B', value: '2' }] },
        {
          id: 'n5',
          type: 'container',
          layout: 'grid',
          children: [{ id: 'n5a', type: 'card', title: 'Inner', body: 'Nested' }],
        },
      ],
    });

    expect(extraction.ok).toBe(true);
    if (extraction.ok) {
      expect(extraction.lines).toContain('LAUNCH PLAN');
      expect(extraction.lines).toContain('Author: Ops');
      expect(extraction.lines).toContain('[CARD] The pitch');
      expect(extraction.lines).toContain('[METRIC] Coverage: 96 % ');
      expect(extraction.lines).toContain('[FLOW] Rollout');
      expect(extraction.lines).toContain('  2. GA (done)');
      expect(extraction.lines).toContain('[TICKER] A: 1 | B: 2');
      expect(extraction.lines).toContain('--- Container (grid) ---');
      expect(extraction.lines).toContain('[CARD] Inner');
    }
  });

  it('appends the markdown text after the nodes', () => {
    const extraction = extractDesignExportLines({
      format: 'pdf',
      title: 'Doc',
      markdownText: 'first line\n\nsecond line\n',
    });
    expect(extraction.ok).toBe(true);
    if (extraction.ok) {
      expect(extraction.lines).toEqual(expect.arrayContaining(['DOC', 'first line', 'second line']));
    }
  });

  it('refuses a request with no content instead of rendering emptiness', () => {
    const extraction = extractDesignExportLines({ format: 'pdf', title: '' });
    expect(extraction.ok).toBe(false);
    if (!extraction.ok) {
      expect(extraction.issues[0]).toContain('no content to render');
    }
  });

  it('paginates at the shared page size with the trailing page kept', () => {
    const fortyLines = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`);
    const pages = paginateDesignExportLines(fortyLines);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(38);
    expect(pages[1]).toEqual(['line 39', 'line 40']);
    expect(paginateDesignExportLines([])).toEqual([[]]);
  });

  it('sanitizes titles into filesystem-safe file stems', () => {
    expect(designExportFileStem('Launch Plan: Q3!')).toBe('launch_plan_q3_');
    expect(designExportFileStem('')).toBe('document');
  });
});
