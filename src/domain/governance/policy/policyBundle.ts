import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const policyBundleSchema = z.object({
  version: z.number().optional(),
  security: z.object({
    consecutiveDeniesToSuspend: z.number().int().min(1).max(100).optional(),
    sessionDeniesToSuspend: z.number().int().min(1).max(1000).optional(),
  }).optional(),
  patch: z.object({
    fuzzyDriftRadius: z.number().int().min(1).max(200).optional(),
    fuzzySimilarityThreshold: z.number().min(0.01).max(1).optional(),
  }).optional(),
  condenser: z.object({
    maxErrorLines: z.number().int().min(1).max(120).optional(),
    maxDetailChars: z.number().int().min(100).max(60000).optional(),
    errorContextLines: z.number().int().min(0).max(10).optional(),
  }).optional(),
  innerLoop: z.object({
    maxContentBytes: z.number().int().min(1024).max(4 * 1024 * 1024).optional(),
    maxReportedErrors: z.number().int().min(1).max(10).optional(),
  }).optional(),
  subagents: z.object({
    deniedAttemptsToFlag: z.number().int().min(1).max(50).optional(),
  }).optional(),
});

export type PolicyBundle = {
  version: number;
  security: { consecutiveDeniesToSuspend: number; sessionDeniesToSuspend: number };
  patch: { fuzzyDriftRadius: number; fuzzySimilarityThreshold: number };
  condenser: { maxErrorLines: number; maxDetailChars: number; errorContextLines: number };
  innerLoop: { maxContentBytes: number; maxReportedErrors: number };
  subagents: { deniedAttemptsToFlag: number };
  source: 'file' | 'defaults';
};

const DEFAULT_BUNDLE: PolicyBundle = {
  version: 1,
  security: { consecutiveDeniesToSuspend: 3, sessionDeniesToSuspend: 20 },
  patch: { fuzzyDriftRadius: 60, fuzzySimilarityThreshold: 1 },
  condenser: { maxErrorLines: 40, maxDetailChars: 8000, errorContextLines: 2 },
  innerLoop: { maxContentBytes: 524288, maxReportedErrors: 3 },
  subagents: { deniedAttemptsToFlag: 3 },
  source: 'defaults',
};

let cached: PolicyBundle | null = null;
let cachedMtimeMs: number | null = null;
let cachedPath: string | null = null;

function bundlePath(): string {
  const override = String(process.env.ZAVORTH_POLICY_BUNDLE_PATH || '').trim();
  if (override && path.isAbsolute(override)) {
    return override;
  }
  return path.join(process.cwd(), 'config', 'policy-bundle.v1.json');
}

/**
 * Resolves the governance tuning bundle. File values override built-in
 * defaults per-field; missing or invalid files fall back to defaults so a
 * bad config can never open a safety hole or break startup.
 */
export function resolvePolicyBundle(): PolicyBundle {
  const filePath = bundlePath();
  try {
    const stat = fs.statSync(filePath);
    if (cached && cachedPath === filePath && cachedMtimeMs === stat.mtimeMs) {
      return cached;
    }
    const parsed = policyBundleSchema.parse(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    cached = {
      version: parsed.version ?? 1,
      security: {
        consecutiveDeniesToSuspend: parsed.security?.consecutiveDeniesToSuspend ?? DEFAULT_BUNDLE.security.consecutiveDeniesToSuspend,
        sessionDeniesToSuspend: parsed.security?.sessionDeniesToSuspend ?? DEFAULT_BUNDLE.security.sessionDeniesToSuspend,
      },
      patch: {
        fuzzyDriftRadius: parsed.patch?.fuzzyDriftRadius ?? DEFAULT_BUNDLE.patch.fuzzyDriftRadius,
        fuzzySimilarityThreshold: parsed.patch?.fuzzySimilarityThreshold ?? DEFAULT_BUNDLE.patch.fuzzySimilarityThreshold,
      },
      condenser: {
        maxErrorLines: parsed.condenser?.maxErrorLines ?? DEFAULT_BUNDLE.condenser.maxErrorLines,
        maxDetailChars: parsed.condenser?.maxDetailChars ?? DEFAULT_BUNDLE.condenser.maxDetailChars,
        errorContextLines: parsed.condenser?.errorContextLines ?? DEFAULT_BUNDLE.condenser.errorContextLines,
      },
      innerLoop: {
        maxContentBytes: parsed.innerLoop?.maxContentBytes ?? DEFAULT_BUNDLE.innerLoop.maxContentBytes,
        maxReportedErrors: parsed.innerLoop?.maxReportedErrors ?? DEFAULT_BUNDLE.innerLoop.maxReportedErrors,
      },
      subagents: {
        deniedAttemptsToFlag: parsed.subagents?.deniedAttemptsToFlag ?? DEFAULT_BUNDLE.subagents.deniedAttemptsToFlag,
      },
      source: 'file',
    };
    cachedMtimeMs = stat.mtimeMs;
    cachedPath = filePath;
    return cached;
  } catch {
    if (cached && cached.source === 'defaults' && cachedPath === filePath) {
      return cached;
    }
    cached = { ...DEFAULT_BUNDLE, source: 'defaults' };
    cachedMtimeMs = null;
    cachedPath = filePath;
    return cached;
  }
}

export function resetPolicyBundleCacheForTests(): void {
  cached = null;
  cachedMtimeMs = null;
  cachedPath = null;
}
