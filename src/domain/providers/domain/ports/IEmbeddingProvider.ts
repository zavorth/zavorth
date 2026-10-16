/**
 * Canonical domain port for provider-agnostic embeddings.
 * Integrated with the central agent inference runtime and pluggable embedding engines.
 */

export interface IEmbeddingProvider {
  /** Identifier of the embedding provider or backend. */
  readonly name: string;

  /** Standard dimensionality of vectors produced by this provider (default: 768). */
  readonly dimensions: number;

  /**
   * Generates an L2-normalized vector for a given text.
   *
   * @param text Input text string to embed.
   * @returns Normalized embedding vector.
   */
  embed(text: string): Promise<number[]>;

  /**
   * Generates L2-normalized vectors for a batch of text strings.
   *
   * @param texts Array of input text strings to embed.
   * @returns Array of normalized embedding vectors.
   */
  embedBatch(texts: string[]): Promise<number[][]>;

  /**
   * Optional synchronous embedding method for in-memory or mock providers.
   * Returns null if the provider is purely asynchronous or requires network I/O.
   */
  embedSync?(text: string): number[] | null;
}
