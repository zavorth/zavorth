import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface MathExpressionProps {
  readonly expression: string;
  readonly display?: boolean;
}

const SYMBOL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\alpha\b/g, String.fromCodePoint(0x03b1)],
  [/\\beta\b/g, String.fromCodePoint(0x03b2)],
  [/\\gamma\b/g, String.fromCodePoint(0x03b3)],
  [/\\delta\b/g, String.fromCodePoint(0x03b4)],
  [/\\Delta\b/g, String.fromCodePoint(0x0394)],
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

/** Plain-text fallback formatter for non-HTML environments and error recovery. */
export function formatMathExpressionText(raw: string): string {
  let out = raw.trim();
  out = out.replace(/\\text\{([^}]*)\}/g, '$1');
  out = out.replace(/\\mathrm\{([^}]*)\}/g, '$1');
  out = out.replace(/\\qquad/g, '    ');
  out = out.replace(/\\quad/g, '   ');
  for (const [pattern, replacement] of SYMBOL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Renders LaTeX math expressions natively via KaTeX (trust: false) with clean,
 * publication-grade typography and zero heavy box chrome.
 */
export const MathExpression: React.FC<MathExpressionProps> = ({
  expression,
  display = false,
}) => {
  const renderedHtml = useMemo(() => {
    const cleaned = expression.trim();
    if (!cleaned) return '';
    try {
      return katex.renderToString(cleaned, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: false,
        output: 'htmlAndMathml',
      });
    } catch {
      return '';
    }
  }, [expression, display]);

  if (!renderedHtml) {
    const fallback = formatMathExpressionText(expression);
    return display ? (
      <div
        data-testid="math-expression-block"
        className="my-3 overflow-x-auto py-1 text-center font-serif text-[15px] text-zv-primary"
      >
        {fallback}
      </div>
    ) : (
      <span
        data-testid="math-expression-inline"
        className="font-serif text-[14px] text-zv-primary"
      >
        {fallback}
      </span>
    );
  }

  if (display) {
    return (
      <div
        data-testid="math-expression-block"
        className="my-3 overflow-x-auto py-1 text-center text-[15.5px] text-zv-primary [&_.katex-display]:m-0"
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <span
      data-testid="math-expression-inline"
      className="inline-block align-baseline text-zv-primary [&_.katex]:text-[1em]"
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};
