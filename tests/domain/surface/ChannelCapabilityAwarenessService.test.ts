import { buildModelsSurfaceResponseExample } from '../../../src/domain/surface/application/surface-response/SurfaceResponseExamples.js';
import { ZavorthChannelCapabilityAwarenessService } from '../../../src/domain/channels/application/capabilities/ZavorthChannelCapabilityAwarenessService.js';
import { ChannelCapabilityEvidenceStore } from '../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthChannelCapabilityAwarenessService', () => {
  const now = () => new Date('2026-05-12T10:00:00.000Z');

  it('defines required channel capabilities without privileging Telegram', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });

    const snapshot = service.buildSnapshot();

    expect(snapshot.status).toBe('ready');
    expect(snapshot.phase).toBe('checkpoint-7-channel-capability-awareness');
    expect(snapshot.summary).toMatchObject({
      requiredProfiles: 7,
      allRequiredChannelsCovered: true,
      isPrivilegedSurface: false,
      failedChecks: 0,
    });
    expect(snapshot.profiles.map((profile) => profile.channel)).toEqual(expect.arrayContaining([
      'telegram',
      'discord',
      'whatsapp',
      'signal',
      'imessage',
      'cli',
      'web',
    ]));
  });

  it('derives the required sensory mesh from channel descriptors and answers modality queries (open mesh)', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });

    const snapshot = service.buildSnapshot();
    expect(snapshot.profiles.length).toBeGreaterThan(0);
    for (const profile of snapshot.profiles) {
      expect(profile.sensoryMesh.supportedModalities.length).toBeGreaterThan(0);
      expect(profile.sensoryMesh.streamingEnabled).toBe(true);
    }

    expect(service.channelsByModality('interactive_cards')).toEqual(['telegram', 'discord', 'web']);
    expect(service.channelsByModality('rich_canvas')).toEqual(['web']);
    expect(service.channelsByModality('headless_signals')).toEqual(
      expect.arrayContaining(['cli', 'whatsapp', 'email']),
    );
    expect(service.channelSupportsModality('telegram', 'voice_duplex')).toBe(true);
    expect(service.channelSupportsModality('discord', 'voice_duplex')).toBe(false);
    expect(service.channelSupportsModality('unknown-channel', 'streaming_text')).toBe(false);
  });

  it('adapts the same models response to Telegram inline buttons', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });

    const adapted = service.adaptResponse('telegram', buildModelsSurfaceResponseExample());

    expect(adapted.status).toBe('native');
    expect(adapted.nativeMode).toBe('telegram_inline_keyboard');
    expect(adapted.capabilityUsed.nativeButtons).toBe(true);
    expect((asPartial(adapted.rendered.native)).replyMarkup.inline_keyboard.flat()).toEqual([
      expect.objectContaining({ text: 'Gemini', callback_data: '/model gemini' }),
      expect.objectContaining({ text: 'OpenAI', callback_data: '/model openai' }),
      expect.objectContaining({ text: 'Gemma', callback_data: '/model gemma-2-27b-it' }),
    ]);
  });

  it('adapts the same models response to Discord components safely', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });

    const adapted = service.adaptResponse('discord', buildModelsSurfaceResponseExample());

    expect(adapted.status).toBe('native');
    expect(adapted.nativeMode).toBe('discord_components');
    expect(adapted.capabilityUsed.nativeButtons).toBe(true);
    expect((asPartial(adapted.rendered.native)).allowedMentions).toEqual({ parse: [] });
    expect((asPartial(adapted.rendered.native)).components[0].components).toEqual([
      expect.objectContaining({ label: 'Gemini' }),
      expect.objectContaining({ label: 'OpenAI' }),
      expect.objectContaining({ label: 'Gemma' }),
    ]);
  });

  it('uses structured text fallback for WhatsApp, Signal and iMessage', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });

    for (const channel of ['whatsapp', 'signal', 'imessage'] as const) {
      const adapted = service.adaptResponse(channel, buildModelsSurfaceResponseExample());

      expect(adapted.status).toBe('fallback');
      expect(adapted.nativeMode).toBe('structured_text_fallback');
      expect(adapted.rendered.native).toBeNull();
      expect(adapted.rendered.text).toContain('/model gemini');
      expect(adapted.capabilityUsed.fallbackText).toBe(true);
    }
  });

  it('keeps CLI dense and Web/API projected from the same response', () => {
    const service = new ZavorthChannelCapabilityAwarenessService({ now });
    const response = buildModelsSurfaceResponseExample();

    const cli = service.adaptResponse('cli', response);
    const web = service.adaptResponse('web', response);

    expect(cli.nativeMode).toBe('dense_cli');
    expect(cli.capabilityUsed.denseTable).toBe(true);
    expect(cli.rendered.text).toContain('Provider');
    expect(web.nativeMode).toBe('web_api_payload');
    expect(web.status).toBe('projection');
    expect(web.capabilityUsed.webPayload).toBe(true);
    expect(web.rendered.actions.length).toBeGreaterThan(0);
  });

  it('probes channel capabilities safely without side effects or user chat mutations', async () => {
    const cleanStore = new ChannelCapabilityEvidenceStore({
      dbPath: ':memory:',
      now,
    });
    cleanStore.registerCapabilityProbe('telegram', async () => [
      { affordanceId: 'reactions', available: true, reason: 'verified read', confidence: 0.9 },
    ]);
    const service = new ZavorthChannelCapabilityAwarenessService({ now, evidenceStore: cleanStore });
    const probeResult = await service.probeChannel('telegram', { chatId: 'chat-abc' });

    expect(probeResult.channel).toBe('telegram');
    expect(probeResult.chatId).toBe('chat-abc');
    expect(probeResult.affordancesProbed).toBeGreaterThan(0);
    expect(probeResult.safetyGuarantees.zeroSideEffects).toBe(true);
    expect(probeResult.safetyGuarantees.userChatMutationsAvoided).toBe(true);

    const evidenceStore = service.getCapabilityEvidenceStore();
    const resolved = evidenceStore.resolveAffordance('telegram', 'reactions', 'chat-abc');
    expect(resolved.available).toBe(true);
    expect(resolved.source).toBe('probed');
  });
});
