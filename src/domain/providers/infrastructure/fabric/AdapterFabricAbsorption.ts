/**
 * Universal Adapter Fabric — absorption of the existing modality registries.
 *
 * Voice (TTS), transcription (STT) and media generation already have working
 * registries and adapters. These helpers register them in the Fabric as
 * descriptors without changing how each subsystem executes: the descriptor
 * carries the adapter instance, and callers keep using each modality's own
 * contract. Modality registries stay authoritative; the Fabric indexes them.
 */

import type {
  FabricAdapterDescriptor,
  FabricModality,
} from './AdapterFabricContract.js';
import type { AdapterFabricRegistry } from './AdapterFabricRegistry.js';
import type {
  IMediaGenerationAdapter,
  MediaGenerationModality,
} from '../../../../contracts/core/MediaGenerationContract.js';
import type { ISpeechSynthesisAdapter } from '../../../channels/infrastructure/adapters/speech/tts/SpeechSynthesisContract.js';
import type { ISpeechTranscriptionAdapter } from '../../../channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import { AsyncMediaJobGenerationLiveAdapter } from '../../../channels/infrastructure/adapters/media/MediaGenerationLiveAdapters.js';
import { MediaJobFabricAdapter } from './MediaJobFabricAdapter.js';

const MEDIA_TO_FABRIC_MODALITY: Record<MediaGenerationModality, FabricModality> = {
  image: 'image',
  video: 'video',
  audio: 'speech',
};

/** Descriptor for one voice (text-to-speech) adapter. */
export function describeSpeechSynthesisAdapter(
  adapter: ISpeechSynthesisAdapter,
): FabricAdapterDescriptor {
  return {
    adapterId: `speech:${adapter.providerId}`,
    providerId: adapter.providerId,
    modality: 'speech',
    delivery: 'sync',
    inputs: ['text'],
    modelId: adapter.modelId,
    adapter,
    metadata: {
      transport: adapter.transport,
      registry: 'tts',
      ...(adapter.meetingCapabilities ? { meeting: adapter.meetingCapabilities } : {}),
    },
  };
}

/** Descriptor for one transcription (speech-to-text) adapter. */
export function describeSpeechTranscriptionAdapter(
  adapter: ISpeechTranscriptionAdapter,
): FabricAdapterDescriptor {
  return {
    adapterId: `transcription:${adapter.providerId}`,
    providerId: adapter.providerId,
    modality: 'transcription',
    delivery: adapter.transport === 'websocket' ? 'stream' : 'sync',
    inputs: ['audio', 'file'],
    modelId: adapter.modelId,
    adapter,
    metadata: {
      transport: adapter.transport,
      registry: 'stt',
      ...(adapter.meetingCapabilities ? { meeting: adapter.meetingCapabilities } : {}),
    },
  };
}

/**
 * Descriptors for one media generation adapter — one per supported modality.
 * Async job adapters register as `delivery: 'job'` with a Fabric job bridge;
 * direct adapters register as `delivery: 'sync'`.
 */
export function describeMediaGenerationAdapter(
  adapter: IMediaGenerationAdapter,
): FabricAdapterDescriptor[] {
  const jobCapable = isJobCapableMediaAdapter(adapter);
  return adapter.supportedModalities.map((modality) => {
    const fabricModality = MEDIA_TO_FABRIC_MODALITY[modality];
    return {
      adapterId: `${fabricModality}:${adapter.adapterId}`,
      providerId: adapter.adapterId,
      modality: fabricModality,
      delivery: jobCapable ? 'job' : 'sync',
      inputs: ['text'],
      modelId: null,
      adapter,
      job: jobCapable ? new MediaJobFabricAdapter(adapter, adapter.adapterId, modality) : null,
      metadata: {
        adapterFamily: jobCapable ? 'async-job' : 'direct',
        sourceModality: modality,
      },
    } satisfies FabricAdapterDescriptor;
  });
}

/** Absorbs a batch of voice adapters; returns how many descriptors were added. */
export function absorbSpeechSynthesisAdapters(
  fabric: AdapterFabricRegistry,
  adapters: readonly ISpeechSynthesisAdapter[],
): number {
  for (const adapter of adapters) {
    fabric.register(describeSpeechSynthesisAdapter(adapter));
  }
  return adapters.length;
}

/** Absorbs a batch of transcription adapters; returns how many were added. */
export function absorbSpeechTranscriptionAdapters(
  fabric: AdapterFabricRegistry,
  adapters: readonly ISpeechTranscriptionAdapter[],
): number {
  for (const adapter of adapters) {
    fabric.register(describeSpeechTranscriptionAdapter(adapter));
  }
  return adapters.length;
}

/**
 * Absorbs a batch of media generation adapters, dispatching each one between
 * the direct (sync) and async-job shapes. Returns the number of descriptors.
 */
export function absorbMediaGenerationAdapters(
  fabric: AdapterFabricRegistry,
  adapters: readonly IMediaGenerationAdapter[],
): number {
  let registered = 0;
  for (const adapter of adapters) {
    const descriptors = describeMediaGenerationAdapter(adapter);
    fabric.registerMany(descriptors);
    registered += descriptors.length;
  }
  return registered;
}

function isJobCapableMediaAdapter(
  adapter: IMediaGenerationAdapter,
): adapter is AsyncMediaJobGenerationLiveAdapter {
  const candidate = adapter as Partial<AsyncMediaJobGenerationLiveAdapter>;
  return (
    typeof candidate.submitJob === 'function' &&
    typeof candidate.pollStatus === 'function' &&
    typeof candidate.cancelJob === 'function'
  );
}
