/**
 * ModeResolver — resolves the active mode for a session (PLAN §11.1 step 3).
 *
 * Resolution is where a mode id becomes a validated, composed spec: pinned
 * versions are honored, disabled modes refuse to resolve, and handoff
 * targets must exist by the time a mode is actually used.
 */
import { ModeErrorCode, ModeSpecError, type ModeSpec } from './ModeSpec.js';
import type { ModeRegistry } from './ModeRegistry.js';
import { resolveSpecChain } from './ModeSpecValidator.js';

export class ModeResolver {
  constructor(private readonly registry: ModeRegistry) {}

  /** Resolve a session's mode (honoring its pinned version when present). */
  resolve(modeId: string, pinnedVersion?: number): ModeSpec {
    const spec = this.registry.get(modeId, pinnedVersion);
    if (spec.status === 'disabled' || spec.status === 'archived') {
      throw new ModeSpecError(
        ModeErrorCode.ModeDisabled,
        `mode "${modeId}" is ${spec.status} and cannot be resolved`,
      );
    }
    if (spec.status === 'draft') {
      throw new ModeSpecError(
        ModeErrorCode.ModeDisabled,
        `mode "${modeId}" is still a draft and cannot be resolved`,
      );
    }
    // Fail closed on dangling handoffs: a resolvable mode must point at real
    // targets before anything may switch into it.
    const composed = spec.extends ? resolveSpecChain(spec, this.registryLookup()) : spec;
    const missing = composed.handoff.allowedTargets.filter((target) => {
      try {
        this.registry.get(target);
        return false;
      } catch {
        return true;
      }
    });
    if (missing.length > 0) {
      throw new ModeSpecError(
        ModeErrorCode.ModeNotFound,
        `mode "${modeId}" declares handoff targets that do not exist: ${missing.join(', ')}`,
      );
    }
    return composed;
  }

  private registryLookup() {
    return {
      get: (id: string) => {
        try {
          return this.registry.getComposed(id);
        } catch {
          return undefined;
        }
      },
    };
  }
}
