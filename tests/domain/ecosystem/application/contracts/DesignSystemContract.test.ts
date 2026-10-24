/**
 * The design system — the brand's notebook.
 *
 * These tests prove the internal path: the notebook composes the token layer,
 * its contrast rules are judged by the tweak layer's live check, and the
 * audit fails closed twice — tokens that do not resolve are refused with the
 * offending name, and a pair that cannot be assessed is never passing.
 */

import { describe, expect, it } from '@jest/globals';
import {
  ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
  type DesignTokenSet,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignTokenContract.js';
import {
  ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION,
  auditDesignSystemContrast,
  designSystemSchema,
  type DesignSystem,
} from '../../../../../src/domain/ecosystem/application/contracts/DesignSystemContract.js';

const tokens: DesignTokenSet['tokens'] = {
  'color-text': { kind: 'color', value: '#1a1a2e' },
  'color-muted': { kind: 'color', value: '#a0a0c0' },
  'color-surface': { kind: 'color', value: '#ffffff' },
};

function notebook(contrastRules: DesignSystem['contrastRules']): DesignSystem {
  return designSystemSchema.parse({
    contractVersion: ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION,
    id: 'brand-x',
    label: 'Brand X',
    version: '1.0.0',
    tokens: {
      contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
      id: 'brand-x',
      label: 'Brand X',
      version: '1.0.0',
      tokens,
    },
    contrastRules,
  });
}

describe('the brand notebook', () => {
  it('holds its own rules by default: WCAG AA for body text', () => {
    const audit = auditDesignSystemContrast(notebook([
      { foreground: 'color-text', background: 'color-surface' },
    ]));

    expect(audit.ok).toBe(true);
    if (!audit.ok) {
      return;
    }
    expect(audit.findings[0]).toMatchObject({
      foreground: 'color-text',
      minimum: 4.5,
      passes: true,
    });
  });

  it('names the pair that breaks the rule, with the minimum it failed', () => {
    const audit = auditDesignSystemContrast(notebook([
      { foreground: 'color-muted', background: 'color-surface' },
    ]));

    expect(audit.ok).toBe(true);
    if (!audit.ok) {
      return;
    }
    const finding = audit.findings[0];
    expect(finding?.passes).toBe(false);
    expect(finding?.ratio).not.toBeNull();
    expect(finding?.ratio ?? 0).toBeLessThan(4.5);
  });

  it('honours a rule stricter than the default', () => {
    const audit = auditDesignSystemContrast(notebook([
      { foreground: 'color-muted', background: 'color-surface', minimum: 7 },
    ]));

    expect(audit.ok).toBe(true);
    if (!audit.ok) {
      return;
    }
    expect(audit.findings[0]?.minimum).toBe(7);
    expect(audit.findings[0]?.passes).toBe(false);
  });

  it('says not assessable for a rule naming a token that does not exist', () => {
    const audit = auditDesignSystemContrast(notebook([
      { foreground: 'color-missing', background: 'color-surface' },
    ]));

    expect(audit.ok).toBe(true);
    if (!audit.ok) {
      return;
    }
    expect(audit.findings[0]).toMatchObject({ ratio: null, passes: null });
  });

  it('refuses a notebook whose tokens do not resolve, naming the token', () => {
    const broken = notebook([]);
    broken.tokens.tokens['color-text'] = { kind: 'ref', ref: 'color-missing' };

    const audit = auditDesignSystemContrast(broken);

    expect(audit.ok).toBe(false);
    if (audit.ok) {
      return;
    }
    expect(audit.issues.join(' ')).toContain('color-text');
  });

  it('is a validated artifact at the boundary: a bad rule never enters', () => {
    const parse = designSystemSchema.safeParse({
      contractVersion: ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION,
      id: 'brand-x',
      label: 'Brand X',
      version: '1.0.0',
      tokens: {
        contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
        id: 'brand-x',
        label: 'Brand X',
        version: '1.0.0',
        tokens: {},
      },
      contrastRules: [{ foreground: '', background: 'color-surface' }],
    });

    expect(parse.success).toBe(false);
  });
});
