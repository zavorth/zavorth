import { describe, expect, it } from '@jest/globals';
import {
  compileHtmlToSlideDeck,
  exportSlideDeckToPrintHtml,
  exportSlidePageToPptxXml,
} from '../../src/domain/studio/application/SlideDeckCompilerService.js';

describe('Etapa 3 — Native Editable Slide Deck Compiler & PPTX/PDF Exporters', () => {
  it('compiles semantic HTML sections into 1920x1080 native editable slide elements', () => {
    const html = `
      <section>
        <h1>Zavorth Q4 Overview</h1>
        <p>Unified local-first AI workspace for teams.</p>
      </section>
      <section>
        <h2>Key Milestones</h2>
        <ul>
          <li>Prompt cache savings up to 42%</li>
          <li>Multi-machine federated rooms</li>
        </ul>
      </section>
    `;

    const deck = compileHtmlToSlideDeck(html, 'Q4 Deck', 'deck-q4');
    expect(deck.width).toBe(1920);
    expect(deck.height).toBe(1080);
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0]?.elements[0]?.kind).toBe('heading');
    expect(deck.slides[0]?.elements[0]?.text).toBe('Zavorth Q4 Overview');
    expect(deck.slides[1]?.elements[1]?.kind).toBe('bullets');
    expect(deck.slides[1]?.elements[1]?.items).toHaveLength(2);

    const printHtml = exportSlideDeckToPrintHtml(deck);
    expect(printHtml).toContain('@page { size: 16in 9in; margin: 0; }');
    expect(printHtml).toContain('Zavorth Q4 Overview');

    const pptxXml = exportSlidePageToPptxXml(deck.slides[0]!);
    expect(pptxXml).toContain('<p:sld');
    expect(pptxXml).toContain('<a:t>Zavorth Q4 Overview</a:t>');
  });
});
