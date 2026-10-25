/**
 * The Zavorth brand notebook.
 *
 * These tests prove the wiring contract between the notebook and the studio
 * panel that consumes it: the values the canvas shipped with are exactly the
 * ones the notebook resolves to, so deriving the panel fallback from the
 * design system changes nothing about how the surface looks — it only
 * changes who owns the truth. The contrast rules the brand declares must
 * also hold against the notebook's own tokens, judged by the canonical
 * math.
 */

import { describe, expect, it } from '@jest/globals';
import {
  resolveDesignTokenSet,
  serializeDesignTokensAsCss,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignTokenContract.js';
import {
  auditDesignSystemContrast,
  designSystemSchema,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignSystemContract.js';
import {
  ZAVORTH_BRAND_DESIGN_SYSTEM,
} from '../../../../../src/domain/ecosystem/application/contracts/ZavorthBrandDesignSystem.js';

/** The literal the studio panel used to keep inline, before the notebook existed. */
const HISTORICAL_PANEL_DEFAULTS: Record<string, string> = {
  '--zv-color-bg': '#0b0c10',
  '--zv-color-surface': '#14161f',
  '--zv-color-primary': '#6366f1',
  '--zv-color-secondary': '#38bdf8',
  '--zv-color-accent': '#a855f7',
  '--zv-color-text': '#f8fafc',
  '--zv-color-muted': '#94a3b8',
  '--zv-color-border': '#252936',
  '--zv-font-sans': 'Inter, system-ui, sans-serif',
  '--zv-font-mono': 'JetBrains Mono, monospace',
  '--zv-spacing-xs': '4px',
  '--zv-spacing-sm': '8px',
  '--zv-spacing-md': '16px',
  '--zv-spacing-lg': '24px',
  '--zv-spacing-xl': '32px',
  '--zv-radius-sm': '4px',
  '--zv-radius-md': '8px',
  '--zv-radius-lg': '16px',
  '--zv-radius-full': '9999px',
};

/** The derivation the panel performs: resolved tokens as a CSS variable record. */
function brandDefaultsAsRecord(): Record<string, string> {
  const resolution = resolveDesignTokenSet(ZAVORTH_BRAND_DESIGN_SYSTEM.tokens);
  if (!resolution.ok) {
    throw new Error(`The brand notebook must resolve: ${resolution.issues.join('; ')}`);
  }
  const record: Record<string, string> = {};
  for (const token of resolution.tokens) {
    record[`--${token.name}`] = String(token.value);
  }
  return record;
}

describe('the Zavorth brand notebook', () => {
  it('is a valid design system by its own schema', () => {
    expect(() => designSystemSchema.parse(ZAVORTH_BRAND_DESIGN_SYSTEM)).not.toThrow();
  });

  it('resolves to exactly the defaults the canvas shipped with', () => {
    expect(brandDefaultsAsRecord()).toEqual(HISTORICAL_PANEL_DEFAULTS);
  });

  it('serializes each brand variable verbatim', () => {
    const resolution = resolveDesignTokenSet(ZAVORTH_BRAND_DESIGN_SYSTEM.tokens);
    if (!resolution.ok) {
      throw new Error('unreachable: resolution proven above');
    }
    const css = serializeDesignTokensAsCss(resolution.tokens);
    expect(css).toContain('--zv-color-bg: #0b0c10;');
    expect(css).toContain('--zv-font-sans: Inter, system-ui, sans-serif;');
    expect(css).toContain('--zv-radius-full: 9999px;');
  });

  it('holds every contrast rule it declares, with none unassessable', () => {
    const audit = auditDesignSystemContrast(ZAVORTH_BRAND_DESIGN_SYSTEM);
    if (!audit.ok) {
      throw new Error(`The notebook must audit cleanly: ${audit.issues.join('; ')}`);
    }
    expect(audit.findings).toHaveLength(ZAVORTH_BRAND_DESIGN_SYSTEM.contrastRules.length);
    for (const finding of audit.findings) {
      expect(finding.ratio).not.toBeNull();
      expect(finding.passes).toBe(true);
    }
  });
});
