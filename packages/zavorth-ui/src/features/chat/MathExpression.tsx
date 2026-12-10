import React from 'react';

export interface MathExpressionProps {
  readonly expression: string;
  readonly display?: boolean;
}

const SYMBOL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\alpha\b/g, String.fromCodePoint(0x03b1)],
  [/\\beta\b/g, String.fromCodePoint(0x03b2)],
  [/\\gamma\b/g, String.fromCodePoint(0x03b3)],
  [/\\delta\b/g, String.fromCodePoint(0x03b4)],
  [/\\theta\b/g, String.fromCodePoint(0x03b8)],
  [/\\lambda\b/g, String.fromCodePoint(0x03bb)],
  [/\\mu\b/g, String.fromCodePoint(0x03bc)],
  [/\\pi\b/g, String.fromCodePoint(0x03c0)],
  [/\\sigma\b/g, String.fromCodePoint(0x03c3)],
  [/\\phi\b/g, String.fromCodePoint(0x03c6)],
  [/\\omega\b/g, String.fromCodePoint(0x03c9)],
  [/\\sum\b/g, '∑'],
  [/\\prod\b/g, '∏'],
  [/\\int\b/g, '∫'],
  [/\\infty\b/g, '∞'],
  [/\\pm\b/g, '±'],
  [/\\times\b/g, String.fromCodePoint(0x00d7)],
  [/\\cdot\b/g, '·'],
  [/\\div\b/g, String.fromCodePoint(0x00f7)],
  [/\\leq\b/g, '≤'],
  [/\\geq\b/g, '≥'],
  [/\\neq\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\to\b|\\rightarrow\b/g, '→'],
  [/\\sqrt\{([^}]+)\}/g, '√($1)'],
  [/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)'],
];

/**
 * Formats LaTeX/KaTeX math expressions cleanly without external CDN fetches or
 * dangerous HTML injection, ready to upgrade seamlessly if `katex` is bundled.
 */
export function formatMathExpressionText(raw: string): string {
  let out = raw.trim();
  for (const [pattern, replacement] of SYMBOL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export const MathExpression: React.FC<MathExpressionProps> = ({
  expression,
  display = false,
}) => {
  const formatted = formatMathExpressionText(expression);
  if (display) {
    return (
      <div
        data-testid="math-expression-block"
        className="my-2 overflow-x-auto rounded-lg border border-zv-line-subtle bg-zv-sunken/70 px-3 py-2 text-center font-serif text-[14px] text-zv-primary tracking-wide"
      >
        {formatted}
      </div>
    );
  }
  return (
    <span
      data-testid="math-expression-inline"
      className="rounded bg-zv-sunken/80 px-1 py-0.5 font-serif text-[13px] text-zv-primary"
    >
      {formatted}
    </span>
  );
};
