import React, { useMemo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Canonical LaTeX source for one expression, with the delimiters it was
 * authored under, so "copy as LaTeX" round-trips back into any renderer.
 */
export function formatMathSource(expression: string, display: boolean): string {
  const cleaned = expression.trim();
  return display ? `$$${cleaned}$$` : `$${cleaned}$`;
}

function copyMathSource(text: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    void navigator.clipboard.writeText(text);
  }
}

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
  const [copied, setCopied] = useState(false);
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

  const copyButton = display ? (
    <button
      type="button"
      data-testid="math-expression-copy"
      title="Copy as LaTeX"
      aria-label="Copy as LaTeX"
      onClick={() => {
        copyMathSource(formatMathSource(expression, true));
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="absolute right-1 top-1 rounded-md px-1.5 py-0.5 text-[10px] leading-none text-zv-muted opacity-0 transition-opacity hover:bg-zv-hover hover:text-zv-primary focus-visible:opacity-100 group-hover/math:opacity-100 cursor-pointer"
    >
      {copied ? 'Copied' : 'Copy LaTeX'}
    </button>
  ) : null;

  if (!renderedHtml) {
    const fallback = formatMathExpressionText(expression);
    return display ? (
      <div
        data-testid="math-expression-block"
        className="group/math relative my-3 overflow-x-auto py-1 text-center font-serif text-[15px] text-zv-primary"
      >
        {copyButton}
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
        className="group/math relative my-3 overflow-x-auto py-1 text-center text-[15.5px] text-zv-primary [&_.katex-display]:m-0"
      >
        {copyButton}
        <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
      </div>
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
