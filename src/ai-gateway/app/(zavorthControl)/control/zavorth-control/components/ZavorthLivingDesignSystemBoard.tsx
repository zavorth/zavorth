import React, { useState, useMemo, useCallback } from 'react';
import {
  Palette,
  Sparkles,
  Copy,
  Check,
  Search,
  CheckCircle2,
  Sliders,
  Type,
  Layers,
} from 'lucide-react';
import type { CanvasThemeKey, CanvasFontKey } from './ZavorthControlCanvasPanel.js';

export interface ZavorthLivingDesignSystemBoardProps {
  readonly activeThemeKey: CanvasThemeKey;
  readonly customColorHex?: string;
  readonly activeFontKey: CanvasFontKey;
  readonly headingSizePercent: number;
  readonly bodySizePercent: number;
  readonly tokenOverrides?: Record<string, string>;
  readonly isDarkMode?: boolean;
  readonly onTweakToken?: (tokenName: string, value: string) => void;
  readonly onThemeSelect?: (themeKey: CanvasThemeKey, hex: string) => void;
  readonly onFontSelect?: (fontKey: CanvasFontKey) => void;
  readonly onClose?: () => void;
}

interface ThemePaletteDefinition {
  readonly name: string;
  readonly primary: string;
  readonly secondary: string;
  readonly accent: string;
  readonly muted: string;
  readonly border: string;
}

const THEME_PALETTES: Record<CanvasThemeKey, ThemePaletteDefinition> = {
  stone: {
    name: 'Stone',
    primary: '#c85d3e',
    secondary: '#2e2624',
    accent: '#e07a5f',
    muted: '#a89f91',
    border: 'rgba(200, 93, 62, 0.28)',
  },
  moss: {
    name: 'Moss',
    primary: '#5b7553',
    secondary: '#1e281d',
    accent: '#7ca974',
    muted: '#9ca99b',
    border: 'rgba(91, 117, 83, 0.28)',
  },
  mist: {
    name: 'Mist',
    primary: '#7b8794',
    secondary: '#21262d',
    accent: '#9fb3c8',
    muted: '#829ab1',
    border: 'rgba(123, 135, 148, 0.28)',
  },
  clay: {
    name: 'Clay',
    primary: '#c99a6b',
    secondary: '#2d2319',
    accent: '#e0b589',
    muted: '#ab9b8a',
    border: 'rgba(201, 154, 107, 0.28)',
  },
  dusk: {
    name: 'Dusk',
    primary: '#8b8fb3',
    secondary: '#202234',
    accent: '#a5a9d6',
    muted: '#9699b7',
    border: 'rgba(139, 143, 179, 0.28)',
  },
  sakura: {
    name: 'Sakura',
    primary: '#d4a5a5',
    secondary: '#302226',
    accent: '#f2c4c4',
    muted: '#bda6a6',
    border: 'rgba(212, 165, 165, 0.28)',
  },
  ink: {
    name: 'Ink',
    primary: '#121316',
    secondary: '#1e2029',
    accent: '#6366f1',
    muted: '#64748b',
    border: 'rgba(99, 102, 241, 0.28)',
  },
  custom: {
    name: 'Dynamic',
    primary: '#8b5cf6',
    secondary: '#1e1b4b',
    accent: '#a78bfa',
    muted: '#94a3b8',
    border: 'rgba(139, 92, 246, 0.28)',
  },
};

const FONT_PRESETS: Record<
  CanvasFontKey,
  { label: string; category: string; family: string; glyph: string; role: string }
> = {
  inter: {
    label: 'Inter',
    category: 'SANS',
    family: "'Inter', -apple-system, sans-serif",
    glyph: 'Aa',
    role: 'Modern & Clean',
  },
  playfair: {
    label: 'Playfair',
    category: 'SERIF',
    family: "'Playfair Display', Georgia, serif",
    glyph: 'Ag',
    role: 'Editorial & Refined',
  },
  jetbrains: {
    label: 'JetBrains',
    category: 'MONO',
    family: "'JetBrains Mono', monospace",
    glyph: '</>',
    role: 'Code & Technical',
  },
  syne: {
    label: 'Syne',
    category: 'DISPLAY',
    family: "'Syne', sans-serif",
    glyph: '✦',
    role: 'Bold & Geometric',
  },
};

