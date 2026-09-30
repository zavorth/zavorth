import * as fs from 'node:fs';
import { z } from 'zod';

/**
 * Retry semantics shared by the runtime failure policy.
 *
 * terminal: the failure is permanent for this target; retrying cannot succeed.
 * bounded: a short, small-count retry horizon (bad gateways, transient host limits).
 * persistent: a long retry horizon with growing backoff (rate limits, overload).
 */
export type RetryClass = 'terminal' | 'persistent' | 'bounded';

export const HostErrorRuleSchema = z
  .object({
    id: z.string().min(1),
    /** Confidence lives only in the provider id declared by the adapter boundary. */
    providerId: z.string().min(1),
    httpStatus: z.number().int().optional(),
    errorCode: z.string().min(1).optional(),
    retryClass: z.enum(['terminal', 'persistent', 'bounded']),
  })
  .refine((rule) => rule.httpStatus !== undefined || rule.errorCode !== undefined, {
    message: 'host error rule must match on httpStatus or errorCode',
  });

export type HostErrorRule = z.infer<typeof HostErrorRuleSchema>;

export const HostErrorCatalogSchema = z.object({
  rules: z.array(HostErrorRuleSchema),
});

export type HostErrorCatalogData = z.infer<typeof HostErrorCatalogSchema>;

/**
 * Data-driven, boundary-scoped error rules. Rules match the structured fields the
 * protocol adapters already extract (httpStatus, errorCode) instead of re-parsing
 * vendor payloads, and they always outrank the generic status table when matched.
 */
export class HostErrorCatalog {
  private constructor(private readonly rules: readonly HostErrorRule[]) {}

  public static empty(): HostErrorCatalog {
    return new HostErrorCatalog([]);
  }

  /** Returns null when the data violates the schema; callers keep the previous snapshot. */
  public static fromData(data: unknown): HostErrorCatalog | null {
    const parsed = HostErrorCatalogSchema.safeParse(data);
    if (!parsed.success) {
      return null;
    }
    return new HostErrorCatalog(parsed.data.rules);
  }

  public match(input: {
    providerId?: string;
    httpStatus?: number;
    errorCode?: string;
  }): HostErrorRule | null {
    if (input.providerId === undefined) {
      return null;
    }
    for (const rule of this.rules) {
      if (rule.providerId !== input.providerId) {
        continue;
      }
      if (rule.httpStatus !== undefined && rule.httpStatus !== input.httpStatus) {
        continue;
      }
      if (rule.errorCode !== undefined && rule.errorCode !== input.errorCode) {
        continue;
      }
      return rule;
    }
    return null;
  }

  public get size(): number {
    return this.rules.length;
  }
}

/**
 * Fail-closed catalog holder. Replacing the catalog with invalid data keeps the
 * previous snapshot instead of degrading to an empty or half-parsed rule set.
 */
export class HostErrorCatalogStore {
  private current: HostErrorCatalog;

  constructor(initial: HostErrorCatalog = HostErrorCatalog.empty()) {
    this.current = initial;
  }

  public get(): HostErrorCatalog {
    return this.current;
  }

  /** Returns false and keeps the previous snapshot when the data is invalid. */
  public replace(data: unknown): boolean {
    const next = HostErrorCatalog.fromData(data);
    if (!next) {
      return false;
    }
    this.current = next;
    return true;
  }
}

export interface HostErrorCatalogFileResult {
  readonly catalog: HostErrorCatalog;
  /** True when a file existed but violated the schema; the empty catalog keeps boot fail-closed. */
  readonly invalid: boolean;
}

/** Loads the optional host error catalog file. Missing file = empty catalog; malformed file = empty + invalid flag. */
export function readHostErrorCatalogFile(filePath: string): HostErrorCatalogFileResult {
  try {
    if (!fs.existsSync(filePath)) {
      return { catalog: HostErrorCatalog.empty(), invalid: false };
    }
    const data: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const catalog = HostErrorCatalog.fromData(data);
    return catalog
      ? { catalog, invalid: false }
      : { catalog: HostErrorCatalog.empty(), invalid: true };
  } catch {
    return { catalog: HostErrorCatalog.empty(), invalid: true };
  }
}
