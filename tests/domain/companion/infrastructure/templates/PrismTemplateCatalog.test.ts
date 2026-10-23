import { describe, expect, test } from '@jest/globals';
import { PrismTemplateCatalog } from '../../../../../src/domain/companion/infrastructure/templates/PrismTemplateCatalog.js';

describe('PrismTemplateCatalog', () => {
  let catalog: PrismTemplateCatalog;

  test('lists all 6 registered templates', () => {
    catalog = new PrismTemplateCatalog();
    const ids = catalog.listTemplates().map((t) => t.id);
    expect(ids).toContain('metric-card');
    expect(ids).toContain('chart-view');
    expect(ids).toContain('data-table');
    expect(ids).toContain('interactive-form');
    expect(ids).toContain('timeline-view');
    expect(ids).toContain('map-view');
  });

  test('expands metric-card with valid props', () => {
    const result = catalog.expand('metric-card', {
      title: 'CPU Monitor',
      size: 'compact',
      props: { items: [{ label: 'CPU', value: '84.2%' }] },
    });
    expect(result.templateId).toBe('metric-card');
    expect(result.html).toContain('CPU Monitor');
    expect(result.initialHeight).toBe(180);
  });

  test('throws on unknown template', () => {
    expect(() => catalog.expand('nonexistent', { props: {} })).toThrow(/Unknown template/);
  });
});