export const ZavorthLivingDesignSystemBoard: React.FC<ZavorthLivingDesignSystemBoardProps> = ({
  activeThemeKey,
  customColorHex = '#8b5cf6',
  activeFontKey,
  headingSizePercent,
  bodySizePercent,
  tokenOverrides = {},
  isDarkMode = true,
  onTweakToken,
}) => {
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [copiedCssBlock, setCopiedCssBlock] = useState(false);

  const basePalette = THEME_PALETTES[activeThemeKey] || THEME_PALETTES.stone;
  const currentFont = FONT_PRESETS[activeFontKey] || FONT_PRESETS.inter;

  const resolvedPrimaryHex = useMemo(() => {
    if (tokenOverrides['--zv-color-primary']) return tokenOverrides['--zv-color-primary'];
    if (activeThemeKey === 'custom') return customColorHex;
    return basePalette.primary;
  }, [tokenOverrides, activeThemeKey, customColorHex, basePalette.primary]);

  const resolvedAccentHex = useMemo(() => {
    if (tokenOverrides['--zv-color-accent']) return tokenOverrides['--zv-color-accent'];
    if (activeThemeKey === 'custom') return customColorHex;
    return basePalette.accent;
  }, [tokenOverrides, activeThemeKey, customColorHex, basePalette.accent]);

  const resolvedSecondaryHex = useMemo(() => {
    return tokenOverrides['--zv-color-secondary'] || basePalette.secondary;
  }, [tokenOverrides, basePalette.secondary]);

  const resolvedMutedHex = useMemo(() => {
    return tokenOverrides['--zv-color-muted'] || basePalette.muted;
  }, [tokenOverrides, basePalette.muted]);

  const resolvedBorderToken = useMemo(() => {
    return tokenOverrides['--zv-color-border'] || basePalette.border;
  }, [tokenOverrides, basePalette.border]);

  const effectiveHeadingPx = Math.round(24 * (headingSizePercent / 100));
  const effectiveBodyPx = Math.round(15 * (bodySizePercent / 100));

  const colorSwatches = useMemo(
    () => [
      {
        id: 'primary',
        name: 'Primary',
        varName: '--zv-color-primary',
        hex: resolvedPrimaryHex,
        description: 'Brand core anchor',
      },
      {
        id: 'accent',
        name: 'Accent',
        varName: '--zv-color-accent',
        hex: resolvedAccentHex,
        description: 'Vibrant highlight',
      },
      {
        id: 'secondary',
        name: 'Secondary',
        varName: '--zv-color-secondary',
        hex: resolvedSecondaryHex,
        description: 'Supporting background',
      },
      {
        id: 'muted',
        name: 'Muted',
        varName: '--zv-color-muted',
        hex: resolvedMutedHex,
        description: 'Subtle captions & icons',
      },
      {
        id: 'border',
        name: 'Border',
        varName: '--zv-color-border',
        hex: resolvedBorderToken,
        description: 'Perimeter structure',
      },
    ],
    [
      resolvedPrimaryHex,
      resolvedAccentHex,
      resolvedSecondaryHex,
      resolvedMutedHex,
      resolvedBorderToken,
    ]
  );

  const handleCopySwatch = useCallback((id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedTokenId(id);
    setTimeout(() => {
      setCopiedTokenId(null);
    }, 2000);
  }, []);

  const handleCopyCssVariables = useCallback(() => {
    const cssContent = `:root {
  --zv-theme-palette: ${activeThemeKey};
  --zv-color-primary: ${resolvedPrimaryHex};
  --zv-color-accent: ${resolvedAccentHex};
  --zv-color-secondary: ${resolvedSecondaryHex};
  --zv-color-muted: ${resolvedMutedHex};
  --zv-color-border: ${resolvedBorderToken};
  --zv-font-sans: ${currentFont.family};
  --zv-scale-heading: ${headingSizePercent}%;
  --zv-scale-body: ${bodySizePercent}%;
}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cssContent).catch(() => {});
    }
    setCopiedCssBlock(true);
    setTimeout(() => {
      setCopiedCssBlock(false);
    }, 2500);
  }, [
    activeThemeKey,
    resolvedPrimaryHex,
    resolvedAccentHex,
    resolvedSecondaryHex,
    resolvedMutedHex,
    resolvedBorderToken,
    currentFont.family,
    headingSizePercent,
    bodySizePercent,
  ]);

  return (
    <article
      className="zv-canvas-variant-card zv-living-ds-board-card"
      data-testid="zv-living-ds-board"
      role="region"
      aria-label="Veridian Flow Living Design System Board"
      style={{
        fontFamily: currentFont.family,
      }}
    >
      {/* Board Header */}
      <header className="zv-ds-board-header">
        <div className="zv-ds-board-title-group">
          <div className="zv-ds-brand-badge" style={{ backgroundColor: resolvedPrimaryHex }}>
            <Sparkles size={14} className="text-white" />
          </div>
          <div className="zv-ds-title-texts">
            <div className="zv-ds-title-row">
              <h2 className="zv-ds-main-title">Veridian Flow</h2>
              <span className="zv-ds-status-pill" data-testid="zv-ds-sync-status">
                <span className="zv-ds-status-dot" style={{ backgroundColor: resolvedAccentHex }} />
                <span>Live Synced</span>
              </span>
            </div>
            <p className="zv-ds-eyebrow">Living Design System Board</p>
          </div>
        </div>

        <div className="zv-ds-board-actions">
          <span className="zv-ds-preset-pill">
            {basePalette.name} · {currentFont.label}
          </span>
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--ghost zv-ds-copy-css-btn"
            onClick={handleCopyCssVariables}
            title="Copy CSS Tokens"
            aria-label="Copy CSS Tokens"
          >
            {copiedCssBlock ? (
              <>
                <Check size={12} className="text-emerald-400" />
                <span className="text-emerald-400">Tokens Copied</span>
              </>
            ) : (
              <>
                <Copy size={12} />
                <span>Copy CSS</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Grid Content: 3 Canonical Sections */}
      <div className="zv-ds-board-content">
        {/* Section 1: Color Tokens */}
        <section className="zv-ds-section zv-ds-section--colors">
          <div className="zv-ds-section-header">
            <span className="zv-ds-section-icon"><Palette size={13} /></span>
            <h3 className="zv-ds-section-title">Color Tokens</h3>
            <span className="zv-ds-section-badge">5 Swatches</span>
          </div>

          <div className="zv-ds-swatches-grid" role="list">
            {colorSwatches.map((swatch) => {
              const isCopied = copiedTokenId === swatch.id;
              return (
                <div
                  key={swatch.id}
                  className="zv-ds-swatch-card"
                  role="listitem"
                  onClick={() => handleCopySwatch(swatch.id, swatch.hex)}
                  title={`Click to copy ${swatch.hex}`}
                  data-swatch-id={swatch.id}
                  data-swatch-hex={swatch.hex}
                >
                  <div
                    className="zv-ds-swatch-chip"
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {isCopied && (
                      <span className="zv-ds-swatch-copied-badge">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                  <div className="zv-ds-swatch-details">
                    <span className="zv-ds-swatch-name">{swatch.name}</span>
                    <code className="zv-ds-swatch-var">{swatch.varName}</code>
                    <strong className="zv-ds-swatch-hex">{swatch.hex.toUpperCase()}</strong>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 2: Typography Scale Specimen */}
        <section className="zv-ds-section zv-ds-section--type">
          <div className="zv-ds-section-header">
            <span className="zv-ds-section-icon"><Type size={13} /></span>
            <h3 className="zv-ds-section-title">Type Scale</h3>
            <span className="zv-ds-section-badge">{currentFont.label} · {currentFont.category}</span>
          </div>

          <div className="zv-ds-type-scale-grid">
            {/* Display specimen */}
            <div className="zv-ds-type-card" data-scale="display">
              <span className="zv-ds-type-glyph zv-ds-type-glyph--display" style={{ fontFamily: currentFont.family }}>
                {currentFont.glyph}
              </span>
              <div className="zv-ds-type-meta">
                <span className="zv-ds-type-label">Display</span>
                <span className="zv-ds-type-metrics">32px · Weight 700</span>
              </div>
            </div>

            {/* Heading specimen */}
            <div className="zv-ds-type-card" data-scale="heading">
              <span
                className="zv-ds-type-glyph zv-ds-type-glyph--heading"
                style={{
                  fontFamily: currentFont.family,
                  fontSize: `${effectiveHeadingPx}px`,
                }}
              >
                {currentFont.glyph}
              </span>
              <div className="zv-ds-type-meta">
                <span className="zv-ds-type-label">Heading</span>
                <span className="zv-ds-type-metrics">{effectiveHeadingPx}px · {headingSizePercent}%</span>
              </div>
            </div>

            {/* Body specimen */}
            <div className="zv-ds-type-card" data-scale="body">
              <span
                className="zv-ds-type-glyph zv-ds-type-glyph--body"
                style={{
                  fontFamily: currentFont.family,
                  fontSize: `${effectiveBodyPx}px`,
                }}
              >
                Aa
              </span>
              <div className="zv-ds-type-meta">
                <span className="zv-ds-type-label">Body</span>
                <span className="zv-ds-type-metrics">{effectiveBodyPx}px · {bodySizePercent}%</span>
              </div>
            </div>

            {/* Caption specimen */}
            <div className="zv-ds-type-card" data-scale="caption">
              <span className="zv-ds-type-glyph zv-ds-type-glyph--caption" style={{ fontFamily: currentFont.family }}>
                12
              </span>
              <div className="zv-ds-type-meta">
                <span className="zv-ds-type-label">Caption</span>
                <span className="zv-ds-type-metrics">11px · Regular</span>
              </div>
            </div>
          </div>

          <div className="zv-ds-specimen-paragraph" style={{ fontFamily: currentFont.family }}>
            <p style={{ fontSize: `${effectiveBodyPx}px`, color: resolvedMutedHex }}>
              Adaptive design system tokens dynamically synchronized across UI surfaces.
            </p>
          </div>
        </section>

        {/* Section 3: Canonical Interactive Components Showcase */}
        <section className="zv-ds-section zv-ds-section--components">
          <div className="zv-ds-section-header">
            <span className="zv-ds-section-icon"><Layers size={13} /></span>
            <h3 className="zv-ds-section-title">Canonical Components</h3>
            <span className="zv-ds-section-badge">Live Tokens</span>
          </div>

          <div className="zv-ds-components-showcase">
            {/* Row 1: Canonical Button States */}
            <div className="zv-ds-comp-row">
              <button
                type="button"
                className="zv-ds-btn zv-ds-btn--primary"
                style={{
                  backgroundColor: resolvedAccentHex,
                  color: '#ffffff',
                }}
              >
                <span>Primary Action</span>
              </button>

              <button
                type="button"
                className="zv-ds-btn zv-ds-btn--secondary"
                style={{
                  borderColor: resolvedBorderToken,
                }}
              >
                <span>Secondary</span>
              </button>

              <button
                type="button"
                className="zv-ds-btn zv-ds-btn--outline"
                style={{
                  borderColor: resolvedAccentHex,
                  color: resolvedAccentHex,
                }}
              >
                <span>Outline</span>
              </button>

              <button
                type="button"
                className="zv-ds-btn zv-ds-btn--ghost"
                style={{
                  color: resolvedMutedHex,
                }}
              >
                <span>Ghost</span>
              </button>
            </div>

            {/* Row 2: Live Form Search & Badges */}
            <div className="zv-ds-comp-row zv-ds-comp-row--form">
              <div
                className="zv-ds-search-box"
                style={{
                  borderColor: resolvedBorderToken,
                }}
              >
                <Search size={13} style={{ color: resolvedAccentHex }} />
                <input
                  type="text"
                  placeholder="Search design components..."
                  readOnly
                  value=""
                  className="zv-ds-search-input"
                />
                <span className="zv-ds-search-badge">⌘K</span>
              </div>

              <div className="zv-ds-chips-wrap">
                <span
                  className="zv-ds-chip zv-ds-chip--accent"
                  style={{
                    backgroundColor: `${resolvedAccentHex}22`,
                    borderColor: `${resolvedAccentHex}55`,
                    color: resolvedAccentHex,
                  }}
                >
                  <CheckCircle2 size={11} />
                  <span>{basePalette.name} Theme</span>
                </span>
                <span
                  className="zv-ds-chip zv-ds-chip--neutral"
                  style={{
                    borderColor: resolvedBorderToken,
                    color: resolvedMutedHex,
                  }}
                >
                  {currentFont.label} Font
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </article>
  );
};
