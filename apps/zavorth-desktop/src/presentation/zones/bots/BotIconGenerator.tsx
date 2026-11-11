import React, { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconSparkles,
  IconRefresh,
  IconCheck,
  IconPalette,
} from '@tabler/icons-react';

export interface GeneratedIconDraft {
  readonly id: string;
  readonly label: string;
  readonly svgDataUri: string;
}

export interface BotIconGeneratorProps {
  readonly initialPrompt?: string | undefined;
  readonly onSelectIcon: (iconSvgDataUri: string) => void;
  readonly onCancel?: (() => void) | undefined;
}

/**
 * The palettes the generator paints with.
 *
 * These are **art data**, not UI colours: they are the colours of the SVG the
 * generator produces, and they belong to the artwork rather than to the
 * design system. The same exception that the brand registry takes in the
 * shared package — a third party's identity is not a design token.
 */
const STYLE_PRESETS = [
  { id: 'cyberpunk', label: 'Cyberpunk Neon', colors: ['#06b6d4', '#ec4899', '#8b5cf6'] },
  { id: 'pixel', label: 'Pixel Sentry', colors: ['#10b981', '#3b82f6', '#6366f1'] },
  { id: 'hologram', label: 'Hologram Core', colors: ['#38bdf8', '#818cf8', '#c084fc'] },
  { id: 'steampunk', label: 'Clockwork Brass', colors: ['#f59e0b', '#d97706', '#b45309'] },
  { id: 'minimal', label: 'Obsidian Minimal', colors: ['#94a3b8', '#64748b', '#475569'] },
] as const;

/**
 * The colours of one generated mark.
 *
 * Art data, for the same reason as {@link STYLE_PRESETS}: the generator
 * paints with them, so they are the artwork's colours and not the product's.
 */
interface MarkPalette {
  readonly bg: string;
  readonly stroke: string;
  readonly glow: string;
  readonly fill: string;
}

/**
 * The palette of every known style.
 *
 * The value is nullable on purpose: the style comes from a caller, so an
 * unknown style is a real possibility and not a type error.
 */
const PALETTE_BY_STYLE: Readonly<Record<string, MarkPalette | undefined>> = {
  cyberpunk: { bg: '#0b0f19', stroke: '#06b6d4', glow: '#ec4899', fill: '#1e1b4b' },
  pixel: { bg: '#022c22', stroke: '#10b981', glow: '#34d399', fill: '#064e3b' },
  hologram: { bg: '#0f172a', stroke: '#38bdf8', glow: '#818cf8', fill: '#1e293b' },
  steampunk: { bg: '#1c1917', stroke: '#f59e0b', glow: '#fbbf24', fill: '#451a03' },
  minimal: { bg: '#18181b', stroke: '#a1a1aa', glow: '#e4e4e7', fill: '#27272a' },
};

const FALLBACK_PALETTE: MarkPalette = {
  bg: '#0f172a',
  stroke: '#38bdf8',
  glow: '#818cf8',
  fill: '#1e293b',
};

