/**
 * The design system — the brand's notebook.
 *
 * A design system is one brand's identity in one artifact: the tokens (what
 * the surface renders from) and the quality rules (what the surface must
 * hold). It composes the token layer instead of duplicating it, and its
 * contrast rules are judged by the tweak layer's live check — the same math,
 * the same thresholds, one truth for the panel and the audit.
 *
 * Create with the notebook of a client and everything is born on-brand; the
 * system enforces its own rules, so a design that breaks them is named as it
 * happens. Swapping notebooks swaps brands; nothing else changes.
 *
 * This module is dependency-free and deterministic, the same discipline as the
 * token and tweak layers.
 */

import { CONTRACTS } from '../../../../contracts/registry.js';
import { z } from 'zod';
import {
  designTokenSetSchema,
  resolveDesignTokenSet,
} from './DesignTokenContract.js';
import {
  CONTRAST_NORMAL_TEXT_MINIMUM,
  auditTokenContrast,
  type DesignContrastCheck,
} from './DesignTweakContract.js';

export const ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN_SYSTEM;

/** One quality rule: a token pair that must hold a contrast minimum. */
export const designSystemContrastRuleSchema = z.object({
  /** The token names of the pair, e.g. `color-text` over `color-surface`. */
  foreground: z.string().min(1),
  background: z.string().min(1),
  /** The minimum the pair must hold; defaults to the WCAG AA body threshold. */
  minimum: z.number().positive().optional(),
});

export type DesignSystemContrastRule = z.infer<typeof designSystemContrastRuleSchema>;

export const designSystemSchema = z.object({
  contractVersion: z.literal(ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION),
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, 'The design system id is a lowercase slug.'),
  label: z.string().min(1),
  version: z.string().min(1),
  tokens: designTokenSetSchema,
  contrastRules: z.array(designSystemContrastRuleSchema),
});

export type DesignSystem = z.infer<typeof designSystemSchema>;

/** One rule judged. */
export type DesignSystemContrastFinding = {
  foreground: string;
  background: string;
  minimum: number;
  /** The ratio, or null when the pair is not assessable (unknown color, missing token). */
  ratio: number | null;
  passes: boolean | null;
};

export type DesignSystemContrastAudit =
  | { ok: true; findings: DesignSystemContrastFinding[] }
  | { ok: false; issues: string[] };

/**
 * Judges every contrast rule of a design system against its own tokens.
 *
 * The audit fails closed twice: tokens that do not resolve are refused with
 * the offending name, and a pair that cannot be assessed (an unknown color)
 * is reported as `null` — never as passing. The critique layer's own audits
 * carry the element-level judgment; this is the brand-level judgment, from
 * the notebook the surface was born from.
 */
export function auditDesignSystemContrast(system: DesignSystem): DesignSystemContrastAudit {
  const resolution = resolveDesignTokenSet(system.tokens);
  if (!resolution.ok) {
    return { ok: false, issues: resolution.issues };
  }

  const findings: DesignSystemContrastFinding[] = [];
  for (const rule of system.contrastRules) {
    const minimum = rule.minimum ?? CONTRAST_NORMAL_TEXT_MINIMUM;
    const check: DesignContrastCheck | null = auditTokenContrast(resolution, {
      foreground: rule.foreground,
      background: rule.background,
    });
    findings.push({
      foreground: rule.foreground,
      background: rule.background,
      minimum,
      ratio: check?.ratio ?? null,
      passes: check?.ratio === null || check === null ? null : (check.ratio ?? 0) >= minimum,
    });
  }

  return { ok: true, findings };
}
