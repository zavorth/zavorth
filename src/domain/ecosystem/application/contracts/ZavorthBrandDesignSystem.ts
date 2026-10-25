/**
 * The Zavorth brand notebook — the canvas defaults as a first-class artifact.
 *
 * The studio panel used to keep its default CSS variables as an inline
 * literal next to the fallback logic. This module is that literal, promoted
 * to the one place a brand identity belongs: a design system composed of
 * the token set (what the canvas renders from) and the contrast rules the
 * brand holds itself to (what the audit judges). The panel now derives its
 * fallback from here, so the two can never drift apart again.
 *
 * The values are exactly the ones the canvas shipped with — this module
 * changes nothing about how the surface looks; it changes who owns the
 * truth about it. Swapping the notebook swaps the brand; nothing else
 * changes.
 */

import { ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION } from './DesignTokenContract.js';
import { ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION, type DesignSystem } from './DesignSystemContract.js';

export const ZAVORTH_BRAND_DESIGN_SYSTEM: DesignSystem = {
  contractVersion: ZAVORTH_DESIGN_SYSTEM_CONTRACT_VERSION,
  id: 'zavorth-canvas-default',
  label: 'Zavorth Canvas Default',
  version: '2026-10-24.0',
  tokens: {
    contractVersion: ZAVORTH_DESIGN_TOKEN_CONTRACT_VERSION,
    id: 'zavorth-canvas-default',
    label: 'Zavorth Canvas Default',
    version: '2026-10-24.0',
    tokens: {
      'zv-color-bg': { kind: 'color', value: '#0b0c10' },
      'zv-color-surface': { kind: 'color', value: '#14161f' },
      'zv-color-primary': { kind: 'color', value: '#6366f1' },
      'zv-color-secondary': { kind: 'color', value: '#38bdf8' },
      'zv-color-accent': { kind: 'color', value: '#a855f7' },
      'zv-color-text': { kind: 'color', value: '#f8fafc' },
      'zv-color-muted': { kind: 'color', value: '#94a3b8' },
      'zv-color-border': { kind: 'color', value: '#252936' },
      // Font stacks are raw family lists in the canvas, not full type
      // scales — raw keeps the serialized variable verbatim.
      'zv-font-sans': { kind: 'raw', value: 'Inter, system-ui, sans-serif' },
      'zv-font-mono': { kind: 'raw', value: 'JetBrains Mono, monospace' },
      'zv-spacing-xs': { kind: 'spacing', value: '4px' },
      'zv-spacing-sm': { kind: 'spacing', value: '8px' },
      'zv-spacing-md': { kind: 'spacing', value: '16px' },
      'zv-spacing-lg': { kind: 'spacing', value: '24px' },
      'zv-spacing-xl': { kind: 'spacing', value: '32px' },
      'zv-radius-sm': { kind: 'radius', value: '4px' },
      'zv-radius-md': { kind: 'radius', value: '8px' },
      'zv-radius-lg': { kind: 'radius', value: '16px' },
      'zv-radius-full': { kind: 'radius', value: '9999px' },
    },
  },
  contrastRules: [
    // Body text on the two backgrounds the canvas actually paints it on.
    { foreground: 'zv-color-text', background: 'zv-color-bg' },
    { foreground: 'zv-color-text', background: 'zv-color-surface' },
    // Secondary/muted copy sits on the page background.
    { foreground: 'zv-color-muted', background: 'zv-color-bg' },
  ],
};
