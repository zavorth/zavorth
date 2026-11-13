'use client';

/**
 * WidgetStudioSidebar — the docked right sidebar of the Zavorth Studio
 * canvas (tweaks pane + inspector sheet), extracted verbatim from
 * ZavorthControlCanvasPanel (FASE 3). Client-pure presentation: data and
 * callbacks arrive exclusively via props; the panel owns ALL state.
 */
import { CloseIcon, InspectorIcon, SlidersIcon } from './canvasStudioIcons.js';
import type {
  CanvasFontKey,
  CanvasInspectedElement,
  CanvasThemeKey,
} from './canvasPanelTypes.js';
import { WidgetInspectorSheet } from './WidgetInspector.js';

import { BookOpen, Code2, Sparkles, Typography } from '@/shared/lib/icons';

export interface WidgetStudioSidebarProps {
  t: (key: string, fallback: string) => string;
  sidebarTab: 'tweaks' | 'inspector';
  setSidebarTab: (tab: 'tweaks' | 'inspector') => void;
  setIsTweaksOpen: (value: boolean) => void;
  setLocalInspectorDrawerOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  setLocalCritiqueDrawerOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  setIsRightSidebarOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  activeThemeKey: CanvasThemeKey;
  setActiveThemeKey: (key: CanvasThemeKey) => void;
  customColorHex: string;
  setCustomColorHex: (hex: string) => void;
  activeFontKey: CanvasFontKey;
  setActiveFontKey: (key: CanvasFontKey) => void;
  headingSizePercent: number;
  setHeadingSizePercent: (value: number) => void;
  bodySizePercent: number;
  setBodySizePercent: (value: number) => void;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  inspectedText: string;
  handleUpdateInspectedText: (newText: string) => void;
  handleCopyElementCss: () => void;
  copiedCss: boolean;
}

