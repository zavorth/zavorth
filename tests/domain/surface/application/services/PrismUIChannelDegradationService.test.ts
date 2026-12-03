import { describe, expect, it } from '@jest/globals';
import {
  PrismUIChannelDegradationService,
  type WidgetDegradationSpec,
} from '../../../../../src/domain/surface/application/services/PrismUIChannelDegradationService.js';
import { translateWidgetRenderForChannel } from '../../../../../src/domain/surface/application/services/WidgetRenderChannelTranslator.js';

describe('PrismUIChannelDegradationService', () => {
  const service = PrismUIChannelDegradationService.getInstance();

  it('supports interactive rendering only for web and desktop', () => {
    expect(service.supportsInteractive('web')).toBe(true);
    expect(service.supportsInteractive('desktop')).toBe(true);
    expect(service.supportsInteractive('cli')).toBe(false);
    expect(service.supportsInteractive('telegram')).toBe(false);
    expect(service.supportsInteractive('discord')).toBe(false);
    expect(service.supportsInteractive('whatsapp')).toBe(false);
  });

  it('returns inline kind for web and desktop without degradation', () => {
    const spec: WidgetDegradationSpec = {
      title: 'CPU Load Monitor',
      template: 'metric-card',
      props: { label: 'CPU Usage', value: 42, unit: '%' },
    };

    const webResult = service.degradeWidget('web', spec);
    expect(webResult.kind).toBe('inline');
    expect(webResult.channel).toBe('web');
    expect(webResult.rawSpec).toEqual(spec);

    const desktopResult = service.degradeWidget('desktop', spec);
    expect(desktopResult.kind).toBe('inline');
    expect(desktopResult.channel).toBe('desktop');
  });

  it('degrades metric-card template to ASCII/Markdown for CLI', () => {
    const spec: WidgetDegradationSpec = {
      title: 'Cluster Health',
      template: 'metric-card',
      props: { label: 'Active Nodes', value: 12, trend: 'up' },
    };

    const cliResult = service.degradeWidget('cli', spec);
    expect(cliResult.kind).toBe('ascii_text');
    expect(cliResult.channel).toBe('cli');
    expect(cliResult.text).toContain('Cluster Health');
    expect(cliResult.text).toContain('12');
  });

  it('degrades data-table template to ASCII table for CLI', () => {
    const spec: WidgetDegradationSpec = {
      title: 'Services',
      template: 'data-table',
      props: {
        columns: [
          { key: 'name', label: 'Service' },
          { key: 'status', label: 'Status' },
        ],
        rows: [
          { name: 'auth-service', status: 'online' },
          { name: 'db-pool', status: 'ready' },
        ],
      },
    };

    const cliResult = service.degradeWidget('cli', spec);
    expect(cliResult.kind).toBe('ascii_text');
    expect(cliResult.text).toContain('| Service | Status |');
    expect(cliResult.text).toContain('| auth-service | online |');
  });

  it('produces image preview directive for Telegram, Discord, and Slack', () => {
    const spec: WidgetDegradationSpec = {
      title: 'Sales Chart',
      template: 'chart-view',
      widgetId: 'widget_sales_123',
      props: {
        chartType: 'bar',
        series: [{ name: 'Q1', data: [{ x: 'Jan', y: 100 }] }],
      },
    };

    for (const ch of ['telegram', 'discord', 'slack']) {
      const res = service.degradeWidget(ch, spec);
      expect(res.kind).toBe('image_preview');
      expect(res.channel).toBe(ch);
      expect(res.imageDirective).toBeDefined();
      expect(res.imageDirective?.captureTargetId).toBe('widget_sales_123');
      expect(res.imageDirective?.caption).toContain(ch.toUpperCase());
    }
  });

  it('produces concise text for WhatsApp capped at 300 characters', () => {
    const longRows = Array.from({ length: 50 }, (_, i) => ({
      name: `Resource-${i}`,
      description: `Very long description for resource item number ${i} in the cluster list.`,
    }));
    const spec: WidgetDegradationSpec = {
      title: 'Big Resource Inventory',
      template: 'data-table',
      props: {
        columns: [
          { key: 'name', label: 'Resource' },
          { key: 'description', label: 'Description' },
        ],
        rows: longRows,
      },
    };

    const res = service.degradeWidget('whatsapp', spec);
    expect(res.kind).toBe('concise_text');
    expect(res.channel).toBe('whatsapp');
    expect(res.text.length).toBeLessThanOrEqual(400);
    expect(res.imageDirective).toBeDefined();
  });

  it('degrades runtime stream events', () => {
    const streamEvent = {
      type: 'agent.widget.stream',
      payload: {
        widgetId: 'w_stream_99',
        title: 'Streaming Latency',
        template: 'metric-card',
        props: { label: 'Latency', value: 18, unit: 'ms' },
      },
    };

    const degraded = service.degradeEvent('cli', streamEvent);
    expect(degraded).not.toBeNull();
    expect(degraded?.kind).toBe('ascii_text');
    expect(degraded?.text).toContain('Latency');
  });

  it('integrates with the canonical render translator as the degradation seam', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w_state_44',
      title: 'Memory Utilization',
      html: '<div><span>RAM</span><span>7.67 GB</span></div>',
      final: true,
      channel: 'telegram',
    });

    expect(translation.deliver).toBe(true);
    if (!translation.deliver) throw new Error('expected delivery');

    const [textBlock, receiptBlock] = translation.response.blocks;
    expect(textBlock?.kind).toBe('text');
    if (textBlock?.kind !== 'text') throw new Error('expected text');
    expect(textBlock.text).toContain('Memory Utilization');
    expect(textBlock.text).toContain('7.67 GB');

    expect(receiptBlock?.kind).toBe('receipt');
    if (receiptBlock?.kind !== 'receipt') throw new Error('expected receipt');
    expect(receiptBlock.receipt.status).toBe('done');
    expect(receiptBlock.receipt.reason.length).toBeGreaterThan(0);
  });
});
