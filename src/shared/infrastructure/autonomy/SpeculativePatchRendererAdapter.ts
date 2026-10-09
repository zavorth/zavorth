import type { SpeculativePatchRendererPort } from '../../../autonomy/domain/SpeculativePorts.js';
import { applyHunkReplacement } from '../../../autonomy/Type2SpeculativeReflectionService.js';

/**
 * Domain-port facade over the canonical single-occurrence patch renderer.
 * Keeps patch semantics single-sourced in the autonomy module while
 * exposing them through the injectable domain port.
 */
export class SpeculativePatchRendererAdapter implements SpeculativePatchRendererPort {
  public applyHunk(content: string, search: string, replace: string): string {
    return applyHunkReplacement(content, search, replace);
  }
}
