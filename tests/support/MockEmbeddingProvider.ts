import type { IEmbeddingProvider } from '../../src/domain/providers/domain/ports/IEmbeddingProvider.js';

export class MockEmbeddingProvider implements IEmbeddingProvider {
  public readonly name = 'mock';
  public readonly dimensions: number;

  constructor(dimensions = 768) {
    this.dimensions = dimensions;
  }

  public async embed(text: string): Promise<number[]> {
    return this.generateDeterministicVector(text);
  }

  public async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.generateDeterministicVector(t));
  }

  public embedSync(text: string): number[] {
    return this.generateDeterministicVector(text);
  }

  private generateDeterministicVector(text: string): number[] {
    const vector = new Array<number>(this.dimensions).fill(0);
    const cleaned = String(text || '').trim().toLowerCase();
    if (!cleaned) {
      vector[0] = 1;
      return vector;
    }

    const words = cleaned.split(/[^a-z0-9_]+/g).filter((w) => w.length >= 2);
    if (words.length === 0) {
      vector[0] = 1;
      return vector;
    }

    for (const word of words) {
      let hash = 5381;
      for (let i = 0; i < word.length; i++) {
        hash = ((hash << 5) + hash + word.charCodeAt(i)) | 0;
      }
      const idx = Math.abs(hash) % this.dimensions;
      vector[idx] += 1.0;
      const idx2 = Math.abs((hash * 31) | 0) % this.dimensions;
      vector[idx2] += 0.5;
    }

    let norm = 0;
    for (const v of vector) norm += v * v;
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < vector.length; i++) {
      vector[i] = vector[i] / norm;
    }

    return vector;
  }
}
