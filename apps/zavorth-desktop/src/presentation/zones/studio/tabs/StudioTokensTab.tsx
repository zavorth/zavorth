import React, { useState } from 'react';
import {
  IconPalette,
  IconCopy,
  IconCheck,
  IconShieldCheck,
} from '@tabler/icons-react';
import type { StudioTokenItem } from '../../../../core/studio/StudioContracts';

export interface StudioTokensTabProps {
  readonly tokens: readonly StudioTokenItem[];
}

export const StudioTokensTab: React.FC<StudioTokensTabProps> = ({ tokens }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);

  const colors = tokens.filter((t) => t.category === 'color');
  const metrics = tokens.filter((t) => t.category === 'metric' || t.category === 'font');

  const handleCopyValue = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleCopyCssVariables = () => {
    const cssBody = tokens.map((t) => `  ${t.key}: ${t.value};`).join('\n');
    navigator.clipboard.writeText(`:root {\n${cssBody}\n}`);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  return (
    <div data-testid="studio-tokens-tab" className="flex-1 p-6 overflow-y-auto bg-zv-canvas flex flex-col gap-6 text-[12px] select-text">
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-4 border-b border-zv-line">
        <div className="flex items-center gap-2.5">
          <IconPalette size={18} className="text-zv-accent" />
          <div>
            <h2 className="text-[15px] font-bold text-zv-primary">Design System Token Registry</h2>
            <p className="text-[11.5px] text-zv-muted">
              Active CSS custom properties, responsive scales, and harmonic color palette tokens.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyCssVariables}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium bg-zv-sunken border border-zv-line hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer shadow-xs"
        >
          {copiedAll ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
          <span>{copiedAll ? 'Copied :root' : 'Copy CSS Variables'}</span>
        </button>
      </div>

      {/* Brand Color Palette Swatches */}
      <div>
        <h3 className="text-[13px] font-semibold text-zv-primary mb-3">Color Palette Swatches</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-3">
          {colors.map((c) => {
            const isCopied = copiedKey === c.key;
            return (
              <div
                key={c.key}
                onClick={() => handleCopyValue(c.key, c.value)}
                className="p-2.5 rounded-xl border border-zv-line bg-zv-raised hover:border-zv-line-accent/50 transition-all cursor-pointer shadow-xs flex flex-col gap-2 group"
                title="Click to copy value"
              >
                <div
                  className="w-full h-12 rounded-lg border border-white/10 shadow-inner"
                  style={{ backgroundColor: c.value }}
                />
                <div className="flex flex-col min-w-0">
                  <span className="font-mono text-[10px] text-zv-primary font-medium truncate">
                    {c.key.replace('--color-zv-', '')}
                  </span>
                  <span className="font-mono text-[9.5px] text-zv-muted flex items-center justify-between">
                    <span>{c.value}</span>
                    {isCopied && <IconCheck size={10} className="text-zv-success" />}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Typography & Spacing Scales */}
      <div>
        <h3 className="text-[13px] font-semibold text-zv-primary mb-3">Metrics, Scales &amp; Spacing</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-[11px]">
          {metrics.map((m) => (
            <div
              key={m.key}
              onClick={() => handleCopyValue(m.key, m.value)}
              className="p-3 rounded-xl border border-zv-line bg-zv-raised hover:bg-zv-hover/50 transition-colors cursor-pointer flex items-center justify-between shadow-xs"
            >
              <span className="text-zv-secondary">{m.key}</span>
              <strong className="text-zv-primary">{m.value}</strong>
            </div>
          ))}
        </div>
      </div>

      {/* Brand Contrast Verification Section */}
      <div className="p-4 rounded-xl border border-zv-line bg-zv-raised/70">
        <div className="flex items-center gap-2 mb-2">
          <IconShieldCheck size={15} className="text-zv-success" />
          <h4 className="font-semibold text-zv-primary text-[12.5px]">Contrast Validation Rules</h4>
        </div>
        <p className="text-[11.5px] text-zv-muted leading-relaxed">
          All text and accent color pairings evaluate to ≥ 4.5:1 for normal body text and ≥ 3.0:1 for large graphical components in accordance with SC 1.4.3.
        </p>
      </div>
    </div>
  );
};
