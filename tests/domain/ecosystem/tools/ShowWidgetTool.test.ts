import { ShowWidgetTool } from '../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';
import { ChatWidgetStreamingService } from '../../../../src/domain/surface/application/services/ChatWidgetStreamingService.js';
import { PrismTemplateCatalog } from '../../../../src/domain/surface/infrastructure/templates/PrismTemplateCatalog.js';
import { DeclarativePrismTemplate } from '../../../../src/domain/surface/infrastructure/templates/DeclarativeTemplateFactory.js';
import type { AgentRunRuntimeEventBus } from '../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ServiceRegistry } from '../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../src/bootstrap/ServiceTokens.js';
import { PrismStateService } from '../../../../src/domain/surface/application/services/PrismStateService.js';

describe('ShowWidgetTool', () => {
  let tool: ShowWidgetTool;
  let streamingService: ChatWidgetStreamingService;

  function liveBus(): AgentRunRuntimeEventBus {
    return {
      emit: jest.fn(async () => undefined),
    } as unknown as AgentRunRuntimeEventBus;
  }

  beforeEach(() => {
    streamingService = new ChatWidgetStreamingService();
    tool = new ShowWidgetTool(streamingService);
  });

  it('exposes the canonical tool metadata and parameters schema', () => {
    expect(tool.name).toBe('zavorth_show_widget');
    expect(tool.description).toContain('interactive, sandboxed visual widget');
    expect(tool.parameters.type).toBe('object');
    expect(tool.parameters.required).toContain('title');
  });

  it('validates JavaScript syntax correctly using V8 AST parser', () => {
    const validMarkup = `
      <div id="app">Hello</div>
      <script>
        const message = 'World';
        console.log(message);
      </script>
    `;
    const invalidMarkup = `
      <div id="app">Hello</div>
      <script>
        const broken = { ;
      </script>
    `;

    expect(tool.validateScriptSyntax(validMarkup)).toEqual({ valid: true });
    const invalidResult = tool.validateScriptSyntax(invalidMarkup);
    expect(invalidResult.valid).toBe(false);
    expect(invalidResult.error).toContain('SyntaxError');
  });

  it('returns an error if title argument is missing', async () => {
    const response = await tool.execute({ widget_code: '<div>No title</div>' });
    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.message).toContain("Missing required argument 'title'");
  });

  it('returns a syntax error immediately without rendering if script contains syntax errors', async () => {
    const response = await tool.execute({
      title: 'Broken Widget',
      widget_code: '<script>function test() { return 1 +++ ; }</script>',
    });
    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.error).toContain('SyntaxError');
    expect(parsed.hint).toBeDefined();
  });

  it('successfully executes and returns spec payload for valid inputs', async () => {
    const busTool = new ShowWidgetTool(streamingService, liveBus());
    const response = await busTool.execute({
      title: 'Interactive Calculator',
      widget_code: '<div class="calc"><button onclick="calc()">7</button></div><script>function calc() { return 42; }</script>',
      size: 'expanded',
      pin: true,
      capabilities: {
        netOrigins: ['https://api.example.com'],
        tools: ['prompt'],
      },
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('success');
    expect(parsed.title).toBe('Interactive Calculator');
    expect(parsed.size).toBe('expanded');
    expect(parsed.pin).toBe(true);
    expect(parsed.rendered).toBe(true);
    expect(parsed.widgetId).toMatch(/^widget_\d+_[a-z0-9]+$/);
    expect(parsed.capabilities.netOrigins).toContain('https://api.example.com');
  });

  it('supports custom templates and external CDN scripts', async () => {
    const busTool = new ShowWidgetTool(streamingService, liveBus());
    const response = await busTool.execute({
      title: 'Geographic Map',
      widget_code: '<div id="map"></div><script>var map = L.map("map");</script>',
      template: 'webgl',
      externalScripts: ['https://unpkg.com/leaflet/dist/leaflet.js'],
      size: 'compact',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('success');
    expect(parsed.template).toBe('webgl');
    expect(parsed.externalScripts).toContain('https://unpkg.com/leaflet/dist/leaflet.js');
    expect(parsed.size).toBe('compact');
  });

  it('rejects invalid template enum values through Zod validation', async () => {
    const response = await tool.execute({
      title: 'Invalid Widget',
      template: 'unsupported-template-kind',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.message).toBeDefined();
  });

  it('emits streaming events when eventBus is provided', async () => {
    const emittedEvents: Array<{ type: string; payload: unknown }> = [];
    const mockBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (event, payload) => {
        emittedEvents.push({ type: String(event), payload });
      }),
    };

    const streamingTool = new ShowWidgetTool(streamingService, mockBus);
    await streamingTool.execute({
      title: 'Streamed Component',
      widget_code: '<style>.btn { color: red; }</style><div class="btn">Click</div><script>function run() {}</script>',
    });

    expect(mockBus.emit).toHaveBeenCalled();
    expect(emittedEvents.some((e) => e.type === 'agent.widget.stream')).toBe(true);
  });

  it('rejects non-HTTPS and insecure schemes in externalScripts', async () => {
    const httpRes = await tool.execute({
      title: 'Insecure Script Widget',
      externalScripts: ['http://example.com/lib.js'],
    });
    const parsedHttp = JSON.parse(httpRes);
    expect(parsedHttp.status).toBe('error');
    expect(parsedHttp.message).toContain('External script URLs must strictly use HTTPS protocol');

    const jsRes = await tool.execute({
      title: 'XSS Script Widget',
      externalScripts: ['javascript:alert(1)'],
    });
    const parsedJs = JSON.parse(jsRes);
    expect(parsedJs.status).toBe('error');
    expect(parsedJs.message).toBeDefined();
  });

  it('wires EventBus dynamically through IoC ServiceRegistry and setEventBus', async () => {
    const emittedEvents: Array<{ type: string; payload: unknown }> = [];
    const mockBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (event, payload) => {
        emittedEvents.push({ type: String(event), payload });
      }),
    };

    // 1. Through setEventBus
    const dynamicTool = new ShowWidgetTool(streamingService);
    dynamicTool.setEventBus(mockBus);
    expect(dynamicTool.getEventBus()).toBe(mockBus);

    await dynamicTool.execute({
      title: 'Dynamic Bus Streamed',
      widget_code: '<div id="app">Test</div><script>function render() {}</script>',
    });
    expect(mockBus.emit).toHaveBeenCalled();

    // 2. Through ServiceRegistry IoC
    ServiceRegistry.registerOrReplace(ServiceTokens.AgentRunRuntimeEventBus, mockBus);
    const iocTool = new ShowWidgetTool(streamingService);
    expect(iocTool.getEventBus()).toBe(mockBus);

    emittedEvents.length = 0;
    await iocTool.execute({
      title: 'IoC Streamed',
      widget_code: '<div id="app">IoC</div><script>function run() {}</script>',
    });
    expect(emittedEvents.some((e) => e.type === 'agent.widget.stream')).toBe(true);
  });

  it('exposes strictly aligned parameter properties matching the runtime schema', () => {
    expect(tool.parameters.properties.size.enum).toEqual([
      'inline', 'compact', 'expanded', 'sm', 'md', 'lg', 'xl', 'full'
    ]);
    expect(tool.parameters.properties.capabilities.properties.netOrigins).toBeDefined();
    expect(tool.parameters.properties.capabilities.properties.tools).toBeDefined();
    expect(tool.parameters.properties.externalScripts.description).toContain('https://');
  });

  it('allows subsequent LLM turns to inspect widget state via action: get_state without re-rendering', async () => {
    const stateService = PrismStateService.getInstance();

    // 1. Seed state simulating widget user interactions in session
    await stateService.setState({
      widgetId: 'sales-chart-42',
      sessionId: 'sess-turn-2',
      state: { selectedYear: 2026, drilldown: 'EMEA', zoomLevel: 3 },
    });

    // 2. LLM inspects state across turns
    const stateResponse = await tool.execute({
      action: 'get_state',
      widget_id: 'sales-chart-42',
      session_id: 'sess-turn-2',
    });

    const parsedState = JSON.parse(stateResponse);
    expect(parsedState.status).toBe('success');
    expect(parsedState.action).toBe('get_state');
    expect(parsedState.widgetId).toBe('sales-chart-42');
    expect(parsedState.state).toEqual({ selectedYear: 2026, drilldown: 'EMEA', zoomLevel: 3 });
    expect(parsedState.version).toBe(1);

    // 3. Inspecting unknown widget returns not_found gracefully
    const notFoundRes = await tool.execute({
      action: 'get_state',
      widget_id: 'unknown-widget-99',
      session_id: 'sess-turn-2',
    });
    const parsedNotFound = JSON.parse(notFoundRes);
    expect(parsedNotFound.status).toBe('not_found');
    expect(parsedNotFound.action).toBe('get_state');
  });

  it('returns a fully structured error envelope with line, cause, and recoveryHint on AST syntax failure', async () => {
    const markupWithMultilineScript = `
      <div id="chart"></div>
      <script>
        const valid = 1;
        const broken = ;
      </script>
    `;

    const response = await tool.execute({
      title: 'Broken Script Widget',
      widget_code: markupWithMultilineScript,
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.code).toBe('AST_SYNTAX_ERROR');
    expect(parsed.error).toContain('SyntaxError in widget_code on line 5');
    expect(parsed.details).toBeDefined();
    expect(parsed.details.line).toBe(5);
    expect(parsed.details.cause).toBeDefined();
    expect(parsed.details.snippet).toBe('const broken = ;');
    expect(parsed.details.widgetId).toBeDefined();
    expect(parsed.details.template).toBe('html5-micro');
    expect(parsed.recoveryHint).toContain('Fix the syntax error on line 5');

    // Also verifies that error is logged in reliability service
    const reliability = tool.getReliabilityService();
    const summary = reliability.getHealthSummary();
    expect(summary.failedRenders).toBeGreaterThanOrEqual(1);
    expect(summary.failuresByType.ast_syntax).toBeGreaterThanOrEqual(1);
  });

  it('returns a structured error envelope and records metrics on template expansion failure', async () => {
    const failingCatalog = {
      hasTemplate: jest.fn().mockReturnValue(true),
      expand: jest.fn().mockImplementation(() => {
        throw new Error('Missing required schema fields');
      }),
      listTemplates: jest.fn().mockReturnValue([]),
      getTemplate: jest.fn().mockReturnValue(undefined),
    };
    const failingTool = new ShowWidgetTool(streamingService, null, failingCatalog);

    const response = await failingTool.execute({
      title: 'Malformed Metric',
      template: 'metric-card',
      report: { some: 'data' },
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.code).toBe('TEMPLATE_EXPANSION_ERROR');
    expect(parsed.error).toContain('Template expansion failed for "metric-card"');
    expect(parsed.details.template).toBe('metric-card');
    expect(parsed.details.cause).toContain('Missing required schema fields');
    expect(parsed.recoveryHint).toBeDefined();

    const summary = failingTool.getReliabilityService().getHealthSummary();
    expect(summary.failedRenders).toBeGreaterThanOrEqual(1);
    expect(summary.failuresByType.template_error).toBeGreaterThanOrEqual(1);
  });

  it('tracks success rates and records metrics in GenerativeUIReliabilityService across operations', async () => {
    const reliability = tool.getReliabilityService();
    reliability.reset();

    // 1. Successful render (a live surface must be attached)
    const busTool = new ShowWidgetTool(streamingService, liveBus());
    await busTool.execute({
      title: 'Successful Widget',
      widget_code: '<div>Working</div>',
    });

    let summary = reliability.getHealthSummary();
    expect(summary.successfulRenders).toBe(1);
    expect(summary.failedRenders).toBe(0);
    expect(summary.healthScorePercentage).toBe(100);

    // 2. Failed AST render
    await tool.execute({
      title: 'Failing Widget',
      widget_code: '<script>function bad() { %%% }</script>',
    });

    summary = reliability.getHealthSummary();
    expect(summary.successfulRenders).toBe(1);
    expect(summary.failedRenders).toBe(1);
    expect(summary.healthScorePercentage).toBe(50);
  });

  it('reports a degraded result instead of a false success when no live surface is attached', async () => {
    ServiceRegistry.resetForTests();
    const orphanTool = new ShowWidgetTool(streamingService);

    const response = await orphanTool.execute({
      title: 'Orphan Widget',
      widget_code: '<div>Nothing will see this</div>',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('degraded');
    expect(parsed.code).toBe('NO_LIVE_SURFACE');
    expect(parsed.rendered).toBeUndefined();
    expect(parsed.recoveryHint).toContain('answer as text');

    const summary = orphanTool.getReliabilityService().getHealthSummary();
    expect(summary.failuresByType.no_live_surface).toBeGreaterThanOrEqual(1);
  });

  it('rejects an unknown template with a structured error listing the available ones', async () => {
    const response = await tool.execute({
      title: 'No Such Template',
      template: 'totally-unknown-template',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
    expect(parsed.code).toBe('TEMPLATE_UNKNOWN');
    expect(parsed.availableTemplates).toContain('metric-card');
    expect(parsed.recoveryHint).toContain('metric-card');
  });

  it('emits the motion intent as the first stream chunk and marks the markup', async () => {
    const emitted: Array<{ type: string; payload: unknown }> = [];
    const motionBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (event, payload) => {
        emitted.push({ type: String(event), payload });
      }),
    } as unknown as AgentRunRuntimeEventBus;

    const motionTool = new ShowWidgetTool(streamingService, motionBus);
    const response = await motionTool.execute({
      title: 'Animated Panel',
      widget_code: '<div>Panel</div>',
      motion: 'reveal',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('success');
    expect(parsed.motion).toBe('reveal');

    const widgetChunks = emitted.filter((event) => event.type === 'agent.widget.stream');
    expect(widgetChunks.length).toBeGreaterThan(0);
    const first = widgetChunks[0]?.payload as { channel?: string; content?: unknown };
    expect(first.channel).toBe('motion');
    expect(first.content).toMatchObject({ token: 'reveal' });
  });

  it('rejects an unknown motion token through schema validation', async () => {
    const response = await tool.execute({
      title: 'Bad Motion',
      widget_code: '<div>x</div>',
      motion: 'spin-cycle',
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('error');
  });

  it('renders through a template registered at runtime by a mod', async () => {
    const dynamicTemplateId = 'mod.demo-template.status-strip';
    PrismTemplateCatalog.getInstance().register(
      new DeclarativePrismTemplate(
        {
          id: 'status-strip',
          name: 'Status Strip',
          description: 'Compact status pills.',
          category: 'metric',
          supportedChannels: ['web'],
          fields: [{ key: 'items', label: 'Items', type: 'string', list: true }],
          bodyHtml: '<div>{{#each items}}<span>{{items}}</span>{{/each}}</div>',
        },
        dynamicTemplateId,
      ),
    );

    const dynamicTool = new ShowWidgetTool(streamingService, liveBus());
    const response = await dynamicTool.execute({
      title: 'Deploy Status',
      template: dynamicTemplateId,
      report: { items: ['build ok', 'tests ok'] },
    });

    const parsed = JSON.parse(response);
    expect(parsed.status).toBe('success');
    expect(parsed.template).toBe(dynamicTemplateId);

    PrismTemplateCatalog.getInstance().unregister(dynamicTemplateId);
  });

  it('accepts declarative native client templates ui-tree and quiz via zavorth_show_widget', async () => {
    const nativeTool = new ShowWidgetTool(streamingService, liveBus());

    const uiTreeRes = JSON.parse(
      await nativeTool.execute({
        title: 'Retirement Calculator',
        template: 'ui-tree',
        report: {
          blocks: [
            { type: 'input', stateKey: 'salary', label: 'Salary', inputType: 'number', defaultValue: 3000 },
            { type: 'metric', label: 'Estimate', formula: 'salary * 0.8' },
          ],
        },
      }),
    ) as { status: string; template: string; report?: Record<string, unknown> };
    expect(uiTreeRes.status).toBe('success');
    expect(uiTreeRes.template).toBe('ui-tree');
    expect(uiTreeRes.report).toBeDefined();

    const quizRes = JSON.parse(
      await nativeTool.execute({
        title: 'Quick Quiz',
        template: 'quiz',
        report: {
          questions: [{ id: 'q1', question: 'Test?', options: ['A', 'B'], correctId: 'A' }],
        },
      }),
    ) as { status: string; template: string };
    expect(quizRes.status).toBe('success');
    expect(quizRes.template).toBe('quiz');
  });
});



