import type { IEmbeddingProvider } from '../../domain/ports/IEmbeddingProvider.js';
import { logger } from '../../../../logger.js';

type TransformersPipeline = (text: string, options?: { pooling?: string; normalize?: boolean }) => Promise<{
  tolist?: () => number[][] | number[];
  data?: ArrayLike<number>;
}>;

export interface CentralAgentEmbeddingProviderOptions {
  dimensions?: number;
  preferTransformers?: boolean;
  endpointUrl?: string;
  apiKey?: string;
  modelName?: string;
}

export class CentralAgentEmbeddingProvider implements IEmbeddingProvider {
  public readonly name: string;
  public readonly dimensions: number;
  private static pipelinePromise: Promise<TransformersPipeline | null> | null = null;
  private readonly preferTransformers: boolean;
  private readonly memoryCache = new Map<string, number[]>();
  private readonly endpointUrl: string | null;
  private readonly apiKey: string | null;
  private readonly modelName: string;

  constructor(options: CentralAgentEmbeddingProviderOptions = {}) {
    this.dimensions = options.dimensions ?? 768;
    this.name = 'central-agent';
    this.endpointUrl = options.endpointUrl ?? process.env.EMBEDDING_API_BASE ?? process.env.OPENAI_BASE_URL ?? null;
    this.apiKey = options.apiKey ?? process.env.EMBEDDING_API_KEY ?? process.env.OPENAI_API_KEY ?? null;
    this.modelName = options.modelName ?? process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';

    const envFlag = String(process.env.ZAVORTH_LOCAL_EMBEDDING || '').trim().toLowerCase();
    this.preferTransformers = options.preferTransformers ?? (
      envFlag === 'transformers' ||
      envFlag === 'xenova' ||
      envFlag === 'neural' ||
      envFlag === 'onnx' ||
      envFlag === 'auto'
    );
  }

  public async embed(text: string): Promise<number[]> {
    const cached = this.memoryCache.get(text);
    if (cached) {
      return cached;
    }

    if (this.preferTransformers) {
      const neural = await this.tryTransformersEmbed(text);
      if (neural) {
        this.memoryCache.set(text, neural);
        return neural;
      }
    }

    if (this.endpointUrl) {
      const remote = await this.tryRemoteEmbed(text);
      if (remote) {
        this.memoryCache.set(text, remote);
        return remote;
      }
    }

    // Try neural fallback if not explicitly preferred but remote is unconfigured
    const neuralFallback = await this.tryTransformersEmbed(text);
    if (neuralFallback) {
      this.memoryCache.set(text, neuralFallback);
      return neuralFallback;
    }

    throw new Error(
      'No semantic embedding provider available in runtime. Configure an active LLM/embedding provider endpoint or install @xenova/transformers for local neural embeddings.'
    );
  }

  public async embedBatch(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((t) => this.embed(t)));
  }

  public embedSync(text: string): number[] | null {
    return this.memoryCache.get(text) ?? null;
  }

  private async tryRemoteEmbed(text: string): Promise<number[] | null> {
    if (!this.endpointUrl) return null;
    try {
      const base = this.endpointUrl.replace(/\/+$/, '');
      const url = base.endsWith('/embeddings') ? base : `${base}/embeddings`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.apiKey) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          input: text,
          model: this.modelName,
        }),
      });

      if (!response.ok) {
        logger.warn(`Remote embedding returned HTTP ${response.status}`);
        return null;
      }

      const json = await response.json() as { data?: Array<{ embedding: number[] }> };
      const vector = json.data?.[0]?.embedding;
      if (Array.isArray(vector) && vector.length > 0) {
        return this.padOrTrim(vector, this.dimensions);
      }
      return null;
    } catch (error) {
      logger.warn('Remote embedding call failed:', error);
      return null;
    }
  }

  private async tryTransformersEmbed(text: string): Promise<number[] | null> {
    try {
      const pipe = await CentralAgentEmbeddingProvider.loadTransformersPipeline();
      if (!pipe) return null;
      const output = await pipe(String(text || '').slice(0, 8000), {
        pooling: 'mean',
        normalize: true,
      });
      const values = this.extractVector(output);
      if (!values || values.length === 0) return null;
      return this.padOrTrim(values, this.dimensions);
    } catch {
      return null;
    }
  }

  private static async loadTransformersPipeline(): Promise<TransformersPipeline | null> {
    if (this.pipelinePromise) return this.pipelinePromise;
    this.pipelinePromise = (async () => {
      try {
        const dynamicImport = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<unknown>;
        const mod = await dynamicImport('@xenova/transformers');
        const pipeline = (mod as { pipeline?: unknown })?.pipeline;
        if (typeof pipeline !== 'function') return null;
        const model = process.env.ZAVORTH_LOCAL_EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2';
        const extractor = await pipeline('feature-extraction', model);
        return extractor as TransformersPipeline;
      } catch {
        return null;
      }
    })();
    return this.pipelinePromise;
  }

  private extractVector(output: unknown): number[] | null {
    if (!output) return null;
    const rec = output as { tolist?: () => unknown; data?: ArrayLike<number> };
    if (typeof rec.tolist === 'function') {
      const listed = rec.tolist();
      if (Array.isArray(listed)) {
        if (Array.isArray(listed[0])) return (listed as number[][])[0];
        return listed as number[];
      }
    }
    if (rec.data && typeof rec.data.length === 'number') {
      return Array.from(rec.data);
    }
    if (Array.isArray(output)) {
      if (Array.isArray(output[0])) return output[0] as number[];
      return output as number[];
    }
    return null;
  }

  private padOrTrim(values: number[], dim: number): number[] {
    const out = values.slice(0, dim);
    while (out.length < dim) out.push(0);
    let norm = 0;
    for (const v of out) norm += v * v;
    norm = Math.sqrt(norm) || 1;
    return out.map((v) => v / norm);
  }
}
