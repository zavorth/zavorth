import { DeclarativePrismTemplate } from '../../../../../src/domain/surface/infrastructure/templates/DeclarativeTemplateFactory.js';
import type { PrismTemplateDeclaration } from '../../../../../src/domain/surface/application/contracts/PrismTemplateDeclarationContract.js';

const declaration: PrismTemplateDeclaration = {
  id: 'highlight-panel',
  name: 'Highlight Panel',
  description: 'A titled panel with a metric and a list of highlights.',
  category: 'metric',
  supportedChannels: ['web', 'cli', 'telegram'],
  defaultSize: 'compact',
  fields: [
    { key: 'headline', label: 'Headline', type: 'string', required: true },
    { key: 'score', label: 'Score', type: 'number', required: false, default: 0 },
    {
      key: 'highlights',
      label: 'Highlights',
      type: 'string',
      list: true,
      required: false,
    },
  ],
  bodyHtml: '<div class="panel"><h3>{{headline}}</h3><p>{{score}}</p><ul>{{#each highlights}}<li>{{highlights}}</li>{{/each}}</ul></div>',
  css: '.panel { padding: 12px; }',
};

describe('DeclarativePrismTemplate', () => {
  const template = new DeclarativePrismTemplate(declaration, 'mod.demo.highlight-panel');

  it('compiles the declaration into a descriptor with the namespaced id', () => {
    expect(template.id).toBe('mod.demo.highlight-panel');
    expect(template.name).toBe('Highlight Panel');
    expect(template.supportedChannels).toContain('cli');
    expect(template.promptSignature).toContain('headline');
  });

  it('expands props into escaped html with repeated list blocks', () => {
    const result = template.expand({
      title: 'Panel',
      props: {
        headline: '<script>alert(1)</script>',
        score: 7,
        highlights: ['<b>one</b>', 'two'],
      },
    });

    expect(result.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(result.html).not.toContain('<script>alert(1)</script>');
    expect(result.html).toContain('<li>&lt;b&gt;one&lt;/b&gt;</li>');
    expect(result.html).toContain('<li>two</li>');
    expect(result.css).toContain('.panel');
  });

  it('applies defaults and rejects missing required fields', () => {
    const withDefault = template.expand({ title: 'Panel', props: { headline: 'Hi' } });
    expect(withDefault.html).toContain('<p>0</p>');

    expect(() => template.expand({ title: 'Panel', props: {} })).toThrow();
  });

  it('degrades to a text representation for non-visual surfaces', () => {
    const text = template.degradeToText(
      { headline: 'Score', score: 9, highlights: ['a', 'b', 'c'] },
      'Panel',
    );

    expect(text).toContain('[Highlight Panel] Panel');
    expect(text).toContain('- Headline: Score');
    expect(text).toContain('- Highlights: 3 item(s)');
  });

  it('keeps unsubstituted placeholders when a field is absent from scope', () => {
    const partial = new DeclarativePrismTemplate(
      {
        ...declaration,
        fields: [{ key: 'headline', label: 'Headline', type: 'string', required: true }],
        bodyHtml: '<div>{{headline}} {{missing}}</div>',
      },
      'mod.demo.partial',
    );

    const result = partial.expand({ title: 'Panel', props: { headline: 'Hi' } });

    expect(result.html).toContain('Hi');
    expect(result.html).toContain('{{missing}}');
  });

  it('stamps the motion token as data on the root element when declared', () => {
    const moving = new DeclarativePrismTemplate(
      { ...declaration, motion: 'reveal-stagger' },
      'mod.demo.moving',
    );

    const result = moving.expand({
      title: 'Panel',
      props: { headline: 'Hi', score: 1, highlights: [] },
    });

    expect(result.html).toContain('data-motion="reveal-stagger"');
    expect(result.html.startsWith('<div')).toBe(true);
  });

  it('adds no motion attribute by default', () => {
    const result = template.expand({
      title: 'Panel',
      props: { headline: 'Hi', score: 1, highlights: [] },
    });

    expect(result.html).not.toContain('data-motion');
  });
});
