import { randomUUID } from 'node:crypto';
import {
  MultimodalMediaGenerationService,
  type IMediaGenerationAdapter,
  type MediaGenerationArtifact,
  type MediaGenerationRequest,
  type MediaModality,
} from '../application/MultimodalMediaGenerationService.js';

export type MediaFetchLike = (
  url: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface OpenAICompatibleImageAdapterConfig {
  readonly id: string;
  readonly label: string;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly model?: string;
  readonly isLocal: boolean;
  readonly fetchImpl?: MediaFetchLike;
}

/**
 * Provider-agnostic image generation adapter speaking the standard
 * `/v1/images/generations` HTTP contract (works with LocalAI, ComfyUI bridges,
 * OpenAI-compatible gateways, and cloud providers without vendor lock-in).
 */
export class OpenAICompatibleImageAdapter implements IMediaGenerationAdapter {
  public readonly id: string;
  public readonly label: string;
  public readonly supportedModalities: readonly MediaModality[] = ['image'];
  public readonly isLocal: boolean;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly fetchImpl: MediaFetchLike;

  constructor(config: OpenAICompatibleImageAdapterConfig) {
    this.id = config.id;
    this.label = config.label;
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.model = config.model ?? 'default';
    this.isLocal = config.isLocal;
    this.fetchImpl = config.fetchImpl ?? (globalThis.fetch as unknown as MediaFetchLike);
  }

  public async generate(request: MediaGenerationRequest): Promise<MediaGenerationArtifact> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/v1/images/generations`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: this.model,
          prompt: request.prompt,
          n: 1,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          id: `media_${randomUUID().slice(0, 12)}`,
          modality: request.modality,
          providerId: this.id,
          status: 'degraded',
          prompt: request.prompt,
          mimeType: 'image/png',
          outputUrl: null,
          createdAt: new Date().toISOString(),
          notes: `Provider "${this.label}" returned HTTP ${response.status}.`,
        };
      }

      const payload = (await response.json()) as {
        data?: Array<{ url?: string; b64_json?: string }>;
      };
      const first = payload?.data?.[0];
      const outputUrl =
        typeof first?.url === 'string'
          ? first.url
          : typeof first?.b64_json === 'string'
            ? `data:image/png;base64,${first.b64_json}`
            : null;

      return {
        id: `media_${randomUUID().slice(0, 12)}`,
        modality: request.modality,
        providerId: this.id,
        status: outputUrl ? 'completed' : 'queued',
        prompt: request.prompt,
        mimeType: 'image/png',
        outputUrl,
        createdAt: new Date().toISOString(),
        notes: outputUrl
          ? `Generated via ${this.label}.`
          : `Request accepted by ${this.label}; awaiting output artifact.`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        id: `media_${randomUUID().slice(0, 12)}`,
        modality: request.modality,
        providerId: this.id,
        status: 'degraded',
        prompt: request.prompt,
        mimeType: 'image/png',
        outputUrl: null,
        createdAt: new Date().toISOString(),
        notes: `Failed to reach ${this.label}: ${message}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export interface GenericMediaEndpointAdapterConfig {
  readonly id: string;
  readonly label: string;
  readonly modality: MediaModality;
  readonly endpointUrl: string;
  readonly apiKey?: string;
  readonly isLocal: boolean;
  readonly fetchImpl?: MediaFetchLike;
}

/**
 * Generic HTTP media generation adapter for local or remote video/music/image
 * engines (e.g. ComfyUI, MusicGen, FFmpeg workers, or cloud endpoints).
 */
export class GenericMediaEndpointAdapter implements IMediaGenerationAdapter {
  public readonly id: string;
  public readonly label: string;
  public readonly supportedModalities: readonly MediaModality[];
  public readonly isLocal: boolean;
  private readonly endpointUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: MediaFetchLike;

  constructor(config: GenericMediaEndpointAdapterConfig) {
    this.id = config.id;
    this.label = config.label;
    this.supportedModalities = [config.modality];
    this.isLocal = config.isLocal;
    this.endpointUrl = config.endpointUrl;
    this.apiKey = config.apiKey;
    this.fetchImpl = config.fetchImpl ?? (globalThis.fetch as unknown as MediaFetchLike);
  }

  public async generate(request: MediaGenerationRequest): Promise<MediaGenerationArtifact> {
    const mimeType =
      request.modality === 'video'
        ? 'video/mp4'
        : request.modality === 'music'
          ? 'audio/mpeg'
          : 'image/png';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await this.fetchImpl(this.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          id: `media_${randomUUID().slice(0, 12)}`,
          modality: request.modality,
          providerId: this.id,
          status: 'degraded',
          prompt: request.prompt,
          mimeType,
          outputUrl: null,
          createdAt: new Date().toISOString(),
          notes: `Media endpoint "${this.label}" returned HTTP ${response.status}.`,
        };
      }

      const payload = (await response.json()) as { outputUrl?: string; url?: string; id?: string };
      const outputUrl =
        typeof payload.outputUrl === 'string'
          ? payload.outputUrl
          : typeof payload.url === 'string'
            ? payload.url
            : null;

      return {
        id: typeof payload.id === 'string' ? payload.id : `media_${randomUUID().slice(0, 12)}`,
        modality: request.modality,
        providerId: this.id,
        status: outputUrl ? 'completed' : 'queued',
        prompt: request.prompt,
        mimeType,
        outputUrl,
        createdAt: new Date().toISOString(),
        notes: outputUrl
          ? `Generated via ${this.label}.`
          : `Queued on ${this.label}.`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        id: `media_${randomUUID().slice(0, 12)}`,
        modality: request.modality,
        providerId: this.id,
        status: 'degraded',
        prompt: request.prompt,
        mimeType,
        outputUrl: null,
        createdAt: new Date().toISOString(),
        notes: `Failed to reach ${this.label}: ${message}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Discovers configured local and cloud media endpoints from environment variables
 * and builds a ready-to-use MultimodalMediaGenerationService with local-first priority.
 */
export function createConfiguredMultimodalMediaService(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetchImpl?: MediaFetchLike,
): MultimodalMediaGenerationService {
  const service = new MultimodalMediaGenerationService();

  const localImageUrl = env.ZAVORTH_LOCAL_IMAGE_URL?.trim();
  if (localImageUrl) {
    service.registerAdapter(
      new OpenAICompatibleImageAdapter({
        id: 'local-image-engine',
        label: 'Local Image Engine',
        baseUrl: localImageUrl,
        isLocal: true,
        fetchImpl,
      }),
    );
  }

  const cloudImageUrl = env.ZAVORTH_IMAGE_API_URL?.trim();
  if (cloudImageUrl) {
    service.registerAdapter(
      new OpenAICompatibleImageAdapter({
        id: 'configured-image-provider',
        label: 'Configured Image Provider',
        baseUrl: cloudImageUrl,
        apiKey: env.ZAVORTH_IMAGE_API_KEY?.trim(),
        model: env.ZAVORTH_IMAGE_MODEL?.trim(),
        isLocal: false,
        fetchImpl,
      }),
    );
  }

  const videoEndpoint = env.ZAVORTH_VIDEO_ENDPOINT?.trim();
  if (videoEndpoint) {
    service.registerAdapter(
      new GenericMediaEndpointAdapter({
        id: 'configured-video-engine',
        label: 'Video Generation Engine',
        modality: 'video',
        endpointUrl: videoEndpoint,
        apiKey: env.ZAVORTH_VIDEO_API_KEY?.trim(),
        isLocal: videoEndpoint.includes('127.0.0.1') || videoEndpoint.includes('localhost'),
        fetchImpl,
      }),
    );
  }

  const musicEndpoint = env.ZAVORTH_MUSIC_ENDPOINT?.trim();
  if (musicEndpoint) {
    service.registerAdapter(
      new GenericMediaEndpointAdapter({
        id: 'configured-music-engine',
        label: 'Music Generation Engine',
        modality: 'music',
        endpointUrl: musicEndpoint,
        apiKey: env.ZAVORTH_MUSIC_API_KEY?.trim(),
        isLocal: musicEndpoint.includes('127.0.0.1') || musicEndpoint.includes('localhost'),
        fetchImpl,
      }),
    );
  }

  return service;
}
