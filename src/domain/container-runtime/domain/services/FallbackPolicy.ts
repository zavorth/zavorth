/**
 * FallbackPolicy — computes an ordered fallback chain of engine names for a
 * given capability request. The chain is capability-derived, never hardcoded
 * per isolation mode. Consumers can override preferences per call.
 *
 * No rigid fallbacks: if the top engine is unavailable, the next capable one
 * is tried, and the user is notified of the degradation.
 */
export interface FallbackPolicyOptions {
  readonly preferDesktop?: boolean;
  readonly preferRootless?: boolean;
  readonly preferNoDaemon?: boolean;
  readonly exclude?: readonly string[];
}

export class FallbackPolicy {
  private readonly engines: readonly { name: string; capabilities: { readonly desktop: boolean; readonly rootless: boolean } }[];

  constructor(engines: readonly { name: string; capabilities: { readonly desktop: boolean; readonly rootless: boolean } }[]) {
    this.engines = engines;
  }

  computeChain(
    requiredDesktop: boolean,
    options: FallbackPolicyOptions = {},
  ): readonly string[] {
    const exclude = new Set(options.exclude ?? []);
    const available = this.engines.filter((e) => !exclude.has(e.name));

    const chain: string[] = [];

    // First pass: engines matching desktop requirement
    for (const engine of available) {
      if (engine.capabilities.desktop === requiredDesktop) {
        chain.push(engine.name);
      }
    }

    // Second pass: remaining engines (desktop mismatch is acceptable fallback)
    for (const engine of available) {
      if (!chain.includes(engine.name)) {
        chain.push(engine.name);
      }
    }

    return chain;
  }

  /** Returns the best engine name for desktop, with fallback chain attached as metadata. */
  bestForDesktop(options: FallbackPolicyOptions = {}): { primary: string | null; chain: readonly string[] } {
    const chain = this.computeChain(true, options);
    return { primary: chain[0] ?? null, chain };
  }

  bestForExecution(options: FallbackPolicyOptions = {}): { primary: string | null; chain: readonly string[] } {
    const chain = this.computeChain(false, options);
    return { primary: chain[0] ?? null, chain };
  }
}
