export interface FileDiagnostic {
  readonly filePath: string;
  readonly line: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly code?: string | undefined;
}

export interface IPostEditDiagnosticsPort {
  diagnose(filePath: string, content: string): Promise<readonly FileDiagnostic[]>;
}

export interface PostEditCheckResult {
  readonly status: 'inline' | 'deferred' | 'unavailable';
  readonly introducedErrors: readonly FileDiagnostic[];
}

function diagnosticKey(d: FileDiagnostic): string {
  return `${d.filePath}:${d.severity}:${d.code ?? ''}:${d.message.trim()}`;
}

/**
 * Provider- and language-agnostic post-edit diagnostics gate.
 * Diffs new diagnostics against a baseline so pre-existing repository issues never spam the agent,
 * and falls back to deferred settlement if the checker exceeds `inlineBudgetMs`.
 */
export class PostEditDiagnosticsGate {
  readonly #port: IPostEditDiagnosticsPort;
  readonly #inlineBudgetMs: number;
  readonly #deferred: Promise<readonly FileDiagnostic[]>[] = [];

  constructor(port: IPostEditDiagnosticsPort, inlineBudgetMs: number = 80) {
    this.#port = port;
    this.#inlineBudgetMs = Math.max(10, inlineBudgetMs);
  }

  async checkAfterEdit(
    filePath: string,
    postContent: string,
    baseline: readonly FileDiagnostic[] = [],
  ): Promise<PostEditCheckResult> {
    const baselineKeys = new Set(baseline.map(diagnosticKey));
    const computeIntroduced = async (): Promise<readonly FileDiagnostic[]> => {
      const current = await this.#port.diagnose(filePath, postContent);
      return current.filter(
        (d) => d.severity === 'error' && !baselineKeys.has(diagnosticKey(d)),
      );
    };

    const runPromise = computeIntroduced().catch(() => null);
    const timeoutSentinel = Symbol('timeout');
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const raceResult = await Promise.race([
      runPromise,
      new Promise<typeof timeoutSentinel>((resolve) => {
        timerId = setTimeout(() => resolve(timeoutSentinel), this.#inlineBudgetMs);
      }),
    ]);

    if (timerId !== null) {
      clearTimeout(timerId);
    }

    if (raceResult === timeoutSentinel) {
      this.#deferred.push(runPromise.then((res) => res ?? []));
      return { status: 'deferred', introducedErrors: [] };
    }

    if (raceResult === null) {
      return { status: 'unavailable', introducedErrors: [] };
    }

    return { status: 'inline', introducedErrors: raceResult };
  }

  async settleDeferred(): Promise<readonly FileDiagnostic[]> {
    if (this.#deferred.length === 0) return [];
    const pending = this.#deferred.splice(0, this.#deferred.length);
    const settled = await Promise.all(pending);
    return settled.flat();
  }
}
