/**
 * ModeRegistry — the versioned catalog of modes (PLAN §11.1 step 2).
 *
 * The registry is the single source of truth for what a mode IS. It is
 * append-only per id: updating a mode creates a new version, history is
 * immutable, and sessions pin the version they started with. Registration is
 * fail-closed: nothing enters the catalog without passing schema and semantic
 * validation.
 */
import { ModeErrorCode, ModeSpecError, type ModeSpec } from './ModeSpec.js';
import { isCoreMode, parseModeId, type ModeId } from './ModeId.js';
import type { SecurityTier } from './SecurityTier.js';
import { parseModeSpec, resolveSpecChain, validateSpec, type SpecLookup } from './ModeSpecValidator.js';

export interface Registration {
  readonly spec: ModeSpec;
  /** Monotonic per-id version, taken from the spec itself. */
  readonly registeredAt: number;
}

export interface RegisterOptions {
  /** Authority ceiling of whoever registers a custom mode. */
  creatorCeiling?: SecurityTier;
  /** Core specs are shipped by code; everything else goes through here. */
  allowCoreRegistration?: boolean;
}

/** Catalog-level events the registry emits; sessionId '' means broadcast. */
export interface ModeRegistryEvents {
  onCreated(spec: ModeSpec): void;
  onUpdated(previous: ModeSpec, next: ModeSpec): void;
  onStatusChanged(spec: ModeSpec, from: ModeSpec['status'], to: ModeSpec['status']): void;
}

export class ModeRegistry {
  private readonly versions = new Map<string, Map<number, Registration>>();
  private readonly composedCache = new Map<string, ModeSpec>();
  private readonly events: ModeRegistryEvents | undefined;

  constructor(events?: ModeRegistryEvents) {
    this.events = events;
  }

  /**
   * Register a spec. Full chain resolution + validation happens here; a spec
   * that fails any rule never enters the catalog.
   */
  register(rawInput: unknown, options: RegisterOptions = {}): ModeSpec {
    const spec = parseModeSpec(rawInput);
    const id = parseModeId(spec.id);

    if (isCoreMode(id) && options.allowCoreRegistration !== true) {
      throw new ModeSpecError(
        ModeErrorCode.ModeIdConflict,
        `"${id}" is a core id — only shipped code may register core modes`,
      );
    }

    const byVersion = this.versions.get(id) ?? new Map<number, Registration>();
    if (byVersion.has(spec.version)) {
      throw new ModeSpecError(
        ModeErrorCode.VersionConflict,
        `"${id}" version ${spec.version} is already registered`,
      );
    }

    const composed = resolveSpecChain(spec, this.asLookup());
    this.assertNoHandoffCycle(composed);
    // The creator's authority ceiling gates registration (§8.3 R7): a custom
    // mode may never claim more than its creator can hold.
    if (options.creatorCeiling) {
      validateSpec(composed, {
        allowCoreRegistration: options.allowCoreRegistration === true,
        creatorCeiling: options.creatorCeiling,
        lookup: this.asLookup(),
      });
    }

    const registration: Registration = { spec: composed, registeredAt: Date.now() };
    const existing = byVersion.size > 0 ? this.newestOf(byVersion) : undefined;
    byVersion.set(spec.version, registration);
    this.versions.set(id, byVersion);
    this.composedCache.delete(id);

    if (this.events) {
      if (!existing) {
        this.events.onCreated(composed);
      } else {
        this.events.onUpdated(existing.spec, composed);
        if (existing.spec.status !== composed.status) {
          this.events.onStatusChanged(composed, existing.spec.status, composed.status);
        }
      }
    }
    return composed;
  }

  private newestOf(byVersion: Map<number, Registration>): Registration | undefined {
    return [...byVersion.values()].sort((a, b) => b.spec.version - a.spec.version)[0];
  }

  /** Get the newest active version of a mode, or an explicitly pinned one. */
  get(id: string, pinnedVersion?: number): ModeSpec {
    const byVersion = this.versions.get(id);
    if (!byVersion || byVersion.size === 0) {
      throw new ModeSpecError(ModeErrorCode.ModeNotFound, `mode "${id}" is not registered`);
    }
    if (pinnedVersion !== undefined) {
      const pinned = byVersion.get(pinnedVersion);
      if (!pinned) {
        throw new ModeSpecError(
          ModeErrorCode.VersionConflict,
          `mode "${id}" has no version ${pinnedVersion} (registered: ${[...byVersion.keys()].join(', ')})`,
        );
      }
      return pinned.spec;
    }
    const newest = [...byVersion.values()].sort((a, b) => b.spec.version - a.spec.version)[0];
    return newest.spec;
  }

  /** All active modes, newest version per id — the catalog surfaces list. */
  list(): readonly ModeSpec[] {
    return [...this.versions.keys()]
      .map((id) => this.tryLatestActive(id))
      .filter((spec): spec is ModeSpec => spec !== undefined)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  has(id: string): boolean {
    return this.versions.has(id);
  }

  /** The composed-with-parent spec for the newest (or pinned) version. */
  getComposed(id: string, pinnedVersion?: number): ModeSpec {
    const key = pinnedVersion === undefined ? id : `${id}@${pinnedVersion}`;
    const cached = this.composedCache.get(key);
    if (cached) return cached;
    const base = this.get(id, pinnedVersion);
    const composed = base.extends ? resolveSpecChain(base, this.asLookup()) : base;
    this.composedCache.set(key, composed);
    return composed;
  }

  private tryLatestActive(id: string): ModeSpec | undefined {
    const byVersion = this.versions.get(id);
    if (!byVersion) return undefined;
    const newest = [...byVersion.values()].sort((a, b) => b.spec.version - a.spec.version)[0];
    return newest.spec.status === 'active' ? newest.spec : undefined;
  }

  private assertNoHandoffCycle(spec: ModeSpec): void {
    // Self-handoff is always a cycle; longer cycles are caught during
    // resolution when every target is present (checkHandoffTargets).
    if (spec.handoff.allowedTargets.includes(spec.id)) {
      throw new ModeSpecError(ModeErrorCode.HandoffCycle, `"${spec.id}" hands off to itself`);
    }
  }

  private asLookup(): SpecLookup {
    return {
      get: (id: string) => {
        const byVersion = this.versions.get(id);
        if (!byVersion) return undefined;
        const newest = [...byVersion.values()].sort((a, b) => b.spec.version - a.spec.version)[0];
        return newest.spec;
      },
    };
  }
}
