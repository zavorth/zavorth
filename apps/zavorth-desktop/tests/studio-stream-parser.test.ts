import { describe, expect, it } from 'vitest';
import { buildIframeLiveStreamHostHtml } from '@zavorth/ui';
import { extractCompletedStreamBlocks } from '../src/core/studio/StudioStreamHtmlParser';

describe('Studio live stream HTML parser & blank-canvas Swarm host', () => {
  it('extracts completed styles and sibling sections incrementally without emitting unclosed tags', () => {
    const chunk1 = '<!DOCTYPE html><html><head><style>.card{border-radius:12px;}</style></head><body><main class="shell"><header class="top"><h1>Pulse</h1></header><section class="hero"><h2>Halfway';
    const r1 = extractCompletedStreamBlocks(chunk1);
    expect(r1.stylesCss).toContain('.card{border-radius:12px;}');
    expect(r1.blocksHtml).toHaveLength(1);
    expect(r1.blocksHtml[0]).toContain('<header class="top"><h1>Pulse</h1></header>');
    expect(r1.blocksHtml[0]).not.toContain('Halfway');

    const chunk2 = `${chunk1} done</h2></section><section class="grid"><article class="kpi">42</article></section></main></body></html>`;
    const r2 = extractCompletedStreamBlocks(chunk2);
    expect(r2.blocksHtml.length).toBeGreaterThanOrEqual(1);
    expect(r2.blocksHtml.join('')).toContain('Halfway done');
    expect(r2.blocksHtml.join('')).toContain('class="kpi"');
  });

  it('builds a blank-canvas live stream host with hidden-before-draw wireframe CSS, auto-flip, 2-stage reveal, diff, token paint, and inspect mode', () => {
    const html = buildIframeLiveStreamHostHtml([
      { id: 'a1', name: 'Layout', role: 'grid', color: '#6366f1', categories: ['layout'] },
    ]);
    expect(html).toContain('id="zv-stream-root"');
    expect(html).toContain('opacity: 0 !important');
    expect(html).toContain('visibility: hidden !important');
    expect(html).toContain('flip-left');
    expect(html).toContain('flip-up');
    expect(html).toContain('inferSemanticLabel');
    expect(html).toContain('zv-swarm-bar-grow');
    expect(html).toContain('zavorth:swarm:stream');
    expect(html).toContain('zavorth:swarm:diff');
    expect(html).toContain('zavorth:swarm:tokens');
    expect(html).toContain('zavorth:swarm:inspect-mode');
    expect(html).toContain('zavorth:swarm:telemetry');
    expect(html).toContain('clipPath');
    const scriptMatch = html.match(/<script data-zv-swarm-runtime="true">([\s\S]*?)<\/script>/);
    expect(scriptMatch?.[1]).toBeTruthy();
    expect(() => new Function(scriptMatch![1])).not.toThrow();
  });
});
