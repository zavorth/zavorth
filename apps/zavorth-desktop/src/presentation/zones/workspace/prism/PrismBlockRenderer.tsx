import React, { useMemo, useState } from 'react';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  evaluatePrismFormula,
  parsePrismBlockTree,
  type PrismBlockNode,
} from '@/core/prism/prismBlockSchema';

export interface PrismBlockRendererProps {
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
}

function formatComputedMetric(
  value: number,
  prefix?: string,
  suffix?: string,
  decimals?: number,
): string {
  const digits = decimals !== undefined ? Math.max(0, Math.min(4, Math.floor(decimals))) : 2;
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(value) && decimals === undefined ? 0 : digits,
    maximumFractionDigits: digits,
  });
  return `${prefix ?? ''}${formatted}${suffix ?? ''}`;
}

function interpolateIntent(
  template: string,
  state: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_match, key: string) => {
    const val = state[key];
    return val !== undefined ? String(val) : '';
  });
}

export const PrismBlockRenderer: React.FC<PrismBlockRendererProps> = ({
  widget,
  onSendIntent,
}) => {
  const doc = useMemo(() => parsePrismBlockTree(widget.report), [widget.report]);
  const [state, setState] = useState<Record<string, string | number>>(() => ({
    ...doc.initialState,
  }));

  const updateField = (key: string, value: string | number): void => {
    setState((prev) => {
      const next = { ...prev, [key]: value };
      setDesktopWidgetState(widget.id, next);
      return next;
    });
  };

  const renderNode = (node: PrismBlockNode, idx: number): React.ReactNode => {
    switch (node.type) {
      case 'heading':
        return (
          <div key={idx} className="flex flex-col gap-0.5 pr-24">
            <div className="text-[14px] font-semibold text-zv-primary tracking-tight">
              {node.text}
            </div>
            {node.subtitle && (
              <div className="text-[12px] text-zv-muted">{node.subtitle}</div>
            )}
          </div>
        );

      case 'text':
        return (
          <p
            key={idx}
            className={`text-[12.5px] leading-relaxed ${
              node.tone === 'muted' ? 'text-zv-muted' : 'text-zv-secondary'
            }`}
          >
            {node.content}
          </p>
        );

      case 'divider':
        return <hr key={idx} className="border-0 border-t border-zv-line-subtle/70 my-1" />;

      case 'stack':
        return (
          <div
            key={idx}
            className={`flex gap-3 ${
              node.direction === 'horizontal' ? 'flex-row flex-wrap items-center' : 'flex-col'
            }`}
          >
            {node.children.map((child, cIdx) => renderNode(child, cIdx))}
          </div>
        );

      case 'grid':
        return (
          <div
            key={idx}
            className={`grid gap-3 ${
              node.columns === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {node.children.map((child, cIdx) => renderNode(child, cIdx))}
          </div>
        );

      case 'metric': {
        let displayValue = '—';
        if (node.formula) {
          const computed = evaluatePrismFormula(node.formula, state);
          if (computed !== null) {
            displayValue = formatComputedMetric(computed, node.prefix, node.suffix, node.decimals);
          }
        } else if (node.value !== undefined) {
          displayValue = `${node.prefix ?? ''}${String(node.value)}${node.suffix ?? ''}`;
        }
        return (
          <div
            key={idx}
            className="flex flex-col gap-0.5 rounded-xl border border-zv-line-subtle/70 px-3.5 py-2.5"
          >
            <span className="text-[11px] text-zv-muted">{node.label}</span>
            <span className="font-mono text-xl font-semibold text-zv-primary tabular-nums">
              {displayValue}
            </span>
          </div>
        );
      }

      case 'input': {
        const rawVal = state[node.stateKey] ?? '';
        return (
          <label key={idx} className="flex flex-col gap-1">
            <span className="text-[11.5px] font-medium text-zv-secondary">{node.label}</span>
            <input
              type={node.inputType ?? 'text'}
              value={String(rawVal)}
              placeholder={node.placeholder}
              onChange={(e) => {
                const nextVal =
                  node.inputType === 'number'
                    ? e.target.value === ''
                      ? 0
                      : Number(e.target.value)
                    : e.target.value;
                updateField(node.stateKey, nextVal);
              }}
              className="w-full rounded-lg border border-zv-line bg-zv-sunken/40 px-3 py-1.5 text-[13px] text-zv-primary placeholder:text-zv-muted focus:border-zv-primary/60 focus:outline-none"
            />
          </label>
        );
      }

      case 'slider': {
        const current = Number(state[node.stateKey] ?? node.defaultValue ?? node.min);
        const safeCurrent = Number.isFinite(current) ? current : node.min;
        return (
          <div key={idx} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-zv-secondary">{node.label}</span>
              <span className="font-mono font-medium text-zv-primary tabular-nums">
                {safeCurrent}
                {node.unit ? ` ${node.unit}` : ''}
              </span>
            </div>
            <input
              type="range"
              min={node.min}
              max={node.max}
              step={node.step ?? 1}
              value={safeCurrent}
              onChange={(e) => updateField(node.stateKey, Number(e.target.value))}
              className="w-full accent-zv-primary cursor-pointer"
            />
          </div>
        );
      }

      case 'radio-group': {
        const selected = String(state[node.stateKey] ?? '');
        return (
          <div key={idx} className="flex flex-col gap-2">
            <div className="text-[13px] font-medium text-zv-primary">{node.label}</div>
            <div
              className={
                node.layout === 'stack'
                  ? 'flex flex-col gap-2'
                  : 'flex flex-wrap items-center gap-5'
              }
            >
              {node.options.map((opt) => {
                const isChecked = selected === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField(node.stateKey, opt.id)}
                    className="inline-flex items-center gap-2 text-[13px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                  >
                    <span
                      className={`flex size-4 items-center justify-center rounded-full border transition-colors ${
                        isChecked
                          ? 'border-zv-primary bg-zv-primary'
                          : 'border-zv-line-strong bg-transparent'
                      }`}
                    >
                      {isChecked && <span className="size-1.5 rounded-full bg-zv-canvas" />}
                    </span>
                    <span className={isChecked ? 'text-zv-primary font-medium' : ''}>
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'button':
        return (
          <div key={idx} className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => {
                const prompt = node.intentPrompt
                  ? interpolateIntent(node.intentPrompt, state)
                  : `${node.label}: ${JSON.stringify(state)}`;
                onSendIntent(prompt);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                node.variant === 'secondary'
                  ? 'border border-zv-line bg-transparent text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                  : 'bg-zv-primary text-zv-canvas hover:opacity-90'
              }`}
            >
              {node.label}
            </button>
          </div>
        );
    }
  };

  if (doc.blocks.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3.5 p-4" data-testid="native-prism-ui-tree">
      {doc.blocks.map((block, idx) => renderNode(block, idx))}
    </div>
  );
};
