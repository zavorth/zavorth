import { ReviewCouncilTool } from '../../../../src/domain/ecosystem/tools/ReviewCouncilTool.js';
import { ShowWidgetTool } from '../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';
import { ReviewCouncilService } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';
import { WidgetRenderTranscript } from '../../../../src/domain/surface/application/services/WidgetRenderTranscript.js';
import type { AgentRunRuntimeEventBus } from '../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
  ],
};

describe('ReviewCouncilWidgetIntegration', () => {
  it('emits metric-card, data-table, and timeline-view widgets and records them in WidgetRenderTranscript', async () => {
    const executedWidgets: Array<Record<string, unknown>> = [];
    const mockShowWidgetTool = {
      execute: jest.fn(async (args: Record<string, unknown>) => {
        executedWidgets.push(args);
        return JSON.stringify({ status: 'success', widgetId: args.widget_id });
      }),
    };

    const transcript = new WidgetRenderTranscript();
    const runId = 'test-run-council-01';

    const run = jest.fn((input) => new ReviewCouncilService().run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      rawFindings: [
        {
          title: 'Unauthenticated API endpoint',
          severity: 'critical',
          confidence: 95,
          file: 'src/api/auth.ts',
          line: 88,
          evidence: ['src/api/auth.ts:88 lacks bearer token validation'],
          recommendation: 'Add requireAuth middleware before handler.',
          sourceAgentId: 'council-security',
        },
      ],
    }) as never);

    const tool = new ReviewCouncilTool({
      service: { run },
      catalog,
      showWidgetTool: mockShowWidgetTool,
      transcript,
      runId,
    });

    const responseText = await tool.execute({
      request: 'revisa o auth antes do commit',
      runId,
    });

    // 1. Verify text response contains report and snapshot
    expect(responseText).toContain('Review Council');
    expect(responseText).toContain('Verdict: revise');
    expect(responseText).toContain('Council control snapshot for zavorth_show_widget:');

    // 2. Verify all 3 macro-widgets were emitted via show_widget
    expect(mockShowWidgetTool.execute).toHaveBeenCalledTimes(3);

    // Widget 1: metric-card (Counters)
    const metricWidget = executedWidgets.find((w) => w.template === 'metric-card');
    expect(metricWidget).toBeDefined();
    expect(metricWidget).toMatchObject({
      action: 'render',
      title: 'Review Council Verdict',
      template: 'metric-card',
      motion: 'reveal',
    });
    const metricReport = metricWidget?.report as Record<string, unknown>;
    expect(metricReport.label).toContain('REVISE');
    expect(metricReport.value).toBe('1 blocking / 1 findings');
    expect(metricReport.status).toBe('danger');
    expect(metricReport.badge).toBe('Round 1');
    expect(metricReport.subtitle).toContain('5 reviewers');

    // Widget 2: data-table (Findings)
    const tableWidget = executedWidgets.find((w) => w.template === 'data-table');
    expect(tableWidget).toBeDefined();
    expect(tableWidget).toMatchObject({
      action: 'render',
      title: 'Council Verified Findings',
      template: 'data-table',
      motion: 'reveal-stagger',
    });
    const tableReport = tableWidget?.report as { columns: Array<{ key: string }>; rows: Array<Record<string, unknown>> };
    expect(tableReport.columns.map((c) => c.key)).toEqual(['severity', 'title', 'location', 'confidence', 'reviewers']);
    expect(tableReport.rows).toHaveLength(1);
    expect(tableReport.rows[0]).toMatchObject({
      severity: 'critical',
      title: 'Unauthenticated API endpoint',
      location: 'src/api/auth.ts:88',
    });
    expect(tableReport.rows[0].confidence).toBeGreaterThanOrEqual(90);

    // Widget 3: timeline-view (Fix loop)
    const timelineWidget = executedWidgets.find((w) => w.template === 'timeline-view');
    expect(timelineWidget).toBeDefined();
    expect(timelineWidget).toMatchObject({
      action: 'render',
      title: 'Council Fix Loop',
      template: 'timeline-view',
      motion: 'fade-up',
    });
    const timelineReport = timelineWidget?.report as { items: Array<{ id: string; title: string; status: string }> };
    expect(timelineReport.items).toHaveLength(2);
    expect(timelineReport.items[0]).toMatchObject({
      id: 'round-1',
      status: 'failed',
    });
    expect(timelineReport.items[1].id).toBe('fix-1');

    // 3. Verify transcript persisted all 3 degraded widgets
    const recordedForms = transcript.take(runId);
    expect(recordedForms).toHaveLength(3);
    expect(recordedForms[0]).toContain('[METRIC] Review Council Verdict');
    expect(recordedForms[0]).toContain('1 blocking / 1 findings');
    expect(recordedForms[1]).toContain('Unauthenticated API endpoint');
    expect(recordedForms[2]).toContain('Round 1: REVISE');
  });

  it('renders clean approval state when council passes with zero blocking findings', async () => {
    const executedWidgets: Array<Record<string, unknown>> = [];
    const mockShowWidgetTool = {
      execute: jest.fn(async (args: Record<string, unknown>) => {
        executedWidgets.push(args);
        return JSON.stringify({ status: 'success' });
      }),
    };

    const transcript = new WidgetRenderTranscript();
    const runId = 'approved-run-council-02';

    const run = jest.fn((input) => new ReviewCouncilService().run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      rawFindings: [],
    }) as never);

    const tool = new ReviewCouncilTool({
      service: { run },
      catalog,
      showWidgetTool: mockShowWidgetTool,
      transcript,
    });

    await tool.execute({ request: 'revisa o diff', runId });

    expect(mockShowWidgetTool.execute).toHaveBeenCalledTimes(3);

    const metricWidget = executedWidgets.find((w) => w.template === 'metric-card');
    const metricReport = metricWidget?.report as Record<string, unknown>;
    expect(metricReport.status).toBe('success');
    expect(metricReport.label).toContain('APPROVED');
    expect(metricReport.value).toBe('0 blocking / 0 findings');

    const tableWidget = executedWidgets.find((w) => w.template === 'data-table');
    const tableReport = tableWidget?.report as { summary?: string; rows: unknown[] };
    expect(tableReport.rows).toHaveLength(0);
    expect(tableReport.summary).toBe('No findings survived verification.');

    const timelineWidget = executedWidgets.find((w) => w.template === 'timeline-view');
    const timelineReport = timelineWidget?.report as { items: Array<{ status: string }> };
    expect(timelineReport.items[0].status).toBe('completed');

    const recorded = transcript.take(runId);
    expect(recorded).toHaveLength(3);
    expect(recorded[0]).toContain('[METRIC] Review Council Verdict: 0 blocking / 0 findings');
  });

  it('streams widget events through active event bus with real ShowWidgetTool', async () => {
    const emittedEvents: Array<{ type: string; payload: unknown }> = [];
    const mockEventBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (type: string, payload: unknown) => {
        emittedEvents.push({ type, payload });
      }),
      subscribe: jest.fn(),
    };

    const realShowWidgetTool = new ShowWidgetTool();
    realShowWidgetTool.setEventBus(mockEventBus);

    const transcript = new WidgetRenderTranscript();
    const runId = 'streaming-run-03';

    const run = jest.fn((input) => new ReviewCouncilService().run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      rawFindings: [],
    }) as never);

    const tool = new ReviewCouncilTool({
      service: { run },
      catalog,
      showWidgetTool: realShowWidgetTool,
      transcript,
      eventBus: mockEventBus,
    });

    await tool.execute({ request: 'audit code before push', runId });

    // Real ShowWidgetTool streams chunks progressively for all 3 widgets
    const streamEvents = emittedEvents.filter((e) => e.type === 'agent.widget.stream');
    expect(streamEvents.length).toBeGreaterThanOrEqual(3);
    const streamedWidgetIds = new Set(streamEvents.map((e) => (e.payload as { widgetId?: string })?.widgetId).filter(Boolean));
    expect(streamedWidgetIds.size).toBe(3);

    // Transcript recorded all 3
    const recorded = transcript.take(runId);
    expect(recorded).toHaveLength(3);
  });

  it('executes real ShowWidgetTool for all 3 macro-widgets and passes template schema expansion', async () => {
    const realShowWidgetTool = new ShowWidgetTool();
    const executeSpy = jest.spyOn(realShowWidgetTool, 'execute');
    const transcript = new WidgetRenderTranscript();
    const runId = 'real-tool-run-04';

    const run = jest.fn((input) => new ReviewCouncilService().run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      rawFindings: [
        {
          title: 'SQL injection vulnerability in query builder',
          severity: 'critical',
          confidence: 98,
          file: 'src/db/query.ts',
          line: 112,
          evidence: ['src/db/query.ts:112 concatenates raw userInput into SQL string'],
          recommendation: 'Use parameterized queries instead of string concatenation.',
          sourceAgentId: 'council-security',
        },
      ],
    }) as never);

    const tool = new ReviewCouncilTool({
      service: { run },
      catalog,
      showWidgetTool: realShowWidgetTool,
      transcript,
    });

    const response = await tool.execute({
      request: 'review db security with council',
      fix: true,
      runId,
    });

    // 1. Assert executeSpy called 3 times on real ShowWidgetTool
    expect(executeSpy).toHaveBeenCalledTimes(3);

    const calls = executeSpy.mock.calls.map((c) => c[0] as Record<string, unknown>);
    const templates = calls.map((c) => c.template);
    expect(templates).toEqual(['metric-card', 'data-table', 'timeline-view']);

    // 2. Assert each call has valid reports
    const metricCall = calls[0];
    expect(metricCall.title).toBe('Review Council Verdict');
    expect((metricCall.report as Record<string, unknown>).value).toBe('1 blocking / 1 findings');

    const tableCall = calls[1];
    expect(tableCall.title).toBe('Council Verified Findings');
    const rows = (tableCall.report as { rows: Array<Record<string, unknown>> }).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      severity: 'critical',
      location: 'src/db/query.ts:112',
    });

    const timelineCall = calls[2];
    expect(timelineCall.title).toBe('Council Fix Loop');

    // 3. Assert transcript recorded all 3
    const recorded = transcript.take(runId);
    expect(recorded).toHaveLength(3);
    expect(recorded[0]).toContain('[METRIC] Review Council Verdict');
    expect(recorded[1]).toContain('SQL injection vulnerability in query builder');
    expect(recorded[2]).toContain('Round 1: REVISE');

    // 4. Canonical fallback text preserved
    expect(response).toContain('Review Council');
    expect(response).toContain('Verdict: revise');
    expect(response).toContain('Fix brief:');
    expect(response).toContain('Use parameterized queries instead of string concatenation.');
  });
});
