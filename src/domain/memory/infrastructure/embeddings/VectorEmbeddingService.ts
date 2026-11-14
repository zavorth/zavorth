import { logger } from '../../../../logger.js';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { LocalEmbeddingService } from './LocalEmbeddingService.js';
import { MemoryModeRouter } from '../../application/MemoryModeRouter.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { PROVIDER_IDS } from '../../../providers/catalog/ProviderIdentifiers.js';

export const VECTOR_DIMENSIONS = 768;
const DEFAULT_GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
const DEFAULT_CHUNK_SIZE = 32;
const MIN_CHUNK_SIZE = 1;
const MAX_CHUNK_SIZE = 64;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 3000;

export interface EmbeddingOptions {
  model?: string;
  taskType?: string;
}

export interface VectorBatchOptions {
  chunkSize?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export interface EmbeddingBackendAdapter {
  generate(text: string): Promise<number[]>;
  generateBatch?(texts: string[]): Promise<number[][]>;
}

export interface VectorEmbeddingServiceOptions {
  model?: string;
  apiKey?: string;
  chunkSize?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  adapter?: EmbeddingBackendAdapter;
}

/**
 * Cloud and pluggable embeddings with adaptive chunking and resilient backoff.
 * Honors ZAVORTH_MEMORY_MODE (local|hybrid|cloud).
 */
export class VectorEmbeddingService {
  private readonly genAI: GoogleGenerativeAI | null;
  private readonly modelName: string;
  private readonly adapter: EmbeddingBackendAdapter | null;
  private readonly defaultChunkSize: number;
  private readonly defaultMaxRetries: number;
  private readonly defaultBaseDelayMs: number;
  private readonly defaultMaxDelayMs: number;

  public static isConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
    return Boolean(resolveGeminiCredential() || env.EMBEDDING_API_KEY);
  }

  /**
   * Factory that honors ZAVORTH_MEMORY_MODE (local|hybrid|cloud).
   */
  public static createForConfiguredMode(
    env: NodeJS.ProcessEnv = process.env,
  ): { generate: (text: string) => Promise<number[]> } | null {
    return MemoryModeRouter.createEmbeddingBackend(env);
  }

  public static resolveMode(env: NodeJS.ProcessEnv = process.env) {
    return LocalEmbeddingService.resolveMode(env);
  }

  constructor(options?: VectorEmbeddingServiceOptions) {
    this.adapter = options?.adapter || null;
    const apiKey = options?.apiKey || resolveGeminiCredential();
    this.genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;
    this.modelName = options?.model || process.env.GEMINI_EMBEDDING_MODEL || DEFAULT_GEMINI_EMBEDDING_MODEL;

    this.defaultChunkSize = Math.max(
      MIN_CHUNK_SIZE,
      Math.min(MAX_CHUNK_SIZE, options?.chunkSize ?? DEFAULT_CHUNK_SIZE),
    );
    this.defaultMaxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.defaultBaseDelayMs = options?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.defaultMaxDelayMs = options?.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  }

  /**
   * Generates an embedding for text using the configured backend with retry.
   */
  public async generate(text: string): Promise<number[]> {
    return this.executeWithRetry(
      async () => {
        if (this.adapter) {
          const res = await this.adapter.generate(text);
          return this.normalizeDimensions(res);
        }

        if (!this.genAI) {
          throw new Error('Cloud embedding credentials are not configured.');
        }

        const model = this.genAI.getGenerativeModel({ model: this.modelName });
        const result = await model.embedContent(text);
        return this.normalizeDimensions(result.embedding.values);
      },
      'generate',
      {
        maxRetries: this.defaultMaxRetries,
        baseDelayMs: this.defaultBaseDelayMs,
        maxDelayMs: this.defaultMaxDelayMs,
      },
    );
  }

