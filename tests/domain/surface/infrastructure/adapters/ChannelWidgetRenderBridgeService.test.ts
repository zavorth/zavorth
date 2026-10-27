import {
  ChannelWidgetRenderBridgeService,
  attachChannelWidgetRenderBridge,
} from '../../../../../src/domain/surface/infrastructure/adapters/ChannelWidgetRenderBridgeService.js';

type Delivered = { channel: string; sessionId: string | null; text: string };

function harness(): {
  bridge: ChannelWidgetRenderBridgeService;
  delivered: Delivered[];
} {
  const delivered: Delivered[] = [];
  const bridge = new ChannelWidgetRenderBridgeService({
    deliveryPort: {
      deliver: async ({ channel, sessionId, response }) => {
        const firstBlock = response.blocks[0];
        const text = firstBlock && firstBlock.kind === 'text' ? firstBlock.text : '';
        delivered.push({ channel, sessionId, text });
      },
    },
  });
  return { bridge, delivered };
}

function envelope(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    widgetId: 'w-1',
    channel: 'telegram',
    sessionId: 'chat-1',
    final: true,
    payload: {
      mode: 'text',
      title: 'Deploy Status',
      text: 'build ok',
      reason: 'visual indisponivel neste canal',
      sandbox: { html: '<div>build ok</div>' },
    },
    ...overrides,
  };
}

describe('ChannelWidgetRenderBridgeService', () => {
  it('delivers the text form on a channel that cannot render', async () => {
    const { bridge, delivered } = harness();

    const handled = await bridge.handleEvent(
      'agent.widget.render' as never,
      envelope() as never,
    );

    expect(handled).toBe(true);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.channel).toBe('telegram');
    expect(delivered[0]?.sessionId).toBe('chat-1');
    expect(delivered[0]?.text).toContain('build ok');
  });

  it('skips a channel that paints the frame itself', async () => {
    const { bridge, delivered } = harness();

    const handled = await bridge.handleEvent(
      'agent.widget.render' as never,
      envelope({ channel: 'web' }) as never,
    );

    expect(handled).toBe(false);
    expect(delivered).toHaveLength(0);
  });

  it('skips when the channel is unknown', async () => {
    const { bridge, delivered } = harness();

    const handled = await bridge.handleEvent(
      'agent.widget.render' as never,
      envelope({ channel: null }) as never,
    );

    expect(handled).toBe(false);
    expect(delivered).toHaveLength(0);
  });

  it('ignores events that are not render events', async () => {
    const { bridge, delivered } = harness();

    const handled = await bridge.handleEvent('agent.stream.tool' as never, envelope() as never);

    expect(handled).toBe(false);
    expect(delivered).toHaveLength(0);
  });

  it('reports delivery failure without throwing', async () => {
    const bridge = new ChannelWidgetRenderBridgeService({
      deliveryPort: {
        deliver: async () => {
          throw new Error('channel refused');
        },
      },
    });

    const handled = await bridge.handleEvent(
      'agent.widget.render' as never,
      envelope({ channel: 'whatsapp' }) as never,
    );

    expect(handled).toBe(false);
  });

  it('attaches to a runtime bus and unsubscribes', async () => {
    const { bridge, delivered } = harness();
    let listener: ((type: string, payload?: Record<string, unknown>) => Promise<void>) | null = null;
    const bus = {
      subscribe: (fn: (type: string, payload?: Record<string, unknown>) => Promise<void>) => {
        listener = fn;
        return () => {
          listener = null;
        };
      },
    };

    const unsubscribe = attachChannelWidgetRenderBridge(bus as never, bridge);
    await listener?.('agent.widget.render', envelope());
    expect(delivered).toHaveLength(1);

    unsubscribe();
    expect(listener).toBeNull();
  });
});
