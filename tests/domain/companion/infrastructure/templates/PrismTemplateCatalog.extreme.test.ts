import { describe, expect, test, beforeEach } from '@jest/globals';
import { PrismTemplateCatalog } from '../../../../../src/domain/companion/infrastructure/templates/PrismTemplateCatalog.js';
import type { PrismTemplateDescriptor } from '../../../../../src/domain/companion/contracts/IPrismTemplateRepository.js';

const VALID_PROPS: Record<string, unknown> = {
  'metric-card': { items: [{ label: 'CPU', value: '84%' }] },
  'chart-view': { type: 'bar', labels: ['jan'], datasets: [{ label: 'load', data: [1] }] },
  'data-table': { columns: [{ key: 'k', label: 'K' }], rows: [{ k: 'v' }] },
  'interactive-form': { fields: [{ name: 'f', label: 'F' }] },
  'timeline-view': { steps: [{ title: 'step one' }] },
  'map-view': { pins: [{ lat: 10, lng: 20, label: 'pin' }] },
};

describe('PrismTemplateCatalog — extremes and security', () => {
  let catalog: PrismTemplateCatalog;

  beforeEach(() => {
    PrismTemplateCatalog.resetInstance();
    catalog = new PrismTemplateCatalog();
  });

  test('constructor and getInstance share a single instance; resetInstance breaks it', () => {
    expect(new PrismTemplateCatalog()).toBe(catalog);
    expect(PrismTemplateCatalog.getInstance()).toBe(catalog);

    PrismTemplateCatalog.resetInstance();
    const fresh = new PrismTemplateCatalog();
    expect(fresh).not.toBe(catalog);
    expect(PrismTemplateCatalog.getInstance()).toBe(fresh);
  });

  test('every registered template expands with its minimal valid props', () => {
    for (const template of catalog.listTemplates()) {
      const props = VALID_PROPS[template.id];
      if (!props) throw new Error(`missing fixture for ${template.id}`);
      const result = catalog.expand(template.id, { title: `T ${template.id}`, props });
      expect(result.templateId).toBe(template.id);
      expect(result.html.length).toBeGreaterThan(50);
      expect(result.initialHeight).toBeGreaterThan(0);
    }
  });

  test('size mapping drives initialHeight: compact 180, expanded 520, unknown 320', () => {
    const compact = catalog.expand('metric-card', { size: 'compact', props: VALID_PROPS['metric-card'] });
    const expanded = catalog.expand('metric-card', { size: 'expanded', props: VALID_PROPS['metric-card'] });
    const fallback = catalog.expand('metric-card', { size: 'md' as never, props: VALID_PROPS['metric-card'] });
    expect(compact.initialHeight).toBe(180);
    expect(expanded.initialHeight).toBe(520);
    expect(fallback.initialHeight).toBe(320);
  });

  test('invalid props throw a descriptive expansion error with issue paths', () => {
    expect(() => catalog.expand('metric-card', { props: { items: [] } })).toThrow(/items/);
    expect(() => catalog.expand('chart-view', { props: { type: 'bar', labels: [], datasets: [] } })).toThrow(/labels/);
    expect(() => catalog.expand('data-table', { props: { columns: [{ key: 'k', label: 'K' }], rows: [] } })).toThrow(/rows/);
  });

  test('unknown template error lists the available ids', () => {
    expect(() => catalog.expand('chart-view-2', { props: {} })).toThrow(/metric-card.*chart-view|chart-view.*metric-card/s);
  });

  test('degradeToText: unknown template falls back to the title', () => {
    expect(catalog.degradeToText('nope', {}, 'Fallback')).toBe('Fallback');
    expect(catalog.degradeToText('nope', {})).toBe('[nope]');
  });

  test('degradeToText output is plain text: no HTML tags leak into text channels', () => {
    const text = catalog.degradeToText('metric-card', VALID_PROPS['metric-card'], 'CPU');
    expect(text).toContain('CPU: 84%');
    expect(text).not.toMatch(/<\s*(div|span|script|img)[\s>]/);
  });

  test('degradeToText catches a throwing template and returns the title fallback', () => {
    const broken: PrismTemplateDescriptor = {
      id: 'broken-template',
      name: 'Broken',
      description: 'always throws',
      category: 'custom',
      schema: { safeParse: () => ({ success: true, data: {} }) } as never,
      supportedChannels: ['cli'],
      defaultSize: 'compact',
      promptSignature: 'broken',
      expand: () => {
        throw new Error('boom');
      },
      degradeToText: () => {
        throw new Error('degrade boom');
      },
    };
    catalog.register(broken);
    expect(catalog.degradeToText('broken-template', {}, 'Safe Title')).toBe('Safe Title');
  });

  test('generatePromptCatalog lists every template with its signature and channels', () => {
    const prompt = catalog.generatePromptCatalog();
    for (const template of catalog.listTemplates()) {
      expect(prompt).toContain(`\`${template.id}\``);
      expect(prompt).toContain(template.promptSignature);
      expect(prompt).toContain(template.supportedChannels.join(', '));
    }
  });

  test('XSS: metric-card label with event handlers is escaped in HTML', () => {
    const result = catalog.expand('metric-card', {
      title: 'Safe',
      props: { items: [{ label: '<img src=x onerror=alert(1)>', value: '1' }] },
    });
    expect(result.html).not.toContain('<img src=x');
    expect(result.html).toContain('&lt;img');
  });

  test('XSS: metric-card title with a script tag is escaped in the header', () => {
    const result = catalog.expand('metric-card', {
      title: '<script>alert(1)</script>',
      props: VALID_PROPS['metric-card'],
    });
    expect(result.html).not.toContain('<script');
    expect(result.html).toContain('&lt;script&gt;');
  });

  test('XSS: data-table cell with quotes cannot break out of the td attribute context', () => {
    const result = catalog.expand('data-table', {
      title: 'Safe',
      props: { columns: [{ key: 'k', label: 'K' }], rows: [{ k: '"><script>alert(1)</script>' }] },
    });
    expect(result.html).not.toContain('"><script>');
    expect(result.html).toContain('&quot;&gt;&lt;script&gt;');
  });

  test('XSS: interactive-form slider string value cannot break out of the value attribute', () => {
    const result = catalog.expand('interactive-form', {
      title: 'Safe',
      props: { fields: [{ name: 's', label: 'S', type: 'slider', value: '"><script>alert(1)</script>' }] },
    });
    // Attribute breakout would require value=" followed by "> (double quote). The JSON copy
    // of the value inside <script> is inert (safeJsonScript neutralizes </script).
    expect(result.html).not.toContain('value=""><script>');
    expect(result.html).toContain('value="\u0026quot;\u0026gt;\u0026lt;script\u0026gt;');
  });

  test('XSS: chart-view label containing a closing script tag cannot add a second script close', () => {
    const result = catalog.expand('chart-view', {
      title: 'Safe',
      props: { type: 'bar', labels: ['</script><script>alert(1)</script>'], datasets: [{ label: 'd', data: [1] }] },
    });
    // Exactly one legitimate </script> close — the attacker payload must be neutralized.
    const closes = result.html.match(/<\/script>/g) ?? [];
    expect(closes.length).toBe(1);
    expect(result.html).toContain('<\\/script');
  });

  test('XSS: map-view pin label is rendered via textContent at runtime, never via attacker-controlled HTML', () => {
    const result = catalog.expand('map-view', {
      title: 'Safe',
      props: { pins: [{ lat: 1, lng: 2, label: '<b>bold</b>' }] },
    });
    expect(result.html).not.toMatch(/innerHTML[^;]*pin\.label/);
    expect(result.html).toContain('pinLabel.textContent = pin.label');
  });
});
