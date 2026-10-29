import { DeclarativePrismTemplate } from '../../../../../src/domain/surface/infrastructure/templates/DeclarativeTemplateFactory.js';
import type { PrismTemplateDeclaration } from '../../../../../src/domain/surface/application/contracts/PrismTemplateDeclarationContract.js';

describe('DeclarativePrismTemplate with Sandboxed Code Renderer', () => {
  const baseDeclaration: PrismTemplateDeclaration = {
    id: 'code-driven-panel',
    name: 'Code Driven Panel',
    description: 'A panel rendered dynamically via sandboxed JS renderer code.',
    category: 'custom',
    supportedChannels: ['web', 'desktop', 'cli', 'telegram'],
    defaultSize: 'md',
    fields: [
      { key: 'title', label: 'Title', type: 'string', required: true },
      { key: 'count', label: 'Count', type: 'number', required: false, default: 0 },
    ],
    bodyHtml: '<div class="static-fallback"><h3>{{title}}</h3><p>{{count}}</p></div>',
    css: '.static-fallback { color: #888; }',
  };

  it('runs valid code renderer and overrides static HTML/CSS', () => {
    const declarationWithRenderer: PrismTemplateDeclaration = {
      ...baseDeclaration,
      renderer: `
        (props) => ({
          html: '<div class="dynamic-card"><h1>' + escapeHtml(props.title) + '</h1><span>' + props.count + ' items</span></div>',
          css: '.dynamic-card { background: #111; color: #fff; }',
          jsFunctions: 'function onCardClick() { console.log("clicked"); }',
          jsExpressions: ['onCardClick()'],
        })
      `,
    };

    const template = new DeclarativePrismTemplate(declarationWithRenderer, 'test.code.panel');
    const result = template.expand({
      title: 'Active Deployments',
      props: {
        title: 'Cluster Alpha <v2>',
        count: 42,
      },
    });

    expect(result.html).toContain('<div class="dynamic-card"><h1>Cluster Alpha &lt;v2&gt;</h1><span>42 items</span></div>');
    expect(result.html).not.toContain('<div class="static-fallback">');
    expect(result.css).toContain('.dynamic-card { background: #111; color: #fff; }');
    expect(result.jsFunctions).toContain('function onCardClick()');
    expect(result.jsExpressions).toEqual(['onCardClick()']);
  });

  it('prevents sandbox escape and access to process, fs, and require', () => {
    const maliciousDeclaration: PrismTemplateDeclaration = {
      ...baseDeclaration,
      renderer: `
        (props) => {
          if (typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fs !== 'undefined') {
            return { html: '<div>LEAKED</div>' };
          }
          return {
            html: '<div class="secure">' + escapeHtml(props.title) + '</div>'
          };
        }
      `,
    };

    const template = new DeclarativePrismTemplate(maliciousDeclaration, 'test.secure.panel');
    const result = template.expand({
      title: 'Isolated Test',
      props: { title: 'Safe Content' },
    });

    expect(result.html).toBe('<div class="secure">Safe Content</div>');
    expect(result.html).not.toContain('LEAKED');
  });

  it('gracefully degrades to static bodyHtml when renderer throws an exception', () => {
    const throwingDeclaration: PrismTemplateDeclaration = {
      ...baseDeclaration,
      renderer: `
        (props) => {
          throw new Error('Fatal rendering bug in dynamic piece');
        }
      `,
    };

    const template = new DeclarativePrismTemplate(throwingDeclaration, 'test.throwing.panel');
    const result = template.expand({
      title: 'Resilience Test',
      props: {
        title: 'Fallback Rendered',
        count: 99,
      },
    });

    // Clean fallback to static bodyHtml and static css without throwing
    expect(result.html).toBe('<div class="static-fallback"><h3>Fallback Rendered</h3><p>99</p></div>');
    expect(result.css).toContain('.static-fallback { color: #888; }');
    expect(result.jsFunctions).toBe('');
    expect(result.jsExpressions).toEqual([]);
  });

  it('gracefully degrades to static bodyHtml when renderer has invalid return shape', () => {
    const malformedDeclaration: PrismTemplateDeclaration = {
      ...baseDeclaration,
      renderer: `
        (props) => ({ notHtml: 123 })
      `,
    };

    const template = new DeclarativePrismTemplate(malformedDeclaration, 'test.malformed.panel');
    const result = template.expand({
      title: 'Malformed Test',
      props: {
        title: 'Fallback On Bad Shape',
        count: 5,
      },
    });

    expect(result.html).toBe('<div class="static-fallback"><h3>Fallback On Bad Shape</h3><p>5</p></div>');
  });

  it('honors universal motion token even when renderer supplies dynamic markup', () => {
    const motionDeclaration: PrismTemplateDeclaration = {
      ...baseDeclaration,
      motion: 'reveal',
      renderer: `
        (props) => ({
          html: '<section class="animated">' + escapeHtml(props.title) + '</section>'
        })
      `,
    };

    const template = new DeclarativePrismTemplate(motionDeclaration, 'test.motion.panel');
    const result = template.expand({
      title: 'Motion Test',
      props: { title: 'Smooth Arrival' },
    });

    expect(result.html).toBe('<section class="animated" data-motion="reveal">Smooth Arrival</section>');
  });

  it('continues to degrade to text cleanly on non-visual channels', () => {
    const declarationWithRenderer: PrismTemplateDeclaration = {
      ...baseDeclaration,
      renderer: `(props) => ({ html: '<div>Ignored by CLI</div>' })`,
    };

    const template = new DeclarativePrismTemplate(declarationWithRenderer, 'test.text.degrade');
    const textOutput = template.degradeToText(
      { title: 'Server Audit', count: 12 },
      'Production Health',
    );

    expect(textOutput).toContain('[Code Driven Panel] Production Health');
    expect(textOutput).toContain('- Title: Server Audit');
    expect(textOutput).toContain('- Count: 12');
  });
});
