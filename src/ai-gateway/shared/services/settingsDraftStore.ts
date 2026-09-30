import { createHash } from 'node:crypto';

export interface SettingsDraftEntry {
  readonly routeKey: string;
  readonly body: unknown;
  /** Fingerprint of the saved config at draft time; commits refuse to run when it changed. */
  readonly savedFingerprint: string;
  readonly savedAt: string;
}

export type SettingsDraftReview =
  | { readonly status: 'clean'; readonly entry: SettingsDraftEntry }
  | { readonly status: 'conflict'; readonly entry: SettingsDraftEntry; readonly currentFingerprint: string }
  | { readonly status: 'missing' };

/** Stable serialization so semantically equal configs always produce the same fingerprint. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

export function computeSettingsFingerprint(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

/**
 * Draft/commit/discard state for settings routes. Drafts stay in memory only and
 * this store never logs bodies, so credential-shaped drafts never reach logs.
 */
export class SettingsDraftStore {
  private readonly drafts = new Map<string, SettingsDraftEntry>();
  private readonly now: () => Date;

  constructor(runtime: { now?: () => Date } = {}) {
    this.now = runtime.now || (() => new Date());
  }

  public saveDraft(routeKey: string, body: unknown, savedConfig: unknown): SettingsDraftEntry {
    const entry: SettingsDraftEntry = {
      routeKey,
      body,
      savedFingerprint: computeSettingsFingerprint(savedConfig),
      savedAt: this.now().toISOString(),
    };
    this.drafts.set(routeKey, entry);
    return entry;
  }

  public getDraft(routeKey: string): SettingsDraftEntry | null {
    return this.drafts.get(routeKey) ?? null;
  }

  /**
   * Reviews whether the draft may commit against the current saved config.
   * Non-mutating: the caller applies the config first and then discards the draft,
   * so a failed apply never loses the draft.
   */
  public reviewCommit(routeKey: string, currentSavedConfig: unknown): SettingsDraftReview {
    const entry = this.drafts.get(routeKey);
    if (!entry) {
      return { status: 'missing' };
    }
    const currentFingerprint = computeSettingsFingerprint(currentSavedConfig);
    if (currentFingerprint !== entry.savedFingerprint) {
      return { status: 'conflict', entry, currentFingerprint };
    }
    return { status: 'clean', entry };
  }

  public discard(routeKey: string): boolean {
    return this.drafts.delete(routeKey);
  }
}
