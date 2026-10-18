import { PrismTemplateCatalog } from '../../../../../src/domain/surface/infrastructure/templates/PrismTemplateCatalog.js';
import { ShowWidgetTool } from '../../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';
import type { AgentRunRuntimeEventBus } from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ServiceRegistry } from '../../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../src/bootstrap/ServiceTokens.js';

describe('PrismTemplateCatalog & Macro-Templates (Marco 1)', () => {
  let catalog: PrismTemplateCatalog;

  beforeEach(() => {
    catalog = new PrismTemplateCatalog();
  });

  describe('Catalog Registry & Metadata', () => {
    it('registers all 6 default templates on instantiation', () => {
      expect(catalog.hasTemplate('metric-card')).toBe(true);
      expect(catalog.hasTemplate('chart-view')).toBe(true);
      expect(catalog.hasTemplate('data-table')).toBe(true);
      expect(catalog.hasTemplate('interactive-form')).toBe(true);
      expect(catalog.hasTemplate('timeline-view')).toBe(true);
      expect(catalog.hasTemplate('map-view')).toBe(true);
    });

    it('lists templates by category accurately', () => {
      const metricTemplates = catalog.listTemplates('metric');
      expect(metricTemplates.map((t) => t.id)).toContain('metric-card');

      const vizTemplates = catalog.listTemplates('visualization');
      expect(vizTemplates.map((t) => t.id)).toContain('chart-view');

      const tabularTemplates = catalog.listTemplates('tabular');
      expect(tabularTemplates.map((t) => t.id)).toContain('data-table');

      const interactiveTemplates = catalog.listTemplates('interactive');
      expect(interactiveTemplates.map((t) => t.id)).toContain('interactive-form');

      const temporalTemplates = catalog.listTemplates('temporal');
      expect(temporalTemplates.map((t) => t.id)).toContain('timeline-view');

      const geoTemplates = catalog.listTemplates('geo');
      expect(geoTemplates.map((t) => t.id)).toContain('map-view');
    });

    it('generates a comprehensive prompt catalog with signatures and descriptions', () => {
      const promptDoc = catalog.generatePromptCatalog();
      expect(promptDoc).toContain('Available PrismUI Macro-Templates');
      expect(promptDoc).toContain('metric-card');
      expect(promptDoc).toContain('chart-view');
      expect(promptDoc).toContain('data-table');
      expect(promptDoc).toContain('interactive-form');
      expect(promptDoc).toContain('timeline-view');
      expect(promptDoc).toContain('map-view');
      expect(promptDoc).toContain('save 90%+ tokens');
    });
  });

  describe('Individual Template Expansion & AST Safety', () => {
    it('expands metric-card with trend and badge correctly', () => {
      const result = catalog.expand('metric-card', {
        title: 'CPU Usage',
        props: {
          label: 'CPU Usage',
          value: '84.2%',
          trend: '+4.1% vs 1h ago',
          trendDirection: 'up',
          badge: 'High Load',
          status: 'warning',
          subtitle: 'Cluster Node Alpha',
        },
      });

      expect(result.templateId).toBe('metric-card');
      expect(result.html).toContain('84.2%');
      expect(result.html).toContain('+4.1% vs 1h ago');
      expect(result.html).toContain('High Load');
      expect(result.html).toContain('Cluster Node Alpha');
      expect(result.initialHeight).toBeGreaterThan(100);

      const degraded = catalog.degradeToText('metric-card', {
        label: 'CPU Usage',
        value: '84.2%',
        trend: '+4.1%',
        badge: 'High Load',
      });
      expect(degraded).toContain('[METRIC] CPU Usage: 84.2% (+4.1%) [High Load]');
    });

    it('expands chart-view with valid canvas rendering script', () => {
      const result = catalog.expand('chart-view', {
        title: 'Network I/O',
        props: {
          chartType: 'bar',
          labels: ['00:00', '04:00', '08:00', '12:00', '16:00'],
          datasets: [
            { label: 'Inbound MB/s', data: [120, 85, 230, 450, 310] },
            { label: 'Outbound MB/s', data: [80, 60, 190, 380, 260] },
          ],
          subtitle: '24-hour ingress/egress metrics',
        },
      });

      expect(result.templateId).toBe('chart-view');
      expect(result.html).toContain('prismCanvas');
      expect(result.jsFunctions).toContain('initPrismChart');
      expect(result.jsExpressions.length).toBeGreaterThan(0);
      expect(result.jsExpressions[0]).toContain('initPrismChart(');

      const degraded = catalog.degradeToText('chart-view', {
        chartType: 'bar',
        labels: ['00:00', '12:00'],
        datasets: [{ label: 'Inbound', data: [100, 200] }],
      }, 'Network I/O');
      expect(degraded).toContain('[CHART: BAR] Network I/O');
      expect(degraded).toContain('Inbound: [00:00: 100, 12:00: 200]');
    });

    it('expands data-table with search, sort, and pagination logic', () => {
      const result = catalog.expand('data-table', {
        title: 'Active Agents',
        props: {
          columns: [
            { key: 'id', label: 'ID' },
            { key: 'name', label: 'Agent Name' },
            { key: 'status', label: 'Status', format: 'badge' },
            { key: 'latency', label: 'Latency (ms)' },
          ],
          rows: [
            { id: 'ag-1', name: 'Hermes Scout', status: 'active', latency: 42 },
            { id: 'ag-2', name: 'DeepSeek Pilot', status: 'idle', latency: 18 },
          ],
          searchable: true,
          pagination: { pageSize: 5 },
        },
      });

      expect(result.templateId).toBe('data-table');
      expect(result.html).toContain('tableSearch');
      expect(result.html).toContain('dataTable');
      expect(result.jsFunctions).toContain('initPrismTable');

      const degraded = catalog.degradeToText('data-table', {
        columns: [
          { key: 'id', label: 'ID' },
          { key: 'name', label: 'Name' },
        ],
        rows: [{ id: '1', name: 'Alpha' }],
      });
      expect(degraded).toContain('| ID | Name |');
      expect(degraded).toContain('| 1 | Alpha |');
    });

    it('expands interactive-form with inputs, slider and postMessage actions', () => {
      const result = catalog.expand('interactive-form', {
        title: 'Cluster Reconfiguration',
        props: {
          description: 'Adjust scaling and concurrency',
          fields: [
            { id: 'clusterName', label: 'Cluster Name', type: 'text', defaultValue: 'Primary-US' },
            { id: 'concurrency', label: 'Worker Concurrency', type: 'slider', min: 1, max: 64, defaultValue: 16 },
            { id: 'autoHeal', label: 'Enable Auto-Healing', type: 'switch', defaultValue: true },
          ],
          submitLabel: 'Apply Config',
          actionId: 'apply_cluster_config',
        },
      });

      expect(result.templateId).toBe('interactive-form');
      expect(result.html).toContain('prismForm');
      expect(result.html).toContain('Cluster Reconfiguration');
      expect(result.html).toContain('Apply Config');
      expect(result.jsFunctions).toContain('initPrismForm');
      expect(result.jsFunctions).toContain('prism:action');
      expect(result.jsExpressions[0]).toContain('initPrismForm(');

      const degraded = catalog.degradeToText('interactive-form', {
        fields: [{ id: 'name', label: 'Name', type: 'text', defaultValue: 'Test' }],
        actionId: 'submit_test',
      });
      expect(degraded).toContain('[FORM: Interactive Form]');
      expect(degraded).toContain('Name [text] (default: Test)');
      expect(degraded).toContain('Action on submit: submit_test');
    });

    it('expands timeline-view with sequence of steps and animated pulse', () => {
      const result = catalog.expand('timeline-view', {
        title: 'Deployment Pipeline',
        props: {
          items: [
            { id: '1', title: 'Lint & Typecheck', status: 'completed', timestamp: '14:01' },
            { id: '2', title: 'Container Build', status: 'in_progress', timestamp: '14:03' },
            { id: '3', title: 'Canary Deployment', status: 'pending' },
          ],
        },
      });

      expect(result.templateId).toBe('timeline-view');
      expect(result.html).toContain('Lint &amp; Typecheck');
      expect(result.html).toContain('prism-status-completed');
      expect(result.html).toContain('prism-status-in-progress');
      expect(result.html).toContain('prism-status-pending');

      const degraded = catalog.degradeToText('timeline-view', {
        items: [
          { id: '1', title: 'Build', status: 'completed' },
          { id: '2', title: 'Deploy', status: 'pending' },
        ],
      });
      expect(degraded).toContain('[✓] Build');
      expect(degraded).toContain('[○] Deploy');
    });

    it('expands map-view with markers, coordinates, and Leaflet CDN script', () => {
      const result = catalog.expand('map-view', {
        title: 'Autonomous Drone Fleet',
        props: {
          center: { lat: 37.7749, lng: -122.4194 },
          zoom: 13,
          markers: [
            { lat: 37.7749, lng: -122.4194, title: 'Drone Alpha', description: 'Surveillance Sector 1' },
            { lat: 37.7833, lng: -122.4167, title: 'Base Station', description: 'Telemetry Hub' },
          ],
        },
      });

      expect(result.templateId).toBe('map-view');
      expect(result.html).toContain('mapContainer');
      expect(result.html).toContain('vectorMapFallback');
      expect(result.externalScripts).toContain('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
      expect(result.jsFunctions).toContain('initPrismMap');

      const degraded = catalog.degradeToText('map-view', {
        markers: [{ lat: 37.7749, lng: -122.4194, title: 'Drone Alpha' }],
      });
      expect(degraded).toContain('[MAP] Geospatial Map');
      expect(degraded).toContain('Pin: Drone Alpha (37.7749, -122.4194)');
    });
  });

  describe('ShowWidgetTool End-to-End Template Integration', () => {
    let tool: ShowWidgetTool;
    let emittedEvents: Array<{ type: string; payload: unknown }>;
    let mockBus: AgentRunRuntimeEventBus;

    beforeEach(() => {
      tool = new ShowWidgetTool();
      emittedEvents = [];
      mockBus = {
        emit: jest.fn(async (event, payload) => {
          emittedEvents.push({ type: String(event), payload });
        }),
      };
      tool.setEventBus(mockBus);
    });

    it('expands metric-card via ShowWidgetTool and streams valid decomposed blocks', async () => {
      const response = await tool.execute({
        title: 'Cluster Throughput',
        template: 'metric-card',
        report: {
          label: 'RPS Throughput',
          value: '42,850',
          trend: '+18.5%',
          trendDirection: 'up',
          status: 'success',
          badge: 'Peak Hour',
        },
      });

      const parsed = JSON.parse(response);
      expect(parsed.status).toBe('success');
      expect(parsed.rendered).toBe(true);
      expect(parsed.template).toBe('metric-card');
      expect(parsed.hasReport).toBe(true);

      // Verify streaming
      expect(mockBus.emit).toHaveBeenCalled();
      expect(emittedEvents.some((e) => e.type === 'agent.widget.stream')).toBe(true);
      const htmlChunk = emittedEvents.find(
        (e) => e.type === 'agent.widget.stream' && (e.payload as any).channel === 'html',
      );
      const htmlContent = String((htmlChunk?.payload as any)?.content || '');
      expect(htmlContent).toContain('42,850');
      expect(htmlContent).toContain('Peak Hour');
    });

    it('expands chart-view via ShowWidgetTool using JSON inside widget_code when report is omitted', async () => {
      const chartJson = JSON.stringify({
        chartType: 'line',
        labels: ['Q1', 'Q2', 'Q3', 'Q4'],
        datasets: [{ label: 'Revenue ($M)', data: [12, 19, 28, 45] }],
      });

      const response = await tool.execute({
        title: 'Fiscal Revenue',
        template: 'chart-view',
        widget_code: chartJson,
      });

      const parsed = JSON.parse(response);
      expect(parsed.status).toBe('success');
      expect(parsed.template).toBe('chart-view');

      const jsFuncChunk = emittedEvents.find(
        (e) => e.type === 'agent.widget.stream' && (e.payload as any).channel === 'jsFunctions',
      );
      const jsFuncContent = String((jsFuncChunk?.payload as any)?.content || '');
      expect(jsFuncContent).toContain('initPrismChart');

      const htmlChunk = emittedEvents.find(
        (e) => e.type === 'agent.widget.stream' && (e.payload as any).channel === 'html',
      );
      const htmlContent = String((htmlChunk?.payload as any)?.content || '');
      expect(htmlContent).toContain('Fiscal Revenue');
    });

    it('rejects invalid template report data gracefully with structured error', async () => {
      const response = await tool.execute({
        title: 'Invalid Chart',
        template: 'chart-view',
        report: {
          chartType: 'bar',
          // labels missing!
          datasets: [{ label: 'Broken', data: [1] }],
        },
      });

      const parsed = JSON.parse(response);
      expect(parsed.status).toBe('error');
      expect(parsed.error).toContain('Template expansion failed for "chart-view"');
      expect(parsed.hint).toContain('Verify that your report data matches the schema');
    });
  });
});
