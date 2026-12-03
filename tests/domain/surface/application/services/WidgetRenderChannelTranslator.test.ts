import {
  translateWidgetRenderForChannel,
} from '../../../../../src/domain/surface/application/services/WidgetRenderChannelTranslator.js';

describe('translateWidgetRenderForChannel', () => {
  it('skips delivery for a channel that paints the frame itself', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w-1',
      title: 'Deploy Status',
      text: 'text form',
      final: true,
      channel: 'web',
    });

    expect(translation.deliver).toBe(false);
    if (translation.deliver) throw new Error('expected no delivery');
    expect(translation.reason).toContain('renders the frame');
  });

  it('skips delivery when the channel is unknown, never guessing', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w-2',
      title: 'Deploy Status',
      text: 'text form',
      final: true,
      channel: null,
    });

    expect(translation.deliver).toBe(false);
    if (translation.deliver) throw new Error('expected no delivery');
    expect(translation.reason).toContain('unknown');
  });

  it('delivers the text form with the reason for a channel that cannot render', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w-3',
      title: 'Deploy Status',
      text: 'build ok\ntests ok',
      reason: 'visual indisponivel neste canal',
      final: true,
      channel: 'telegram',
    });

    expect(translation.deliver).toBe(true);
    if (!translation.deliver) throw new Error('expected delivery');
    const blocks = translation.response.blocks;
    expect(blocks[0]?.kind).toBe('text');
    expect(blocks[1]?.kind).toBe('receipt');
    if (blocks[1]?.kind !== 'receipt') throw new Error('expected a receipt');
    expect(blocks[1].receipt.reason).toContain('visual indisponivel neste canal');
    expect(blocks[1].receipt.status).toBe('done');
  });

  it('degrades the generated markup when no text form was produced', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w-4',
      title: 'Deploy Status',
      html: '<div>build ok</div>',
      final: false,
      channel: 'telegram',
    });

    expect(translation.deliver).toBe(true);
    if (!translation.deliver) throw new Error('expected delivery');
    if (translation.response.blocks[0]?.kind !== 'text') throw new Error('expected text');
    expect(translation.response.blocks[0].text).toContain('build ok');
    if (translation.response.blocks[1]?.kind !== 'receipt') throw new Error('expected receipt');
    expect(translation.response.blocks[1].receipt.status).toBe('allowed');
  });

  it('marks previews and finals differently in the receipt', () => {
    const base = {
      widgetId: 'w-5',
      title: 'Deploy Status',
      text: 'partial',
    } as const;

    const preview = translateWidgetRenderForChannel({ ...base, final: false, channel: 'discord' });
    const final = translateWidgetRenderForChannel({ ...base, final: true, channel: 'discord' });

    if (preview.deliver && preview.response.blocks[1]?.kind === 'receipt') {
      expect(preview.response.blocks[1].receipt.status).toBe('allowed');
    }
    if (final.deliver && final.response.blocks[1]?.kind === 'receipt') {
      expect(final.response.blocks[1].receipt.status).toBe('done');
    }
  });

  it('carries the surface identity in the response', () => {
    const translation = translateWidgetRenderForChannel({
      widgetId: 'w-6',
      title: 'Deploy Status',
      text: 'build ok',
      final: true,
      channel: 'cli',
    });

    if (!translation.deliver) throw new Error('expected delivery');
    expect(translation.response.title).toBe('Deploy Status');
    expect(translation.response.intent).toBe('generic');
    expect(translation.response.blocks).toHaveLength(2);
  });
});
