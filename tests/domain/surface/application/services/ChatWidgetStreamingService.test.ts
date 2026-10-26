import vm from 'node:vm';
import {
  ChatWidgetStreamingService,
  WIDGET_STREAM_CHANNELS,
} from '../../../../../src/domain/surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

describe('ChatWidgetStreamingService', () => {
  let service: ChatWidgetStreamingService;

  beforeEach(() => {
    service = new ChatWidgetStreamingService();
  });

  it('exposes the widget stream channels in canonical order', () => {
    expect(WIDGET_STREAM_CHANNELS).toEqual([
      'motion',
      'initialHeight',
      'placeholderMessages',
      'css',
      'html',
      'jsFunctions',
      'jsExpressions',
    ]);
  });

  it('decomposes markup into css, html, functions, and expressions', () => {
    const markup = `
      <style>
        .container { display: flex; }
      </style>
      <div class="container">
        <button onclick="handleClick()">Click</button>
      </div>
      <script>
        function handleClick() {
          console.log('clicked');
        }
        document.querySelector('.container').style.opacity = '1';
      </script>
    `;

    const decomposed = service.decomposeWidgetMarkup(markup);
    expect(decomposed.css).toContain('.container { display: flex; }');
    expect(decomposed.html).toContain('<div class="container">');
    expect(decomposed.html).not.toContain('<style>');
    expect(decomposed.html).not.toContain('<script>');
    expect(decomposed.jsFunctions).toContain('function handleClick()');
    expect(decomposed.jsExpressions).toContain("document.querySelector('.container').style.opacity = '1';");
  });

  it('correctly decomposes complex scripts with if/else, loops, closures, and nested structures without syntax corruption', () => {
    const complexMarkup = `
      <div id="chart"></div>
      <script>
        function computeSummary(metrics, threshold) {
          let sum = 0;
          if (Array.isArray(metrics)) {
            for (let i = 0; i < metrics.length; i++) {
              if (metrics[i].val > threshold) {
                sum += metrics[i].val;
              } else {
                sum += 1;
              }
            }
          }
          return {
            sum,
            average: metrics && metrics.length > 0 ? sum / metrics.length : 0,
            report: () => "Summary computed"
          };
        }

        const metricsData = [{ val: 12 }, { val: 4 }, { val: 20 }];
        const result = computeSummary(metricsData, 5);
        console.log(result.report());
      </script>
    `;

    const decomposed = service.decomposeWidgetMarkup(complexMarkup);
    expect(decomposed.jsFunctions).toContain('function computeSummary(metrics, threshold)');
    expect(decomposed.jsFunctions).toContain('for (let i = 0; i < metrics.length; i++)');
    expect(decomposed.jsFunctions).toContain('return {');
    expect(decomposed.jsFunctions).toContain('const result = computeSummary(metricsData, 5);');
    expect(decomposed.jsExpressions).toContain('console.log(result.report());');

    // Both partitions must be valid JavaScript
    expect(() => new vm.Script(decomposed.jsFunctions)).not.toThrow();
    expect(() => new vm.Script(decomposed.jsExpressions)).not.toThrow();
  });

  it('builds stream chunks following the canonical channel order', () => {
    const chunks = service.buildOrderedChunks({
      widgetId: 'widget_123',
      initialHeight: 250,
      placeholderMessages: ['Loading widget...'],
      css: '.card { padding: 8px; }',
      html: '<div class="card">Hello</div>',
      jsFunctions: 'function greet() {}',
      jsExpressions: 'greet();',
    });

    expect(chunks.length).toBe(6);
    expect(chunks.map((c) => c.channel)).toEqual([
      'initialHeight',
      'placeholderMessages',
      'css',
      'html',
      'jsFunctions',
      'jsExpressions',
    ]);
    expect(chunks.map((c) => c.sequence)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(chunks.every((c) => c.widgetId === 'widget_123')).toBe(true);
  });

  it('announces the motion intent as the first chunk when present', () => {
    const chunks = service.buildOrderedChunks({
      widgetId: 'widget_motion',
      motion: { token: 'reveal', durationMs: 220, easing: 'entrance' },
      html: '<div>Panel</div>',
    });

    expect(chunks[0].channel).toBe('motion');
    expect(chunks[0].sequence).toBe(0);
    expect(chunks[0].content).toMatchObject({ token: 'reveal' });
    expect(service.validateChunkSequence(chunks)).toBe(true);
  });

  it('omits empty channels without breaking sequence numbering', () => {
    const chunks = service.buildOrderedChunks({
      widgetId: 'widget_456',
      initialHeight: 300,
      html: '<span>Simple</span>',
    });

    expect(chunks.length).toBe(2);
    expect(chunks[0].channel).toBe('initialHeight');
    expect(chunks[0].sequence).toBe(0);
    expect(chunks[1].channel).toBe('html');
    expect(chunks[1].sequence).toBe(1);
  });

  it('emits all ordered chunks to the event bus', async () => {
    const events: unknown[] = [];
    const mockBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (event) => {
        events.push(event);
      }),
    };

    await service.emitStream(mockBus, {
      widgetId: 'widget_789',
      initialHeight: 180,
      html: '<div>Live</div>',
    });

    expect(mockBus.emit).toHaveBeenCalledTimes(2);
    expect(events.length).toBe(2);
  });
});

