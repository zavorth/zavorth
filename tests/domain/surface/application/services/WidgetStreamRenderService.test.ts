import { WidgetStreamRenderService } from '../../../../../src/domain/surface/application/services/WidgetStreamRenderService.js';
import type { WidgetStreamChunk } from '../../../../../src/domain/surface/application/services/WidgetStreamRenderService.js';

type Emitted = { type: string; payload: Record<string, unknown> };

function harness(): { service: WidgetStreamRenderService; emitted: Emitted[] } {
  const emitted: Emitted[] = [];
  const service = new WidgetStreamRenderService({
    emit(type, payload) {
      emitted.push({ type, payload: payload as Record<string, unknown> });
    },
  });
  return { service, emitted };
}

const FULL_CHUNK: WidgetStreamChunk = {
  widgetId: 'w-1',
  title: 'Deploy Status',
  template: 'data-table',
  css: '.a{color:red}',
  html: '<div class="a">ok</div>',
  jsFunctions: 'function go(){}',
  jsExpressions: 'go();',
  initialHeight: 400,
  externalScripts: ['https://cdn.example.com/lib.js'],
  netOrigins: ['https://api.example.com'],
  motion: { token: 'reveal', durationMs: 220, easing: 'entrance' },
};

describe('WidgetStreamRenderService', () => {
  it('assembles chunks into a complete interactive render payload', async () => {
    const { service, emitted } = harness();

    service.observe({ widgetId: 'w-1', title: 'Deploy Status', progressive: true });
    service.observe({
      widgetId: 'w-1',
      css: '.a{color:red}',
      html: '<div class="a">ok</div>',
      initialHeight: 400,
      externalScripts: ['https://cdn.example.com/lib.js'],
    });
    const payload = await service.render('w-1', 'web');

    expect(payload?.mode).toBe('interactive');
    if (payload?.mode !== 'interactive') return;
    expect(payload.sandbox.html).toBe('<div class="a">ok</div>');
    expect(payload.sandbox.css).toBe('.a{color:red}');
    expect(payload.sandbox.initialHeight).toBe(400);
    expect(payload.spec.title).toBe('Deploy Status');
    expect(payload.csp.allowedCdns).toEqual(['https://cdn.example.com/lib.js']);
    expect(emitted.some((event) => event.type === 'agent.widget.render')).toBe(true);
  });

  it('publishes progressive previews before the final emission', async () => {
    const { service, emitted } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-2', progressive: true, html: '<div>partial' });
    await service.render('w-2', 'web');
    service.observe({ ...FULL_CHUNK, widgetId: 'w-2', progressive: false });
    await service.render('w-2', 'web');

    const renders = emitted.filter((event) => event.type === 'agent.widget.render');
    expect(renders).toHaveLength(2);
    expect(renders[0]?.payload.final).toBe(false);
    expect(renders[1]?.payload.final).toBe(true);
  });

  it('closes the widget after the final emission and ignores repeats', async () => {
    const { service, emitted } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-3' });
    await service.render('w-3', 'web');
    await service.render('w-3', 'web');

    expect(emitted.filter((event) => event.type === 'agent.widget.render')).toHaveLength(1);
    expect(await service.render('w-3', 'web')).toBeNull();
  });

  it('strips motion on surfaces that do not declare the affordance', async () => {
    const { service } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-4' });
    const payload = await service.render('w-4', 'web');
    service2(payload);

    function service2(value: Awaited<ReturnType<typeof service.render>>): void {
      if (value?.mode !== 'interactive') throw new Error('expected interactive');
      expect(value.sandbox.motion.token).toBe('reveal');
      expect(value.sandbox.motion.durationMs).toBe(220);
    }

    const telegram = new WidgetStreamRenderService(null);
    telegram.observe({ ...FULL_CHUNK, widgetId: 'w-5' });
    const degraded = await telegram.render('w-5', 'telegram');
    if (degraded?.mode !== 'interactive') throw new Error('expected interactive');
    expect(degraded.sandbox.motion.token).toBe('none');
    expect(degraded.sandbox.motion.reason).toContain('affordance');
  });

  it('degrades to text for channels that cannot render', async () => {
    const { service } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-6' });
    const payload = await service.render('w-6', 'web');
    if (payload?.mode !== 'interactive') throw new Error('expected interactive');

    const forTelegram = service.degradeForChannel(payload, 'telegram');
    expect(forTelegram.mode).toBe('text');
    if (forTelegram.mode !== 'text') return;
    expect(forTelegram.text.length).toBeGreaterThan(0);
    expect(forTelegram.reason).toContain('text only');
  });

  it('keeps the interactive payload for channels that render', async () => {
    const { service } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-7' });
    const payload = await service.render('w-7', 'web');
    if (payload?.mode !== 'interactive') throw new Error('expected interactive');

    expect(service.degradeForChannel(payload, 'desktop').mode).toBe('interactive');
  });

  it('never re-emits the stream event, so there is no feedback loop', async () => {
    const { service, emitted } = harness();

    service.observe({ ...FULL_CHUNK, widgetId: 'w-8' });
    await service.render('w-8', 'web');

    expect(emitted.some((event) => event.type === 'agent.widget.stream')).toBe(false);
    expect(emitted.every((event) => event.type === 'agent.widget.render')).toBe(true);
  });

  it('ignores chunks without a widget id', () => {
    const { service, emitted } = harness();

    expect(service.observe({} as WidgetStreamChunk)).toBe(false);
    expect(emitted).toHaveLength(0);
  });
});
