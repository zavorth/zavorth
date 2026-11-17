/**
 * A failed gateway call, carrying the code the host answered.
 *
 * The code is what a surface needs: the host's message may name rooms,
 * sessions and internal paths, so the product shows a localized explanation
 * and keeps the technical text for the log — never for the screen.
 */
export class GatewayCallError extends Error {
  /** The code the host answered (`invalid_params`, `not_found`, …). */
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GatewayCallError';
    this.code = code;
  }
}

/**
 * Reads the code an error carries, whatever shape it arrived in.
 *
 * The renderer and the browser transport both reject with a
 * {@link GatewayCallError}; an older transport may still answer with a plain
 * `Error`, in which case there is no code to report.
 */
export function gatewayErrorCode(error: unknown): string | null {
  if (error instanceof GatewayCallError) {
    return error.code;
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) {
      return code;
    }
  }
  return null;
}
