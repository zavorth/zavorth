/**
 * Local embedding generator for self-hosted memory and cognitive systems.
 * Provider-agnostic adapter connecting to central agent embedding or neural models.
 * Zero static hash/FNV-1a heuristics in production.
 */

import type { IEmbeddingProvider } from '../../../providers/domain/ports/IEmbeddingProvider.js';
import { CentralAgentEmbeddingProvider } from '../../../providers/infrastructure/embeddings/CentralAgentEmbeddingProvider.js';

export const VECTOR_DIMENSIONS = 768;

export type MemoryEmbeddingMode = 'local' | 'hybrid' | 'cloud';
export type LocalEmbeddingBackend = 'transformers' | 'central-agent' | 'mock' | 'hash';

export interface LocalEmbeddingServiceOptions {
  preferTransformers?: boolean;
  provider?: IEmbeddingProvider;
}

export class LocalEmbeddingService {
  private readonly provider: IEmbeddingProvider;
  private readonly preferTransformers: boolean;
  private backendUsed: LocalEmbeddingBackend;

  public static isConfigured(): boolean {
    return true;
  }

  public static resolveMode(env: NodeJS.ProcessEnv = process.env): MemoryEmbeddingMode {
    const raw = String(env.ZAVORTH_MEMORY_MODE || env.MEMORY_MODE || 'hybrid').trim().toLowerCase();
    if (raw === 'local' || raw === 'self-hosted' || raw === 'offline') return 'local';
    if (raw === 'cloud' || raw === 'remote') return 'cloud';
    return 'hybrid';
  }

  private static defaultProvider: IEmbeddingProvider | null = null;

  public static setDefaultProvider(provider: IEmbeddingProvider | null): void {
    LocalEmbeddingService.defaultProvider = provider;
  }

  public constructor(options?: LocalEmbeddingServiceOptions | { preferTransformers?: boolean }) {
    const envFlag = String(process.env.ZAVORTH_LOCAL_EMBEDDING || '').trim().toLowerCase();
    const wantNeural =
      envFlag === 'transformers' ||
      envFlag === 'xenova' ||
      envFlag === 'neural' ||
      envFlag === 'onnx' ||
      envFlag === 'auto';
    this.preferTransformers = options?.preferTransformers ?? wantNeural;

    const customProvider = (options && 'provider' in options ? options.provider : undefined) ?? LocalEmbeddingService.defaultProvider;
    if (customProvider) {
      this.provider = customProvider;
      this.backendUsed = customProvider.name as LocalEmbeddingBackend;
    } else {
      this.provider = new CentralAgentEmbeddingProvider({
        preferTransformers: this.preferTransformers,
        dimensions: VECTOR_DIMENSIONS,
      });
      this.backendUsed = this.preferTransformers ? 'transformers' : 'central-agent';
    }
  }

  public getDiagnostics(): {
    backendUsed: LocalEmbeddingBackend;
    preferTransformers: boolean;
    dimensions: number;
    envFlag: string;
    neuralHint: string;
  } {
    return {
      backendUsed: this.backendUsed,
      preferTransformers: this.preferTransformers,
      dimensions: this.provider.dimensions || VECTOR_DIMENSIONS,
      envFlag: String(process.env.ZAVORTH_LOCAL_EMBEDDING || 'central-agent'),
      neuralHint:
        'Semantic embeddings via central agent LLM or local neural ONNX (@xenova/transformers).',
    };
  }

  public getBackendUsed(): LocalEmbeddingBackend {
    return this.backendUsed;
  }

  public async generate(text: string): Promise<number[]> {
    return this.provider.embed(text);
  }

  public async generateBatch(texts: string[]): Promise<number[][]> {
    return this.provider.embedBatch(texts);
  }

  /**
   * Synchronous embedding accessor.
   * Returns pre-computed or mock vectors synchronously. Returns null if
   * provider is asynchronous and vector has not yet been cached.
   */
  public embedSync(text: string): number[] | null {
    if (typeof this.provider.embedSync === 'function') {
      return this.provider.embedSync(text);
    }
    return null;
  }
}
