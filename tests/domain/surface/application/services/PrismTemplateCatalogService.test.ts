import { describe, expect, it } from '@jest/globals';
import {
  PrismTemplateCatalogService,
  ListTemplatesTool,
} from '../../../../../src/domain/surface/application/services/PrismTemplateCatalogService.js';

describe('PrismTemplateCatalogService', () => {
  const service = PrismTemplateCatalogService.getInstance();

  it('lists macro-templates from the catalog', () => {
    const templates = service.getTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(6);

    const ids = templates.map((t) => t.id);
    expect(ids).toContain('metric-card');
    expect(ids).toContain('chart-view');
    expect(ids).toContain('data-table');
    expect(ids).toContain('interactive-form');
    expect(ids).toContain('timeline-view');
    expect(ids).toContain('map-view');
  });

  it('filters templates by category', () => {
    const metricTemplates = service.getTemplates('metric');
    expect(metricTemplates.every((t) => t.category === 'metric')).toBe(true);
    expect(metricTemplates.some((t) => t.id === 'metric-card')).toBe(true);
  });

  it('provides structured API response for /api/v2/prism/templates', () => {
    const apiResponse = service.getApiTemplates();
    expect(apiResponse.total).toBeGreaterThanOrEqual(6);
    expect(apiResponse.templates.length).toBe(apiResponse.total);

    const first = apiResponse.templates[0];
    expect(first.id).toBeDefined();
    expect(first.name).toBeDefined();
    expect(first.category).toBeDefined();
    expect(first.supportedChannels).toBeDefined();
    expect(first.promptSignature).toBeDefined();
  });

  it('creates and executes ListTemplatesTool (zavorth_list_templates)', async () => {
    const tool = service.createListTemplatesTool();
    expect(tool.name).toBe('zavorth_list_templates');

    const result = await tool.execute();
    expect(result.success).toBe(true);
    const data = result.data as { total: number; templates: unknown[] };
    expect(data.total).toBeGreaterThanOrEqual(6);
    expect(data.templates.length).toBe(data.total);

    const filteredResult = await tool.execute({ category: 'tabular' });
    expect(filteredResult.success).toBe(true);
    const filteredData = filteredResult.data as { total: number; templates: any[] };
    expect(filteredData.templates.every((t) => t.category === 'tabular')).toBe(true);
  });

  it('exports valid ToolDefinition schema', () => {
    const definitions = service.getToolDefinitions();
    expect(definitions.length).toBe(1);
    expect(definitions[0].name).toBe('zavorth_list_templates');
    expect(definitions[0].parameters.type).toBe('object');
  });
});
