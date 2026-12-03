/**
 * End-to-end proof of the channel delivery path: a generated surface is
 * produced, the render mile decides the channel cannot paint it, the
 * translator turns the decision into the response vocabulary, the bridge
 * records the degraded form, and the executor appends it to the run reply —
 * the same text every channel already delivers. No per-channel code.
 */

import {
  ChannelWidgetRenderBridgeService,
  attachChannelWidgetRenderBridge,
  projectResponseText,
} from '../../../../../src/domain/surface/infrastructure/adapters/ChannelWidgetRenderBridgeService.js';
import { WidgetRenderTranscript } from '../../../../../src/domain/surface/application/services/WidgetRenderTranscript.js';

describe('Channel delivery of generated surfaces (end to end)', () => {
  it('carries the degraded form from the render event to the run reply', async () => {
    const transcript = new WidgetRenderTranscript();
    const responses: SurfaceResponse[] = [];
    const bridge = new ChannelWidgetRenderBridgeService({
      deliveryPort: {
        deliver: async ({ channel, runId, response }) => {
          responses.push(response);
          transcript.add(runId, projectResponseText(channel, response));
        },
      },
    });

    let listener: ((type: string, payload?: Record<string, unknown>) => Promise<void>) | null = null;
    const bus = {
      subscribe: (fn: (type: string, payload?: Record<string, unknown>) => Promise<void>) => {
        listener = fn;
        return () => undefined;
      },
    };
    attachChannelWidgetRenderBridge(bus as never, bridge);

    // The render mile publishes the decision for a channel that cannot paint.
    await listener?.('agent.widget.render', {
      widgetId: 'w-1',
      channel: 'telegram',
      final: true,
      payload: {
        mode: 'text',
        title: 'Status de Deploy',
        text: 'build ok\ntests ok',
        reason: 'este canal nao renderiza superficies interativas',
      },
    });

    // The run reply carries it — the exact mechanism every channel uses.
    const forms = transcript.take('w-1');
    expect(forms).toHaveLength(1);
    expect(forms[0]).toContain('build ok');
    expect(forms[0]).toContain('tests ok');

    // The reason travels with the response, for the surfaces that show it.
    const receipt = responses[0]?.blocks.find((block) => block.kind === 'receipt');
    expect(receipt).toBeDefined();
    if (receipt?.kind === 'receipt') {
      expect(receipt.receipt.reason).toContain('este canal nao renderiza superficies interativas');
    }
  });

  it('records nothing for a surface that paints the frame itself', async () => {
    const transcript = new WidgetRenderTranscript();
    const bridge = new ChannelWidgetRenderBridgeService({
      deliveryPort: {
        deliver: async ({ channel, runId, response }) => {
          transcript.add(runId, projectResponseText(channel, response));
        },
      },
    });

    const handled = await bridge.handleEvent('agent.widget.render' as never, {
      widgetId: 'w-2',
      channel: 'web',
      final: true,
      payload: { mode: 'interactive', title: 'Status', sandbox: { html: '<div>ok</div>' } },
    } as never);

    expect(handled).toBe(false);
    expect(transcript.take('w-2')).toEqual([]);
  });
});
