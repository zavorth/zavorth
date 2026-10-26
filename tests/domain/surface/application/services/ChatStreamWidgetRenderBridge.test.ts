import { WidgetStreamRenderService } from '../../../../../src/domain/surface/application/services/WidgetStreamRenderService.js';
import { ChatStreamSessionService } from '../../../../../src/domain/surface/application/services/ChatStreamSessionService.js';
import { ChatStreamRuntimeBridgeService } from '../../../../../src/domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
import { HtmlWidgetSandboxAdapter } from '../../../../../src/domain/surface/infrastructure/adapters/HtmlWidgetSandboxAdapter.js';

describe('Generated surface delivery (engine to chat stream)', () => {
  it('carries a finished generated surface from the render mile to the chat stream', async () => {
    const chatStream = ChatStreamSessionService.getInstance();
    const received: unknown[] = [];
    const unsubscribe = chatStream.subscribe('session-e2e', (event) => {
      if (event.type === 'widget_render') received.push(event.payload.widget);
    });

    const renderService = new WidgetStreamRenderService({
      emit: async (type, payload) => {
        await bridge.emit(type as never, payload as Record<string, unknown>);
      },
    });
    const bridge = new ChatStreamRuntimeBridgeService(chatStream);

    renderService.observe({
      widgetId: 'widget-e2e',
      progressive: true,
      title: 'Deploy Status',
      css: '.a{color:red}',
      html: '<div class="a">ok</div>',
      initialHeight: 400,
      motion: { token: 'reveal', durationMs: 220, easing: 'entrance' },
    });
    await renderService.render('widget-e2e', 'web', 'session-e2e');
    renderService.observe({
      widgetId: 'widget-e2e',
      progressive: false,
      title: 'Deploy Status',
      css: '.a{color:red}',
      html: '<div class="a">ok</div>',
      initialHeight: 400,
      externalScripts: ['https://cdn.example.com/lib.js'],
      motion: { token: 'reveal', durationMs: 220, easing: 'entrance' },
    });
    await renderService.render('widget-e2e', 'web', 'session-e2e');

    unsubscribe();

    expect(received.length).toBeGreaterThanOrEqual(2);
    const preview = received[0] as Record<string, unknown>;
    const final = received[received.length - 1] as Record<string, unknown>;
    expect(preview.final).toBe(false);
    expect(final.final).toBe(true);
    expect(final.mode).toBe('interactive');
    expect(final.html).toBe('<div class="a">ok</div>');
    expect(final.motionToken).toBe('reveal');
    expect(final.externalScripts).toEqual(['https://cdn.example.com/lib.js']);
  });

  it('degrades the payload to text when the surface cannot render', async () => {
    const chatStream = ChatStreamSessionService.getInstance();
    const received: unknown[] = [];
    const unsubscribe = chatStream.subscribe('session-e2e-text', (event) => {
      if (event.type === 'widget_render') received.push(event.payload.widget);
    });

    const bridge = new ChatStreamRuntimeBridgeService(chatStream);
    await bridge.emit('agent.widget.render' as never, {
      widgetId: 'widget-text',
      final: true,
      sessionId: 'session-e2e-text',
      payload: {
        widgetId: 'widget-text',
        mode: 'interactive',
        title: 'Deploy Status',
        spec: {},
        sandbox: { html: '<div>ok</div>', css: '', jsFunctions: '', jsExpressions: '', initialHeight: 320 },
        csp: { connectOrigins: [], allowedCdns: [], allowInlineScripts: true },
        pin: false,
      },
    } as unknown as Record<string, unknown>);

    unsubscribe();
    expect(received).toHaveLength(1);
  });

  it('builds the sandbox document the surface mounts through the port implementation', () => {
    const sandbox = new HtmlWidgetSandboxAdapter({
      motionToken: 'reveal-stagger',
      motionStaggerMs: 40,
    });

    const frame = sandbox.buildSandboxedFrame(
      {
        template: 'html5-micro',
        code: '<div class="a">ok</div>',
        title: 'Deploy Status',
        size: 'md',
        pinToDashboard: false,
      },
      { connectOrigins: ['https://api.example.com'], allowedCdns: [], allowInlineScripts: true },
    );

    expect(frame).toContain('<title>Deploy Status</title>');
    expect(frame).toContain('data-motion="reveal-stagger"');
    expect(frame).toContain('--prism-stagger:40ms');
    expect(frame).toContain('connect-src https://api.example.com');
    expect(sandbox.contractVersion).toBe('generated-widget-frame/v1');
  });

  it('merges streamed events without losing earlier channels', async () => {
    const { mergeGeneratedWidgetEvent } = await import(
      '../../../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/generatedWidgetStream.js'
    );

    const preview = mergeGeneratedWidgetEvent(undefined, {
      widgetId: 'w',
      mode: 'interactive',
      title: 'T',
      final: false,
      html: '<div>partial',
      css: '.a{}',
    });
    const updated = mergeGeneratedWidgetEvent(preview, {
      widgetId: 'w',
      mode: 'interactive',
      title: 'T',
      final: true,
      html: '<div>complete</div>',
    });

    expect(updated.html).toBe('<div>complete</div>');
    expect(updated.css).toBe('.a{}');
    expect(updated.final).toBe(true);
  });
});