  /**
   * Generates embeddings for multiple texts using adaptive chunking (32-64)
   * and exponential backoff on transient errors.
   */
  public async generateBatch(texts: string[], options?: VectorBatchOptions): Promise<number[][]> {
    if (!texts || texts.length === 0) {
      return [];
    }

    const chunkSize = Math.max(
      MIN_CHUNK_SIZE,
      Math.min(MAX_CHUNK_SIZE, options?.chunkSize ?? this.defaultChunkSize),
    );
    const retryOptions: VectorBatchOptions = {
      maxRetries: options?.maxRetries ?? this.defaultMaxRetries,
      baseDelayMs: options?.baseDelayMs ?? this.defaultBaseDelayMs,
      maxDelayMs: options?.maxDelayMs ?? this.defaultMaxDelayMs,
    };

    const aggregatedResults: number[][] = [];

    for (let i = 0; i < texts.length; i += chunkSize) {
      const chunk = texts.slice(i, i + chunkSize);
      const chunkEmbeddings = await this.executeWithRetry(
        async () => {
          if (this.adapter) {
            if (typeof this.adapter.generateBatch === 'function') {
              const batchRes = await this.adapter.generateBatch(chunk);
              return batchRes.map((vec) => this.normalizeDimensions(vec));
            }
            const individualRes = await Promise.all(
              chunk.map((item) => this.adapter!.generate(item)),
            );
            return individualRes.map((vec) => this.normalizeDimensions(vec));
          }

          if (!this.genAI) {
            throw new Error('Cloud embedding credentials are not configured.');
          }

          const model = this.genAI.getGenerativeModel({ model: this.modelName });
          const results = await model.batchEmbedContents({
            requests: chunk.map((text) => ({ content: { role: 'user', parts: [{ text }] } })),
          });
          return results.embeddings.map((e) => this.normalizeDimensions(e.values));
        },
        `generateBatch.chunk[${i}..${i + chunk.length - 1}]`,
        retryOptions,
      );

      for (const emb of chunkEmbeddings) {
        aggregatedResults.push(emb);
      }
    }

    return aggregatedResults;
  }

  private async executeWithRetry<T>(
    operation: () => Promise<T>,
    operationContext: string,
    options?: VectorBatchOptions,
  ): Promise<T> {
    const maxRetries = options?.maxRetries ?? this.defaultMaxRetries;
    const baseDelayMs = options?.baseDelayMs ?? this.defaultBaseDelayMs;
    const maxDelayMs = options?.maxDelayMs ?? this.defaultMaxDelayMs;

    let attempt = 0;
    for (;;) {
      try {
        return await operation();
      } catch (rawError: unknown) {
        const error = asErrorLike(rawError);
        attempt++;
        const isTransient = this.isTransientError(error);

        if (!isTransient || attempt > maxRetries) {
          logger.error(`[VectorEmbeddingService] ${operationContext} failed permanently after attempt ${attempt}:`, error);
          throw rawError;
        }

        const expDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
        const jitter = Math.floor(Math.random() * (baseDelayMs / 2));
        const totalDelay = expDelay + jitter;

        logger.warn(
          `[VectorEmbeddingService] ${operationContext} transient error (${error.message}). Retrying in ${totalDelay}ms (attempt ${attempt}/${maxRetries})...`,
        );
        await new Promise((resolve) => setTimeout(resolve, totalDelay));
      }
    }
  }

  private isTransientError(error: { message?: string; code?: string | number }): boolean {
    const msg = (error.message || '').toLowerCase();
    const code = String(error.code || '');

    if (
      code === '429' ||
      code === '503' ||
      code === '502' ||
      code === '504' ||
      code === 'ETIMEDOUT' ||
      code === 'ECONNRESET'
    ) {
      return true;
    }

    return (
      msg.includes('429') ||
      msg.includes('rate limit') ||
      msg.includes('too many requests') ||
      msg.includes('resource_exhausted') ||
      msg.includes('quota') ||
      msg.includes('503') ||
      msg.includes('temporarily unavailable') ||
      msg.includes('timeout') ||
      msg.includes('econnreset')
    );
  }

  private normalizeDimensions(values: number[]): number[] {
    const vector = Array.isArray(values) ? values.slice(0, VECTOR_DIMENSIONS) : [];
    while (vector.length < VECTOR_DIMENSIONS) {
      vector.push(0);
    }
    return vector;
  }
}


function resolveGeminiCredential(): string {
  return String(providerKeys.resolve(PROVIDER_IDS.gemini) || '').trim();
}

