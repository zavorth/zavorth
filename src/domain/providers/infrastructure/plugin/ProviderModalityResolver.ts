/**
 * Normalizes declarative modality bindings for a provider plugin.
 *
 * Plugins that predate modality declarations stay valid: when `modalities` is
 * absent the resolver derives a single chat binding from the top-level
 * protocol/baseUrl/defaultModel fields. Declared bindings inherit the same
 * metadata defaults, so a provider file never repeats connection data.
 *
 * The resolver is a pure function and a boundary check: it throws when a
 * plugin declares an unknown modality or a binding without a protocol, so a
 * broken provider fails at registration instead of at request time.
 */

import type {
  ProviderDeliveryMode,
  ProviderInputKind,
  ProviderModality,
  ProviderModalityBinding,
  ProviderPluginMetadata,
} from './ProviderPluginSeam.js';

type ModalityDefaults = {
  inputs: ProviderInputKind[];
  delivery: ProviderDeliveryMode;
};

const MODALITY_DEFAULTS: Record<ProviderModality, ModalityDefaults> = {
  chat: { inputs: ['text'], delivery: 'stream' },
  image: { inputs: ['text'], delivery: 'sync' },
  video: { inputs: ['text', 'image'], delivery: 'job' },
  speech: { inputs: ['text'], delivery: 'sync' },
  transcription: { inputs: ['audio', 'file'], delivery: 'sync' },
  embedding: { inputs: ['text'], delivery: 'sync' },
};

/**
 * Resolve every modality a plugin exposes, always including chat.
 * Returned bindings are fully populated (inputs, delivery, streaming, endpoint).
 */
export function resolveProviderModalities(metadata: ProviderPluginMetadata): ProviderModalityBinding[] {
  const declared = metadata.modalities ?? [];
  const normalized = declared.map((binding) => normalizeBinding(metadata, binding));

  if (normalized.some((binding) => binding.modality === 'chat')) {
    return normalized;
  }

  return [
    normalizeBinding(metadata, { modality: 'chat', protocol: metadata.protocol }),
    ...normalized,
  ];
}

function normalizeBinding(
  metadata: ProviderPluginMetadata,
  binding: ProviderModalityBinding,
): ProviderModalityBinding {
  const defaults = MODALITY_DEFAULTS[binding.modality];
  if (!defaults) {
    throw new Error(
      `Provider plugin "${metadata.id}" declares unknown modality "${String(binding.modality)}".`,
    );
  }
  if (!binding.protocol) {
    throw new Error(
      `Provider plugin "${metadata.id}" modality "${binding.modality}" requires a protocol.`,
    );
  }

  const streamingFromMetadata =
    metadata.capabilities?.streaming !== false && metadata.streamingMode !== 'unsupported';
  const inputs = binding.inputs?.length
    ? binding.inputs
    : [...defaults.inputs, ...(binding.modality === 'chat' && metadata.capabilities?.vision ? ['image' as const] : [])];
  const canStream = binding.modality !== 'chat' || streamingFromMetadata;
  const delivery = binding.delivery
    ?? (defaults.delivery === 'stream' && !canStream ? 'sync' : defaults.delivery);
  const streaming = binding.streaming ?? (delivery === 'stream' && canStream);

  return {
    ...binding,
    baseUrl: binding.baseUrl ?? metadata.baseUrl ?? null,
    defaultModel: binding.defaultModel ?? metadata.defaultModel,
    inputs,
    delivery,
    streaming,
  };
}