export function WidgetStudioSidebar({
  t,
  sidebarTab,
  setSidebarTab,
  setIsTweaksOpen,
  setLocalInspectorDrawerOpen,
  setLocalCritiqueDrawerOpen,
  setIsRightSidebarOpen,
  activeThemeKey,
  setActiveThemeKey,
  customColorHex,
  setCustomColorHex,
  activeFontKey,
  setActiveFontKey,
  headingSizePercent,
  setHeadingSizePercent,
  bodySizePercent,
  setBodySizePercent,
  handleTweakToken,
  effectiveInspectedElement,
  inspectedText,
  handleUpdateInspectedText,
  handleCopyElementCss,
  copiedCss,
}: WidgetStudioSidebarProps) {
  return (
                <aside className="zv-studio-right-sidebar" aria-label="Studio Workbench Tools">
                  <header className="zv-sidebar-header">
                    <div className="zv-sidebar-segmented-tabs" role="tablist" aria-label="Studio Panes">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'tweaks'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'tweaks' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('tweaks');
                          setIsTweaksOpen(true);
                        }}
                        title="Design Tokens & Styling"
                        data-testid="zv-sidebar-tab-tweaks"
                      >
                        <SlidersIcon size={12} />
                        <span>Tokens</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sidebarTab === 'inspector'}
                        className={`zv-sidebar-tab-btn ${sidebarTab === 'inspector' ? 'zv-sidebar-tab-btn--active' : ''}`}
                        onClick={() => {
                          setSidebarTab('inspector');
                          setLocalInspectorDrawerOpen(true);
                        }}
                        title="Selected DOM Element Inspector"
                        data-testid="zv-sidebar-tab-inspector"
                      >
                        <InspectorIcon size={12} />
                        <span>Element</span>
                      </button>
                    </div>
                    <div className="zv-sidebar-header-actions">
                      <button
                        type="button"
                        className="zv-sidebar-close-btn"
                        onClick={() => {
                          setIsRightSidebarOpen(false);
                          setIsTweaksOpen(false);
                          setLocalInspectorDrawerOpen(false);
                          setLocalCritiqueDrawerOpen(false);
                        }}
                        aria-label="Close Sidebar"
                        title="Close Sidebar"
                      >
                        <CloseIcon />
                      </button>
                    </div>
                  </header>

                  <div className="zv-sidebar-content">
                    {sidebarTab === 'tweaks' && (
                      <div
                        className="zv-floating-tweaks-card zv-sidebar-pane"
                        role="region"
                        aria-label="Living Tweaks Panel"
                      >
                        <div className="zv-tweaks-body">
                          {/* Section 1: Theme Palette with Beds-style swatches & custom chip */}
                          {/* Section 1: Palette */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.palette', 'Theme Palette')}</span>
                              <span className="zv-beds-card-badge">7 Colors</span>
                            </div>
                            <div className="zv-beds-swatches-grid" role="radiogroup" aria-label="Theme Swatches">
                              {[
                                { id: 'stone', label: 'Stone', hex: '#c85d3e' },
                                { id: 'moss', label: 'Moss', hex: '#5b7553' },
                                { id: 'mist', label: 'Mist', hex: '#7b8794' },
                                { id: 'clay', label: 'Clay', hex: '#c99a6b' },
                                { id: 'dusk', label: 'Dusk', hex: '#8b8fb3' },
                                { id: 'sakura', label: 'Sakura', hex: '#d4a5a5' },
                                { id: 'ink', label: 'Ink', hex: '#121316' },
                              ].map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  className={`zv-beds-swatch-dot ${activeThemeKey === s.id ? 'zv-beds-swatch-dot--active' : ''}`}
                                  style={{ backgroundColor: s.hex }}
                                  onClick={() => {
                                    setActiveThemeKey(s.id as CanvasThemeKey);
                                    handleTweakToken('--zv-theme-palette', s.id);
                                    handleTweakToken('--zv-color-accent', s.hex);
                                    handleTweakToken('color', s.hex);
                                  }}
                                  title={s.label}
                                  aria-label={`Theme ${s.label}`}
                                >
                                  {activeThemeKey === s.id && <span className="zv-beds-swatch-pip" />}
                                </button>
                              ))}
                            </div>
                            <div className="zv-beds-custom-color-card">
                              <label className="zv-beds-color-picker-trigger" title="Pick Any Dynamic Color">
                                <input
                                  type="color"
                                  value={customColorHex}
                                  onChange={(e) => {
                                    const hex = e.target.value;
                                    setCustomColorHex(hex);
                                    setActiveThemeKey('custom');
                                    handleTweakToken('--zv-theme-palette', 'custom');
                                    handleTweakToken('--zv-color-accent', hex);
                                    handleTweakToken('--zv-color-primary', hex);
                                    handleTweakToken('color', hex);
                                  }}
                                  className="zv-beds-color-input-hidden"
                                  aria-label="Dynamic Brand Color Picker"
                                />
                                <span className="zv-beds-color-swatch-chip" style={{ backgroundColor: customColorHex }} />
                                <span className="zv-beds-color-hex-text">{customColorHex.toUpperCase()}</span>
                                <span className="zv-beds-custom-badge">Dynamic</span>
                              </label>
                            </div>
                          </div>

                          {/* Section 2: Typography Style with 2x2 Grid */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.typography', 'Typography Style')}</span>
                              <span className="zv-beds-card-badge">4 Families</span>
                            </div>
                            <div className="zv-beds-font-grid" role="radiogroup" aria-label="Font Family Selection">
                              {[
                                { id: 'inter', category: 'SANS', label: 'Inter', role: 'Modern & Clean', font: "'Inter', -apple-system, sans-serif", icon: Typography },
                                { id: 'playfair', category: 'SERIF', label: 'Playfair Display', role: 'Editorial & Refined', font: "'Playfair Display', Georgia, serif", icon: BookOpen },
                                { id: 'jetbrains', category: 'MONO', label: 'JetBrains Mono', role: 'Code & Technical', font: "'JetBrains Mono', monospace", icon: Code2 },
                                { id: 'syne', category: 'DISPLAY', label: 'Syne', role: 'Bold & Geometric', font: "'Syne', sans-serif", icon: Sparkles },
                              ].map((f) => {
                                const IconComp = f.icon;
                                const isSelected = activeFontKey === f.id;
                                return (
                                  <button
                                    key={f.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    className={`zv-beds-font-tile ${isSelected ? 'zv-beds-font-tile--active' : ''}`}
                                    onClick={() => {
                                      setActiveFontKey(f.id as CanvasFontKey);
                                      const fontsMap: Record<string, string> = {
                                        inter: "'Inter', -apple-system, sans-serif",
                                        playfair: "'Playfair Display', Georgia, serif",
                                        jetbrains: "'JetBrains Mono', monospace",
                                        syne: "'Syne', sans-serif",
                                      };
                                      handleTweakToken('--zv-font-sans', fontsMap[f.id] || f.id);
                                      handleTweakToken('font-family', fontsMap[f.id] || f.id);
                                    }}
                                    aria-label={`Select ${f.label} (${f.category}) Font`}
                                  >
                                    <div className="zv-beds-font-tile__body">
                                      <div className="zv-beds-font-tile__top-row">
                                        <span className="zv-beds-font-tile__category">{f.category}</span>
                                        <span className="zv-beds-font-tile__icon-wrapper" aria-hidden="true">
                                          <IconComp size={14} className="zv-beds-font-tile__icon" />
                                        </span>
                                      </div>
                                      <span className="zv-beds-font-tile__name" style={{ fontFamily: f.font }}>
                                        {f.label}
                                      </span>
                                      <span className="zv-beds-font-tile__role">{f.role}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Section 3: Scale & Metrics Range Sliders */}
                          <div className="zv-beds-card-section">
                            <div className="zv-beds-card-header">
                              <span className="zv-beds-card-eyebrow">{t('studio.liveEditor.scale', 'Scale & Metrics')}</span>
                              <span className="zv-beds-card-badge">Fluid Rem</span>
                            </div>

                            <div className="zv-beds-sliders-stack">
                              <div className="zv-beds-range-slider">
                                <div className="zv-beds-range-slider__meta">
                                  <label htmlFor="zv-heading-scale-slider" className="zv-beds-range-slider__label">
                                    {t('studio.liveEditor.headingSize', 'Heading Size')}
                                  </label>
                                  <output htmlFor="zv-heading-scale-slider" className="zv-beds-range-slider__val">
                                    <bdi>{headingSizePercent}%</bdi>
                                  </output>
                                </div>
                                <div className="zv-beds-range-slider__wrapper">
                                  <div className="zv-beds-range-slider__track" aria-hidden="true">
                                    <span
                                      className="zv-beds-range-slider__fill"
                                      style={{ width: `${Math.max(0, Math.min(100, ((headingSizePercent - 70) / (150 - 70)) * 100))}%` }}
                                    />
                                  </div>
                                  <input
                                    id="zv-heading-scale-slider"
                                    type="range"
                                    min="70"
                                    max="150"
                                    value={headingSizePercent}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setHeadingSizePercent(val);
                                      handleTweakToken('heading-scale', `${val}%`);
                                    }}
                                    className="zv-beds-range-slider__input"
                                    aria-label="Heading Size Slider"
                                  />
                                </div>
                              </div>

                              <div className="zv-beds-range-slider">
                                <div className="zv-beds-range-slider__meta">
                                  <label htmlFor="zv-body-scale-slider" className="zv-beds-range-slider__label">
                                    {t('studio.liveEditor.bodySize', 'Body Size')}
                                  </label>
                                  <output htmlFor="zv-body-scale-slider" className="zv-beds-range-slider__val">
                                    <bdi>{bodySizePercent}%</bdi>
                                  </output>
                                </div>
                                <div className="zv-beds-range-slider__wrapper">
                                  <div className="zv-beds-range-slider__track" aria-hidden="true">
                                    <span
                                      className="zv-beds-range-slider__fill"
                                      style={{ width: `${Math.max(0, Math.min(100, ((bodySizePercent - 70) / (150 - 70)) * 100))}%` }}
                                    />
                                  </div>
                                  <input
                                    id="zv-body-scale-slider"
                                    type="range"
                                    min="70"
                                    max="150"
                                    value={bodySizePercent}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setBodySizePercent(val);
                                      handleTweakToken('body-scale', `${val}%`);
                                    }}
                                    className="zv-beds-range-slider__input"
                                    aria-label="Body Size Slider"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {sidebarTab === 'inspector' && (
                      <WidgetInspectorSheet
                        t={t}
                        handleTweakToken={handleTweakToken}
                        effectiveInspectedElement={effectiveInspectedElement}
                        inspectedText={inspectedText}
                        handleUpdateInspectedText={handleUpdateInspectedText}
                        handleCopyElementCss={handleCopyElementCss}
                        copiedCss={copiedCss}
                      />
                    )}
                  </div>
                </aside>
  );
}
