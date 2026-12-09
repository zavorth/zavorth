import { z } from 'zod';
import { randomUUID } from 'node:crypto';

export const MEDIA_MODALITIES = ['image', 'video', 'music'] as const;
export type MediaModality = (typeof MEDIA_MODALITIES)[number];

export const MediaGenerationRequestSchema = z.object({
  modality: z.enum(MEDIA_MODALITIES),
  prompt: z.string().min(1).max(4000),
  providerId: z.string().min(1).optional(),
  aspectRatio: z.string().min(1).optional(),
  durationSeconds: z.number().int().min(1).max(300).optional(),
  seed: z.number().int().optional(),
});

export type MediaGenerationRequest = z.infer<typeof MediaGenerationRequestSchema>;

export interface MediaGenerationArtifact {
  readonly id: string;
  readonly modality: MediaModality;
  readonly providerId: string;
  readonly status: 'queued' | 'completed' | 'degraded';
  readonly prompt: string;
  readonly mimeType: string;
  readonly outputUrl: string | null;
  readonly createdAt: string;
  readonly notes: string;
}

export interface IMediaGenerationAdapter {
  readonly id: string;
  readonly label: string;
  readonly supportedModalities: readonly MediaModality[];
  readonly isLocal: boolean;
  generate(request: MediaGenerationRequest): Promise<MediaGenerationArtifact>;
}

/**
 * Provider-agnostic multimodal media generation orchestrator (image, video, music).
 * Adapters are pluggable so local pipelines (ComfyUI, MusicGen, FFmpeg) and cloud
 * providers share one governed contract with zero vendor lock-in.
 */
export class MultimodalMediaGenerationService {
  private readonly adapters = new Map<string, IMediaGenerationAdapter>();

  public registerAdapter(adapter: IMediaGenerationAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  public listAdapters(modality?: MediaModality): readonly IMediaGenerationAdapter[] {
    const all = Array.from(this.adapters.values());
    if (!modality) return all;
    return all.filter((a) => a.supportedModalities.includes(modality));
  }

  public resolveAdapter(modality: MediaModality, preferredProviderId?: string): IMediaGenerationAdapter | null {
    if (preferredProviderId) {
      const explicit = this.adapters.get(preferredProviderId);
      if (explicit && explicit.supportedModalities.includes(modality)) {
        return explicit;
      }
    }
    const candidates = this.listAdapters(modality);
    const localFirst = candidates.find((a) => a.isLocal);
    return localFirst ?? candidates[0] ?? null;
  }

  public async generate(rawInput: unknown): Promise<MediaGenerationArtifact> {
    const request = MediaGenerationRequestSchema.parse(rawInput);
    const adapter = this.resolveAdapter(request.modality, request.providerId);
    if (!adapter) {
      return {
        id: `media_${randomUUID().slice(0, 12)}`,
        modality: request.modality,
        providerId: request.providerId ?? 'unconfigured',
        status: 'degraded',
        prompt: request.prompt,
        mimeType:
          request.modality === 'image'
            ? 'image/png'
            : request.modality === 'video'
              ? 'video/mp4'
              : 'audio/mpeg',
        outputUrl: null,
        createdAt: new Date().toISOString(),
        notes: `No active ${request.modality} generation adapter registered. Enable a local or cloud media plugin in Personalize.`,
      };
    }
    return adapter.generate(request);
  }
}
