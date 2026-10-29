import vm from 'node:vm';

export interface SandboxedPieceResult {
  html: string;
  css?: string;
  jsFunctions?: string;
  jsExpressions?: readonly string[];
}

export type SandboxedRenderResult =
  | { ok: true; result: SandboxedPieceResult }
  | { ok: false; reason: string };

export interface SandboxedTemplateRenderOptions {
  timeoutMs?: number;
}

export class SandboxedTemplateRenderer {
  public static readonly DEFAULT_TIMEOUT_MS = 2000;

  public renderSync(
    code: string,
    props: Record<string, unknown>,
    options?: SandboxedTemplateRenderOptions,
  ): SandboxedRenderResult {
    if (typeof code !== 'string' || !code.trim()) {
      return { ok: false, reason: 'invalid piece: code must be a non-empty string' };
    }

    const timeout =
      typeof options?.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : SandboxedTemplateRenderer.DEFAULT_TIMEOUT_MS;

    try {
      const rawResult = this.runInVm(code, props, timeout);
      if (
        rawResult !== null &&
        typeof rawResult === 'object' &&
        'then' in rawResult &&
        typeof (rawResult as PromiseLike<unknown>).then === 'function'
      ) {
        return { ok: false, reason: 'invalid piece: async promises are not supported in synchronous render' };
      }

      return this.parseCandidateResult(rawResult);
    } catch (execErr: unknown) {
      const message = execErr instanceof Error ? execErr.message : String(execErr);
      return { ok: false, reason: message };
    }
  }

  public async render(
    code: string,
    props: Record<string, unknown>,
    options?: SandboxedTemplateRenderOptions,
  ): Promise<SandboxedRenderResult> {
    if (typeof code !== 'string' || !code.trim()) {
      return { ok: false, reason: 'invalid piece: code must be a non-empty string' };
    }

    const timeout =
      typeof options?.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : SandboxedTemplateRenderer.DEFAULT_TIMEOUT_MS;

    try {
      let rawResult = this.runInVm(code, props, timeout);

      if (
        rawResult !== null &&
        typeof rawResult === 'object' &&
        'then' in rawResult &&
        typeof (rawResult as PromiseLike<unknown>).then === 'function'
      ) {
        let timer: NodeJS.Timeout | undefined;
        try {
          rawResult = await Promise.race([
            rawResult,
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error(`Script execution timed out after ${timeout}ms`)),
                timeout,
              );
              timer.unref?.();
            }),
          ]);
        } finally {
          if (timer) {
            clearTimeout(timer);
          }
        }
      }

      return this.parseCandidateResult(rawResult);
    } catch (execErr: unknown) {
      const message = execErr instanceof Error ? execErr.message : String(execErr);
      return { ok: false, reason: message };
    }
  }

  private runInVm(
    code: string,
    props: Record<string, unknown>,
    timeout: number,
  ): unknown {
    const safeProps =
      props && typeof props === 'object' && !Array.isArray(props) ? props : {};

    const serializedProps = JSON.stringify(safeProps);
    const context = vm.createContext(Object.create(null));

    vm.runInContext(
      `
      function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }
      globalThis.escapeHtml = escapeHtml;
      globalThis.process = undefined;
      globalThis.require = undefined;
      globalThis.fs = undefined;
      globalThis.fetch = undefined;
      globalThis.global = undefined;
      globalThis.eval = undefined;
      globalThis.Function = undefined;
      `,
      context,
    );

    (context as Record<string, unknown>).__serialized_props__ = serializedProps;
    vm.runInContext(
      `
      const __props__ = JSON.parse(__serialized_props__);
      delete globalThis.__serialized_props__;
      `,
      context,
    );
    delete (context as Record<string, unknown>).__serialized_props__;

    const trimmed = code.trim().replace(/;+$/, '');
    const scriptExpr = `
      "use strict";
      (() => {
        const __target__ = (${trimmed});
        if (typeof __target__ === 'function') {
          return __target__(__props__);
        }
        return __target__;
      })()
    `;

    try {
      const script = new vm.Script(scriptExpr);
      return script.runInContext(context, { timeout });
    } catch (err: unknown) {
      if (err instanceof SyntaxError) {
        const scriptBody = `
          "use strict";
          ((props) => {
            ${code}
          })(__props__)
        `;
        const fallbackScript = new vm.Script(scriptBody);
        return fallbackScript.runInContext(context, { timeout });
      }
      throw err;
    }
  }

  private parseCandidateResult(rawResult: unknown): SandboxedRenderResult {
    if (typeof rawResult !== 'object' || rawResult === null || Array.isArray(rawResult)) {
      return { ok: false, reason: 'invalid piece: missing html' };
    }

    const candidate = rawResult as Record<string, unknown>;
    if (typeof candidate.html !== 'string') {
      return { ok: false, reason: 'invalid piece: missing html' };
    }

    const result: SandboxedPieceResult = {
      html: candidate.html,
    };

    if (typeof candidate.css === 'string') {
      result.css = candidate.css;
    } else if (candidate.css !== undefined && candidate.css !== null) {
      return { ok: false, reason: 'invalid piece: css must be a string' };
    }

    if (typeof candidate.jsFunctions === 'string') {
      result.jsFunctions = candidate.jsFunctions;
    } else if (candidate.jsFunctions !== undefined && candidate.jsFunctions !== null) {
      return { ok: false, reason: 'invalid piece: jsFunctions must be a string' };
    }

    if (Array.isArray(candidate.jsExpressions)) {
      const allStrings = candidate.jsExpressions.every((expr) => typeof expr === 'string');
      if (!allStrings) {
        return { ok: false, reason: 'invalid piece: jsExpressions must be an array of strings' };
      }
      result.jsExpressions = candidate.jsExpressions as string[];
    } else if (candidate.jsExpressions !== undefined && candidate.jsExpressions !== null) {
      return { ok: false, reason: 'invalid piece: jsExpressions must be an array of strings' };
    }

    return { ok: true, result };
  }
}
