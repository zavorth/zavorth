export interface ParsedHarnessDirective {
  readonly harnessId: string | null;
  readonly cleanPrompt: string;
}

export interface ExternalHarnessDispatchInput {
  readonly harnessId: string;
  readonly prompt: string;
  readonly sessionId?: string | null;
  readonly cwd?: string;
}

export interface ExternalHarnessDispatchResult {
  readonly ok: boolean;
  readonly harnessId: string;
  readonly output: string;
  readonly error?: string;
}

export interface IExternalHarnessExecutor {
  readonly dispatch: (
    input: ExternalHarnessDispatchInput,
  ) => Promise<ExternalHarnessDispatchResult>;
}

export function parseExternalHarnessDirective(
  prompt: string,
  explicitHarnessId?: string | null,
): ParsedHarnessDirective {
  const normalizedExplicit = explicitHarnessId?.trim();
  if (normalizedExplicit && normalizedExplicit !== 'native') {
    const stripped = prompt.replace(/^\[harness:[a-zA-Z0-9._-]+\]\s+/, '').trim();
    return {
      harnessId: normalizedExplicit,
      cleanPrompt: stripped || prompt.trim(),
    };
  }

  const match = /^\[harness:([a-zA-Z0-9._-]+)\]\s+([\s\S]*)$/.exec(prompt.trim());
  if (!match) {
    return {
      harnessId: null,
      cleanPrompt: prompt,
    };
  }

  const parsedId = (match[1] ?? '').trim();
  if (!parsedId || parsedId === 'native') {
    return {
      harnessId: null,
      cleanPrompt: (match[2] ?? '').trim(),
    };
  }

  return {
    harnessId: parsedId,
    cleanPrompt: (match[2] ?? '').trim(),
  };
}

/**
 * Agnostic mid-thread router that delegates turns targeted at external harnesses
 * (via explicit harnessId or `[harness:<id>]` directive) to a registered
 * IExternalHarnessExecutor while preserving the same conversation thread.
 */
export class ExternalHarnessTurnRouter {
  private readonly executor: IExternalHarnessExecutor | null;

  public constructor(executor: IExternalHarnessExecutor | null = null) {
    this.executor = executor;
  }

  public async tryRoute(input: {
    readonly prompt: string;
    readonly harnessId?: string | null;
    readonly sessionId?: string | null;
    readonly cwd?: string;
  }): Promise<ExternalHarnessDispatchResult | null> {
    const parsed = parseExternalHarnessDirective(input.prompt, input.harnessId);
    if (!parsed.harnessId) {
      return null;
    }
    if (!this.executor) {
      return {
        ok: false,
        harnessId: parsed.harnessId,
        output: '',
        error: `External harness "${parsed.harnessId}" is not connected in the current runtime.`,
      };
    }
    return this.executor.dispatch({
      harnessId: parsed.harnessId,
      prompt: parsed.cleanPrompt,
      sessionId: input.sessionId,
      cwd: input.cwd,
    });
  }
}

let sharedHarnessRouter: ExternalHarnessTurnRouter = new ExternalHarnessTurnRouter();

export function setSharedExternalHarnessRouter(router: ExternalHarnessTurnRouter): void {
  sharedHarnessRouter = router;
}

export function getSharedExternalHarnessRouter(): ExternalHarnessTurnRouter {
  return sharedHarnessRouter;
}
