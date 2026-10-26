import { ProgressiveWidgetPainter } from '../../../../../src/domain/surface/application/services/ProgressiveWidgetPainter.js';
import type { ProgressiveWidgetBus } from '../../../../../src/domain/surface/application/services/ProgressiveWidgetPainter.js';

type EmittedEvent = { type: string; payload: Record<string, unknown> };

function fakeBus(): { bus: ProgressiveWidgetBus; events: EmittedEvent[] } {
  const events: EmittedEvent[] = [];
  const bus: ProgressiveWidgetBus = {
    emit(event, payload) {
      events.push({ type: event, payload: payload as Record<string, unknown> });
    },
  };
  return { bus, events };
}

const RUN_ID = 'run-1';

function chunkOf(events: EmittedEvent[], index: number): Record<string, unknown> {
  return events.filter((event) => event.type === 'agent.widget.stream')[index]?.payload ?? {};
}

describe('ProgressiveWidgetPainter', () => {
  it('ignores fragments from tools that are not painted', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    const painted = await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-1',
      name: 'read_file',
      argumentsDelta: '{"path":"a.ts"}',
    });

    expect(painted).toBe(false);
    expect(events).toHaveLength(0);
  });

  it('announces the placeholder as soon as the title is readable', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-1',
      name: 'zavorth_show_widget',
      argumentsDelta: '{"title":"Deploy Sta',
    });

    const first = chunkOf(events, 0);
    expect(first.widgetId).toBe('live_call-1');
    expect(first.progressive).toBe(true);
    expect(first.placeholderMessages).toBeDefined();
  });

  it('streams css and html channels as the widget code grows', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-2',
      name: 'zavorth_show_widget',
      argumentsDelta: '{"title":"Panel","widget_code":"<style>.a{color:red;padding:8px;font-size:14px}</style>',
    });
    await painter.observe(RUN_ID, {
      index: 0,
      argumentsDelta: '<div class=\\"a\\">Deploy status content that is long enough to paint</div>',
    });

    const chunks = events.filter((event) => event.type === 'agent.widget.stream').map((e) => e.payload);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.some((chunk) => typeof chunk.css === 'string' && chunk.css.includes('.a'))).toBe(true);
    expect(chunks.some((chunk) => typeof chunk.html === 'string' && chunk.html.includes('Deploy status'))).toBe(true);
  });

  it('does not emit for growth below the channel threshold', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-3',
      name: 'zavorth_show_widget',
      argumentsDelta: '{"title":"Panel","widget_code":"<div>hi',
    });

    const chunks = events.filter((event) => event.type === 'agent.widget.stream');
    expect(chunks).toHaveLength(1); // only the announcement
  });

  it('carries the requested motion token in the stream payload', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-4',
      name: 'zavorth_show_widget',
      argumentsDelta: '{"title":"Panel","motion":"reveal","widget_code":"<style>.a{color:red;padding:8px;font-size:14px}</style>',
    });

    const chunks = events.filter((event) => event.type === 'agent.widget.stream').map((e) => e.payload);
    expect(chunks.some((chunk) => (chunk.motion as { token?: string } | undefined)?.token === 'reveal')).toBe(true);
  });

  it('keeps sessions independent per tool call index', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, { index: 0, id: 'call-a', name: 'zavorth_show_widget', argumentsDelta: '{"title":"A"' });
    await painter.observe(RUN_ID, { index: 1, id: 'call-b', name: 'zavorth_show_widget', argumentsDelta: '{"title":"B"' });

    const ids = events.map((event) => event.payload.widgetId);
    expect(ids).toContain('live_call-a');
    expect(ids).toContain('live_call-b');
  });

  it('forgets the session on finish', async () => {
    const { bus, events } = fakeBus();
    const painter = new ProgressiveWidgetPainter(bus);

    await painter.observe(RUN_ID, { index: 0, id: 'call-5', name: 'zavorth_show_widget', argumentsDelta: '{"title":"A"' });
    painter.finish(RUN_ID, 0);
    await painter.observe(RUN_ID, { index: 0, id: 'call-5', name: 'zavorth_show_widget', argumentsDelta: '{"title":"B"' });

    const chunks = events.filter((event) => event.type === 'agent.widget.stream');
    expect(chunks).toHaveLength(2); // a fresh session announces again
  });

  it('is inert without a bus', async () => {
    const painter = new ProgressiveWidgetPainter(null);

    const painted = await painter.observe(RUN_ID, {
      index: 0,
      id: 'call-6',
      name: 'zavorth_show_widget',
      argumentsDelta: '{"title":"Panel"}',
    });

    expect(painted).toBe(true);
  });
});
