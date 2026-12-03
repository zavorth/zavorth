import { createPluginOsWireAdapterStores } from '../../../../src/domain/ecosystem/application/PluginOsWireAdapterStores.js';

describe('PluginOsWireAdapterStores', () => {
  it('retains meeting adapters and rejects other specialized kinds', () => {
    const stores = createPluginOsWireAdapterStores();
    stores.meetingAdapters.register({
      pluginId: 'google-meet',
      kind: 'meeting',
      id: 'google-meet',
      capabilityId: 'meeting.google-meet',
      handler: async () => ({ ok: true }),
    });
    stores.meetingAdapters.register({
      pluginId: 'search-exa',
      kind: 'web_search',
      id: 'not-a-meeting',
      capabilityId: 'search.exa',
      handler: async () => ({ ok: true }),
    });

    expect(stores.snapshot().meetingAdapters).toEqual([
      expect.objectContaining({
        pluginId: 'google-meet',
        kind: 'meeting',
        id: 'google-meet',
      }),
    ]);
  });

  it('retains specialized browser providers and rejects other kinds', () => {
    const stores = createPluginOsWireAdapterStores();
    stores.browserProviders.register({
      pluginId: 'browser-playwright',
      kind: 'browser',
      id: 'shared-runtime',
      capabilityId: 'browser.runtime',
      handler: async () => ({ ok: true }),
    });
    stores.browserProviders.register({
      pluginId: 'google-meet',
      kind: 'meeting',
      id: 'not-a-browser',
      capabilityId: 'meeting.google-meet',
      handler: async () => ({ ok: true }),
    });

    expect(stores.snapshot().browserProviders).toEqual([
      expect.objectContaining({
        pluginId: 'browser-playwright',
        kind: 'browser',
        id: 'shared-runtime',
      }),
    ]);
  });

  it('retains realtime voice, streaming transcription, and TTS bindings for Meeting discovery', () => {
    const stores = createPluginOsWireAdapterStores();
    const bindings = [
      { kind: 'realtime_voice' as const, id: 'voice', metadata: { realtime: { voice: true } } },
      { kind: 'transcription' as const, id: 'stt', metadata: { realtime: { streaming: true } } },
      { kind: 'tts' as const, id: 'tts', metadata: { realtime: { pcm16: true } } },
      { kind: 'transcription' as const, id: 'file-only', metadata: { pack: 'media' } },
    ];
    for (const binding of bindings) {
      stores.realtimeProviders.register({
        ...binding,
        pluginId: 'speech-plugin',
        capabilityId: `speech.${binding.id}`,
        handler: async () => ({ ok: true }),
      });
    }
    stores.realtimeProviders.register({
      pluginId: 'search-exa',
      kind: 'web_search',
      id: 'not-speech',
      capabilityId: 'search.exa',
      handler: async () => ({ ok: true }),
    });

    expect(stores.snapshot()).toMatchObject({
      realtimeVoiceProviders: [expect.objectContaining({ id: 'voice', kind: 'realtime_voice' })],
      transcriptionProviders: [expect.objectContaining({ id: 'stt', kind: 'transcription' })],
      ttsProviders: [expect.objectContaining({ id: 'tts', kind: 'tts' })],
    });
  });
});