function generateProceduralSvg(seed: string, styleId: string, index: number): string {
  // A style the catalogue does not know still has to paint something.
  const styles: MarkPalette | undefined = PALETTE_BY_STYLE[styleId];
  const palette = styles ?? FALLBACK_PALETTE;

  // Seed variation offsets
  const hash = (seed + index).split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const headRadius = 26 + (hash % 6);
  const eyeRadius = 4 + (hash % 3);
  const antennaHeight = 12 + (hash % 8);
  const hasVisor = hash % 2 === 0;

  const svgContent = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
      <rect width="100" height="100" rx="20" fill="${palette.bg}" stroke="${palette.stroke}" stroke-width="2" />
      <line x1="50" y1="20" x2="50" y2="${20 - antennaHeight}" stroke="${palette.glow}" stroke-width="3" stroke-linecap="round" />
      <circle cx="50" cy="${16 - antennaHeight}" r="4" fill="${palette.glow}" />
      <rect x="${50 - headRadius}" y="${52 - headRadius}" width="${headRadius * 2}" height="${headRadius * 1.8}" rx="8" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="2.5" />
      ${
        hasVisor
          ? `<rect x="${50 - headRadius + 6}" y="42" width="${headRadius * 2 - 12}" height="10" rx="3" fill="${palette.glow}" opacity="0.9" />`
          : `
            <circle cx="${50 - 10}" cy="46" r="${eyeRadius}" fill="${palette.glow}" />
            <circle cx="${50 + 10}" cy="46" r="${eyeRadius}" fill="${palette.glow}" />
          `
      }
      <line x1="38" y1="62" x2="62" y2="62" stroke="${palette.stroke}" stroke-width="2.5" stroke-linecap="round" />
      <circle cx="50" cy="84" r="3" fill="${palette.stroke}" opacity="0.6" />
    </svg>
  `.trim();

  return `data:image/svg+xml;utf8,${encodeURIComponent(svgContent)}`;
}

export const BotIconGenerator: React.FC<BotIconGeneratorProps> = ({
  initialPrompt = 'Autonomous Code Sentinel',
  onSelectIcon,
  onCancel,
}) => {
  const t = useTranslator();
  const [prompt, setPrompt] = useState(initialPrompt);
  const [activeStyle, setActiveStyle] = useState<string>('cyberpunk');
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(0);

  const [drafts, setDrafts] = useState<readonly GeneratedIconDraft[]>(() => {
    return [0, 1, 2, 3].map((idx) => ({
      id: `draft-${idx}`,
      label: `Variant ${idx + 1}`,
      svgDataUri: generateProceduralSvg(initialPrompt, 'cyberpunk', idx),
    }));
  });

  const handleGenerate = () => {
    setIsGenerating(true);
    setTimeout(() => {
      const next = [0, 1, 2, 3].map((idx) => ({
        id: `draft-${Date.now()}-${idx}`,
        label: `Variant ${idx + 1}`,
        svgDataUri: generateProceduralSvg(prompt || 'Bot', activeStyle, idx + (Date.now() % 100)),
      }));
      setDrafts(next);
      setSelectedIndex(0);
      setIsGenerating(false);
    }, 350);
  };

  const handleAdopt = () => {
    if (selectedIndex === null) return;
    // `at` reports a missing draft instead of pretending the index exists.
    const selected = drafts.at(selectedIndex);
    if (selected) {
      onSelectIcon(selected.svgDataUri);
    }
  };

  return (
    <div className="flex flex-col gap-3 p-3.5 bg-zv-raised border border-zv-line rounded-xl select-none">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-zv-violet-soft border border-zv-line-violet flex items-center justify-center text-zv-violet">
            <IconSparkles size={14} />
          </div>
          <div>
            <h4 className="text-[12.5px] font-semibold text-zv-primary">
              {t('bots.generator.title')}</h4>
            <p className="text-[10.5px] text-zv-muted">
              {t('bots.generator.subtitle')}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating}
          className="h-7 px-2.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11px] font-medium transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
        >
          <IconRefresh size={12} className={isGenerating ? 'animate-spin' : ''} />
          <span>{isGenerating ? 'Synthesizing...' : 'Re-roll'}</span>
        </button>
      </div>

      {/* Prompt Input */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('bots.generator.prompt')}
          className="flex-1 h-8 px-2.5 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-violet transition-colors"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              handleGenerate();
            }
          }}
        />
      </div>

      {/* Style Chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10.5px] text-zv-muted flex items-center gap-1 mr-1">
          <IconPalette size={11} /> {t('bots.generator.style')}</span>
        {STYLE_PRESETS.map((preset) => {
          const isActive = activeStyle === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setActiveStyle(preset.id);
                const next = [0, 1, 2, 3].map((idx) => ({
                  id: `draft-${Date.now()}-${idx}`,
                  label: `Variant ${idx + 1}`,
                  svgDataUri: generateProceduralSvg(prompt, preset.id, idx),
                }));
                setDrafts(next);
                setSelectedIndex(0);
              }}
              className={`h-6 px-2 rounded-md text-[10.5px] font-medium transition-all flex items-center gap-1 cursor-pointer border ${
                isActive
                  ? 'bg-zv-overlay text-zv-primary border-zv-line-violet shadow-xs'
                  : 'text-zv-secondary hover:text-zv-primary bg-zv-sunken border-zv-line'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: preset.colors[0] }}
              />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4-Draft Grid Preview */}
      <div className="grid grid-cols-4 gap-2.5 pt-1">
        {drafts.map((draft, idx) => {
          const isSelected = selectedIndex === idx;
          return (
            <div
              key={draft.id}
              onClick={() => setSelectedIndex(idx)}
              className={`relative aspect-square rounded-xl p-2 flex flex-col items-center justify-center cursor-pointer transition-all border ${
                isSelected
                  ? 'bg-zv-overlay border-zv-violet ring-2 ring-zv-violet/30 shadow-md scale-102'
                  : 'bg-zv-sunken border-zv-line hover:border-zv-line-accent hover:bg-zv-hover'
              }`}
            >
              <img
                src={draft.svgDataUri}
                alt={draft.label}
                className="w-14 h-14 object-contain rounded-lg drop-shadow-sm"
              />
              <span className="text-[9.5px] text-zv-muted mt-1 font-mono">{draft.label}</span>
              {isSelected && (
                <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-zv-accent-solid text-zv-accent-contrast flex items-center justify-center shadow-xs">
                  <IconCheck size={10} stroke={2.5} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Controls */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t border-zv-line">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-7 px-3 rounded-lg text-[11px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('action.cancel')}</button>
        )}
        <button
          type="button"
          disabled={selectedIndex === null}
          onClick={handleAdopt}
          className="h-7 px-3.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11px] font-semibold transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
        >
          <IconCheck size={12} stroke={2.5} />
          <span>{t('bots.generator.hatch')}</span>
        </button>
      </div>
    </div>
  );
};
