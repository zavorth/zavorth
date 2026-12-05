export type CompanionTurnStage = 'idle' | 'preparing' | 'responding';

export interface CompanionTurn {
  readonly generation: number;
  readonly signal: AbortSignal;
}

export type CompanionTurnCancellation =
  | { readonly kind: 'none' }
  | { readonly kind: 'abort'; readonly generation: number }
  | { readonly kind: 'interrupt'; readonly generation: number };

/**
 * Owns the one Companion turn that may be in flight.
 *
 * The gateway interrupt is session-scoped and has no turn id, so the local
 * generation is the only way to keep a late cancellation from touching a turn
 * that started after it.
 */
export class CompanionTurnController {
  #generation = 0;
  #stage: CompanionTurnStage = 'idle';
  #abort: AbortController | null = null;
  #canceledGeneration: number | null = null;

  get stage(): CompanionTurnStage {
    return this.#stage;
  }

  begin(): CompanionTurn {
    this.#generation += 1;
    this.#stage = 'preparing';
    this.#abort = new AbortController();
    return { generation: this.#generation, signal: this.#abort.signal };
  }

  markResponding(generation: number): boolean {
    if (!this.isCurrent(generation) || this.#stage !== 'preparing') return false;
    this.#stage = 'responding';
    return true;
  }

  cancel(): CompanionTurnCancellation {
    if (this.#stage === 'preparing') {
      this.#canceledGeneration = this.#generation;
      this.#abort?.abort();
      this.#abort = null;
      this.#stage = 'idle';
      return { kind: 'abort', generation: this.#generation };
    }
    if (this.#stage === 'responding') {
      this.#canceledGeneration = this.#generation;
      this.#abort = null;
      this.#stage = 'idle';
      return { kind: 'interrupt', generation: this.#generation };
    }
    return { kind: 'none' };
  }

  isCurrent(generation: number): boolean {
    return generation === this.#generation;
  }

  isCanceled(generation: number): boolean {
    return generation === this.#canceledGeneration;
  }

  finish(generation: number): void {
    if (!this.isCurrent(generation)) return;
    this.#abort = null;
    this.#stage = 'idle';
  }

  reset(): void {
    this.#generation += 1;
    this.#abort?.abort();
    this.#abort = null;
    this.#stage = 'idle';
    this.#canceledGeneration = null;
  }
}
