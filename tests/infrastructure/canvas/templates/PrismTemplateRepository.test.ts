import { PrismTemplateRepository } from '../../../../src/infrastructure/canvas/templates/PrismTemplateRepository.js';
import { CardViewTemplate } from '../../../../src/infrastructure/canvas/templates/CardViewTemplate.js';
import { z } from 'zod';
import type { PrismTemplateDescriptor } from '../../../../src/domain/surface/contracts/TemplateDescriptor.js';

describe('Marco 1: PrismTemplateRepository', () => {
  let repository: PrismTemplateRepository;

  beforeEach(() => {
    repository = new PrismTemplateRepository();
  });

  it('registers all default templates including the new CardViewTemplate', () => {
    expect(repository.hasTemplate('metric-card')).toBe(true);
    expect(repository.hasTemplate('chart-view')).toBe(true);
    expect(repository.hasTemplate('data-table')).toBe(true);
    expect(repository.hasTemplate('interactive-form')).toBe(true);
    expect(repository.hasTemplate('timeline-view')).toBe(true);
    expect(repository.hasTemplate('map-view')).toBe(true);
    expect(repository.hasTemplate('card')).toBe(true);
  });

  it('lists templates by category accurately', () => {
    const cardTemplates = repository.listTemplates('card');
    expect(cardTemplates.some((t) => t.id === 'card')).toBe(true);

    const metricTemplates = repository.listTemplates('metric');
    expect(metricTemplates.some((t) => t.id === 'metric-card')).toBe(true);

    const vizTemplates = repository.listTemplates('visualization');
    expect(vizTemplates.some((t) => t.id === 'chart-view')).toBe(true);
  });

  it('expands card template into structured HTML and CSS', () => {
    const result = repository.expand('card', {
      title: 'Cluster Health Summary',
      props: {
        title: 'Cluster Health Summary',
        description: 'Real-time diagnostic report across nodes',
        badge: 'Operational',
        status: 'success',
        icon: '🛡️',
        content: '<p>All 16 nodes report 0 unhandled exceptions.</p>',
        footer: 'Updated 2 seconds ago',
      },
    });

    expect(result.templateId).toBe('card');
    expect(result.html).toContain('Cluster Health Summary');
    expect(result.html).toContain('Real-time diagnostic report across nodes');
    expect(result.html).toContain('Operational');
    expect(result.html).toContain('🛡️');
    expect(result.html).toContain('All 16 nodes report 0 unhandled exceptions.');
    expect(result.html).toContain('Updated 2 seconds ago');
    expect(result.css).toContain('.prism-card-container');
  });

  it('degrades card template to plain text cleanly', () => {
    const text = repository.degradeToText('card', {
      title: 'Agent Alert',
      description: 'Disk space warning',
      badge: 'Critical',
      content: 'Storage volume at 94% capacity.',
      footer: 'Run compaction now',
    });

    expect(text).toContain('[CARD] Agent Alert');
    expect(text).toContain('Disk space warning');
    expect(text).toContain('[Critical]');
    expect(text).toContain('Storage volume at 94% capacity.');
    expect(text).toContain('-- Run compaction now');
  });

  it('protects core templates from unregistration and allows dynamic mod templates', () => {
    expect(repository.unregister('metric-card')).toBe(false);
    expect(repository.hasTemplate('metric-card')).toBe(true);

    // Register a dynamic template with namespace
    const customTemplate: PrismTemplateDescriptor<{ message: string }> = {
      id: 'mod.custom-widget',
      name: 'Custom Widget',
      description: 'A runtime registered widget',
      category: 'custom',
      schema: z.object({ message: z.string() }),
      supportedChannels: ['web', 'desktop'],
      defaultSize: 'compact',
      promptSignature: '{ message: string }',
      expand: ({ title, props }) => ({
        templateId: 'mod.custom-widget',
        title,
        size: 'compact',
        html: `<div>${props.message}</div>`,
        css: '',
        jsFunctions: '',
        jsExpressions: [],
        externalScripts: [],
        initialHeight: 100,
      }),
      degradeToText: ({ message }) => message,
    };

    repository.register(customTemplate);
    expect(repository.hasTemplate('mod.custom-widget')).toBe(true);

    expect(repository.unregister('mod.custom-widget')).toBe(true);
    expect(repository.hasTemplate('mod.custom-widget')).toBe(false);
  });

  it('generates prompt catalog with token-saving guidance', () => {
    const prompt = repository.generatePromptCatalog();
    expect(prompt).toContain('Universal Morphic Surface (PrismUI) Capabilities');
    expect(prompt).toContain('60-70% Token Savings');
    expect(prompt).toContain('metric-card');
    expect(prompt).toContain('card');
    expect(prompt).toContain('Universal Arbitrary HTML/CSS/JS (Total Freedom)');
  });
});
