import type {
  ZavorthPluginChannelAdapterBinding,
  ZavorthPluginMemoryBackendBinding,
  ZavorthPluginProviderBinding,
  ZavorthPluginSpecializedBinding,
} from '../../../contracts/core/PluginRuntimeContract.js';

export type PluginOsSpecializedAdapterBinding = ZavorthPluginSpecializedBinding & { pluginId: string };

/**
 * Host-side stores populated by the canonical Plugin OS wire pass.
 * Meeting resolves these snapshots lazily so later plugin loads become visible
 * without a second loader or provider registry.
 */
export type PluginOsWireAdapterStores = {
  channelAdapters: {
    register(adapter: ZavorthPluginChannelAdapterBinding & { pluginId: string }): void;
  };
  memoryBackends: {
    register(backend: ZavorthPluginMemoryBackendBinding & { pluginId: string }): void;
  };
  providers: {
    register(provider: ZavorthPluginProviderBinding & { pluginId: string }): void;
  };
  meetingAdapters: {
    register(adapter: PluginOsSpecializedAdapterBinding): void;
  };
  browserProviders: {
    register(adapter: PluginOsSpecializedAdapterBinding): void;
  };
  realtimeProviders: {
    register(adapter: PluginOsSpecializedAdapterBinding): void;
  };
  snapshot(): {
    channels: Array<ZavorthPluginChannelAdapterBinding & { pluginId: string }>;
    memoryBackends: Array<ZavorthPluginMemoryBackendBinding & { pluginId: string }>;
    providers: Array<ZavorthPluginProviderBinding & { pluginId: string }>;
    meetingAdapters: PluginOsSpecializedAdapterBinding[];
    browserProviders: PluginOsSpecializedAdapterBinding[];
    realtimeVoiceProviders: PluginOsSpecializedAdapterBinding[];
    transcriptionProviders: PluginOsSpecializedAdapterBinding[];
    ttsProviders: PluginOsSpecializedAdapterBinding[];
  };
};

const REALTIME_PROVIDER_KINDS = new Set(['realtime_voice', 'transcription', 'tts']);

export function createPluginOsWireAdapterStores(): PluginOsWireAdapterStores {
  const channels = new Map<string, ZavorthPluginChannelAdapterBinding & { pluginId: string }>();
  const memory = new Map<string, ZavorthPluginMemoryBackendBinding & { pluginId: string }>();
  const providers = new Map<string, ZavorthPluginProviderBinding & { pluginId: string }>();
  const meetingAdapters = new Map<string, PluginOsSpecializedAdapterBinding>();
  const browserProviders = new Map<string, PluginOsSpecializedAdapterBinding>();
  const realtimeProviders = new Map<string, PluginOsSpecializedAdapterBinding>();

  return {
    channelAdapters: {
      register(adapter) {
        const id = String(adapter?.id || adapter?.capabilityId || '').trim();
        if (!id) return;
        channels.set(`${adapter.pluginId}:${id}`, { ...adapter });
      },
    },
    memoryBackends: {
      register(backend) {
        const id = String(backend?.id || backend?.capabilityId || '').trim();
        if (!id) return;
        memory.set(`${backend.pluginId}:${id}`, { ...backend });
      },
    },
    providers: {
      register(provider) {
        const id = String(provider?.id || provider?.name || provider?.capabilityId || '').trim();
        if (!id) return;
        providers.set(`${provider.pluginId}:${id}`, { ...provider });
      },
    },
    meetingAdapters: {
      register(adapter) {
        const id = String(adapter?.id || adapter?.capabilityId || '').trim();
        if (!id || adapter.kind !== 'meeting') return;
        meetingAdapters.set(`${adapter.pluginId}:${id}`, { ...adapter });
      },
    },
    browserProviders: {
      register(adapter) {
        const id = String(adapter?.id || adapter?.capabilityId || '').trim();
        if (!id || adapter.kind !== 'browser') return;
        browserProviders.set(`${adapter.pluginId}:${id}`, { ...adapter });
      },
    },
    realtimeProviders: {
      register(adapter) {
        const id = String(adapter?.id || adapter?.capabilityId || '').trim();
        if (!id || !REALTIME_PROVIDER_KINDS.has(adapter.kind)) return;
        realtimeProviders.set(`${adapter.pluginId}:${adapter.kind}:${id}`, { ...adapter });
      },
    },
    snapshot() {
      const realtime = Array.from(realtimeProviders.values());
      return {
        channels: Array.from(channels.values()),
        memoryBackends: Array.from(memory.values()),
        providers: Array.from(providers.values()),
        meetingAdapters: Array.from(meetingAdapters.values()),
        browserProviders: Array.from(browserProviders.values()),
        realtimeVoiceProviders: realtime.filter((binding) => binding.kind === 'realtime_voice'),
        transcriptionProviders: realtime.filter((binding) =>
          binding.kind === 'transcription' && hasRealtimeCapability(binding, 'streaming')
        ),
        ttsProviders: realtime.filter((binding) =>
          binding.kind === 'tts' && hasRealtimeCapability(binding, 'pcm16')
        ),
      };
    },
  };
}

function hasRealtimeCapability(
  binding: PluginOsSpecializedAdapterBinding,
  capability: 'streaming' | 'pcm16',
): boolean {
  const realtime = binding.metadata?.realtime;
  return Boolean(realtime) && typeof realtime === 'object' && !Array.isArray(realtime) &&
    (realtime as Record<string, unknown>)[capability] === true;
}
