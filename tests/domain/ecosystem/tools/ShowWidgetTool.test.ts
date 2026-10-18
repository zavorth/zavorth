import { ShowWidgetTool } from '../../../../src/domain/ecosystem/tools/ShowWidgetTool.js';
import { ChatWidgetStreamingService } from '../../../../src/domain/surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ServiceRegistry } from '../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../src/bootstrap/ServiceTokens.js';
import { PrismStateService } from '../../../../src/domain/surface/application/services/PrismStateService.js';

describe('ShowWidgetTool', () => {
  let tool: ShowWidgetTool;
  let streamingService: ChatWidgetStreamingService;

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
    const response = await tool.execute({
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
    const response = await tool.execute({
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
});


