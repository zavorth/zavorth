/**
 * Fabric job bridge for asynchronous media providers.
 *
 * `AsyncMediaJobGenerationLiveAdapter` speaks submit/poll/cancel in its own
 * vocabulary (MediaGenerationRequest in, AdapterGenerationOutput[] out). This
 * bridge translates that into the Fabric job protocol so long-running video
 * and audio providers run under the shared lifecycle (backoff, timeout,
 * cancellation) without rewriting the adapter.
 */

import type { FabricModality } from '../../domain/providers/infrastructure/fabric/AdapterFabricContract.js';
import type {
  ProviderJobAdapter,
  ProviderJobSnapshot,
  ProviderJobSubmission,
  ProviderJobSubmitInput,
} from '../../domain/providers/infrastructure/fabric/ProviderJobLifecycle.js';
import type { MediaGenerationModality } from '../../contracts/core/MediaGenerationContract.js';
import type { AsyncMediaJobGenerationLiveAdapter } from '../media/MediaGenerationLiveAdapters.js';

const FABRIC_TO_MEDIA_MODALITY: Partial<Record<FabricModality, MediaGenerationModality>> = {
  image: 'image',
  video: 'video',
  speech: 'audio',
  transcription: 'audio',
};

export class MediaJobFabricAdapter implements ProviderJobAdapter {
  public readonly providerId: string;
  private readonly adapter: AsyncMediaJobGenerationLiveAdapter;
  private readonly defaultModality: MediaGenerationModality;

  constructor(
    adapter: AsyncMediaJobGenerationLiveAdapter,
    providerId: string,
    defaultModality: MediaGenerationModality = 'video',
  ) {
    this.adapter = adapter;
    this.providerId = providerId;
    this.defaultModality = defaultModality;
  }

  public async submitJob(input: ProviderJobSubmitInput): Promise<ProviderJobSubmission> {
    const modality =
      (input.modality ? FABRIC_TO_MEDIA_MODALITY[input.modality] : undefined) ?? this.defaultModality;
    const submitted = await this.adapter.submitJob({
      prompt: input.prompt,
      modality,
      count: 1,
      sizeHint: input.sizeHint ?? null,
      providerHints: input.modelId ? { model: input.modelId } : null,
    });
    if (!submitted.jobId && submitted.outputs.length === 0) {
      throw new Error(`Provider "${this.providerId}" returned neither a job id nor immediate output.`);
    }
    return {
      jobId: submitted.jobId ?? '',
      immediateOutput: submitted.outputs.length > 0 ? submitted.outputs : undefined,
    };
  }

  public async pollStatus(jobId: string): Promise<ProviderJobSnapshot> {
    const snapshot = await this.adapter.pollStatus(jobId, { modality: this.defaultModality });
    return {
      state: snapshot.status,
      output: snapshot.outputs.length > 0 ? snapshot.outputs : undefined,
    };
  }

  public async cancelJob(jobId: string): Promise<void> {
    await this.adapter.cancelJob(jobId);
  }
}
