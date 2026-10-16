/**
 * Dynamic taint-source registry (Phase 4). Replaces the closed ingestion
 * enum with runtime data: messaging channels, third-party extensions and
 * web adapters register their input source at bootstrap with an intrinsic
 * severity, and unknown sources resolve to a safe default. Built-in
 * entries mirror the historical ingestion points; they are data (mutable
 * at runtime), not a type union, so new surfaces never touch the core.
 */
export type TaintSourceSeverity = 'low' | 'elevated' | 'high';

export interface TaintSourceRegistration {
  readonly id: string;
  readonly label: string;
  readonly intrinsicSeverity: TaintSourceSeverity;
}

export interface TaintSourceRecord extends TaintSourceRegistration {
  readonly builtin: boolean;
  readonly registeredAtMs: number;
}

const DEFAULT_SEVERITY: TaintSourceSeverity = 'elevated';

const BUILTIN_SOURCES: readonly TaintSourceRegistration[] = [
  { id: 'browser', label: 'Web browser content', intrinsicSeverity: 'elevated' },
  { id: 'email', label: 'Email content', intrinsicSeverity: 'elevated' },
  { id: 'channel_message', label: 'Messaging channel content', intrinsicSeverity: 'elevated' },
  { id: 'external_file', label: 'External file content', intrinsicSeverity: 'high' },
  { id: 'web_fetch', label: 'Fetched web content', intrinsicSeverity: 'elevated' },
];

function normalizeSourceId(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

export class TaintSourceRegistry {
  private readonly sources = new Map<string, TaintSourceRecord>();

  public constructor(private readonly nowMs: () => number = () => Date.now()) {
    for (const builtin of BUILTIN_SOURCES) {
      this.sources.set(builtin.id, { ...builtin, builtin: true, registeredAtMs: this.nowMs() });
    }
  }

  /**
   * Registers (or overrides) an input source at runtime. Returns true when
   * the id is usable; false on empty ids (fail-closed: never register junk).
   */
  public registerSource(registration: TaintSourceRegistration): boolean {
    const id = normalizeSourceId(registration.id);
    if (!id) {
      return false;
    }
    this.sources.set(id, {
      id,
      label: registration.label.trim() || id,
      intrinsicSeverity: registration.intrinsicSeverity,
      builtin: false,
      registeredAtMs: this.nowMs(),
    });
    return true;
  }

  public resolveSeverity(source: unknown): TaintSourceSeverity {
    return this.sources.get(normalizeSourceId(source))?.intrinsicSeverity ?? DEFAULT_SEVERITY;
  }

  public isKnownSource(source: unknown): boolean {
    return this.sources.has(normalizeSourceId(source));
  }

  public listSources(): readonly TaintSourceRecord[] {
    return [...this.sources.values()];
  }

  public resetForTests(): void {
    this.sources.clear();
    for (const builtin of BUILTIN_SOURCES) {
      this.sources.set(builtin.id, { ...builtin, builtin: true, registeredAtMs: this.nowMs() });
    }
  }
}

export const globalTaintSourceRegistry = new TaintSourceRegistry();
