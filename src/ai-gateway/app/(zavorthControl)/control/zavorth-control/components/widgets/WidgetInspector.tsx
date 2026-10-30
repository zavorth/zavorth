'use client';

/**
 * WidgetInspector — the DOM element inspector surfaces of the Zavorth
 * Studio canvas, extracted verbatim from ZavorthControlCanvasPanel (FASE 3).
 * Client-pure presentation: zero node/service imports; data and callbacks
 * arrive exclusively via props. The panel (orchestrator) owns ALL state and
 * the t() pipeline — resolved strings come through the `t` prop.
 *
 * Exports:
 * - WidgetInspectorLiveContent: shared live-styling section (Tab 9 + drawer).
 * - WidgetInspectorTab: the Tab 9 "DOM Element Inspector Rail" tab panel.
 * - WidgetInspectorDrawer: the floating inspector drawer overlay.
 * - WidgetInspectorSheet: the inspector pane inside the docked studio sidebar.
 */
import { AlignCenter, AlignLeft, AlignRight, Check, Copy } from '@/shared/lib/icons';
import type { CanvasInspectedElement } from './canvasPanelTypes.js';
import { CloseIcon, InspectorIcon, SlidersIcon } from './canvasStudioIcons.js';

export interface WidgetInspectorLiveContentProps {
  t: (key: string, fallback: string) => string;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  liveTweaksTestId: string;
}

export interface WidgetInspectorTabProps {
  t: (key: string, fallback: string) => string;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
}

export interface WidgetInspectorDrawerProps {
  t: (key: string, fallback: string) => string;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  toggleInspectorDrawer: () => void;
}

export interface WidgetInspectorSheetProps {
  t: (key: string, fallback: string) => string;
  handleTweakToken: (tokenName: string, value: string) => void;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  inspectedText: string;
  handleUpdateInspectedText: (newText: string) => void;
  handleCopyElementCss: () => void;
  copiedCss: boolean;
}

/**
 * Shared live-styling + active-target panel. Byte-identical rendering for
 * the Tab 9 rail and the floating drawer (verified line-for-line during
 * extraction); only the live-tweaks data-testid differs, hence the prop.
 */
export function WidgetInspectorLiveContent({
  t,
  handleTweakToken,
  effectiveInspectedElement,
  liveTweaksTestId,
}: WidgetInspectorLiveContentProps) {
  return (
            <div className="zv-canvas-inspector-content">
              {/* Live Studio Visual Styling Section */}
              <div className="zv-canvas-live-tweak-section" data-testid={liveTweaksTestId}>
                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.palette', 'Theme Palette & Accents')}</span>
                  <div className="zv-palette-swatches-row" role="radiogroup" aria-label="Color Palette Swatches">
                    {[
                      { name: 'Indigo Horizon', hex: '#6366f1' },
                      { name: 'Electric Sky', hex: '#38bdf8' },
                      { name: 'Emerald Clean', hex: '#10b981' },
                      { name: 'Amber Solar', hex: '#f59e0b' },
                      { name: 'Rose Luxe', hex: '#f43f5e' },
                      { name: 'Violet Iris', hex: '#a855f7' },
                    ].map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        className="zv-palette-swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        title={swatch.name}
                        aria-label={swatch.name}
                        onClick={() => {
                          handleTweakToken('--zv-color-primary', swatch.hex);
                          handleTweakToken('color', swatch.hex);
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <span className="zv-live-tweak-label">{t('studio.liveEditor.typography', 'Typography Engine')}</span>
                  <div className="zv-typography-pills-row" role="radiogroup" aria-label="Typography Family">
                    {[
                      { name: 'Inter', font: 'Inter, system-ui, sans-serif' },
                      { name: 'Playfair', font: 'Playfair Display, serif' },
                      { name: 'JetBrains', font: 'JetBrains Mono, monospace' },
                      { name: 'Syne', font: 'Syne, sans-serif' },
                    ].map((fontItem) => (
                      <button
                        key={fontItem.name}
                        type="button"
                        className="zv-typography-pill"
                        title={fontItem.name}
                        aria-label={`Font ${fontItem.name}`}
                        onClick={() => {
                          handleTweakToken('--zv-font-sans', fontItem.font);
                          handleTweakToken('font-family', fontItem.font);
                        }}
                      >
                        {fontItem.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="zv-live-tweak-group">
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.fontSize', 'Font Size')}</span>
                    <input
                      type="range"
                      min="16"
                      max="56"
                      defaultValue="32"
                      className="zv-live-range-slider"
                      aria-label="Font Size Slider"
                      onChange={(e) => {
                        handleTweakToken('font-size', `${e.target.value}px`);
                      }}
                    />
                  </div>
                  <div className="zv-live-slider-row">
                    <span className="zv-live-tweak-label">{t('studio.liveEditor.radius', 'Border Radius')}</span>
                    <input
                      type="range"
                      min="0"
                      max="24"
                      defaultValue="8"
                      className="zv-live-range-slider"
                      aria-label="Border Radius Slider"
                      onChange={(e) => {
                        handleTweakToken('border-radius', `${e.target.value}px`);
                        handleTweakToken('--zv-radius-md', `${e.target.value}px`);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="zv-canvas-inspector-card">
                <span className="zv-canvas-inspector-eyebrow">{t('studio.inspector.activeSelector', 'Active Target Selector')}</span>
                <code className="zv-canvas-inspector-selector">
                  {effectiveInspectedElement?.selector || 'main > header > h1.zv-hero-title'}
                </code>
                {effectiveInspectedElement?.stableId ? (
                  <div className="zv-canvas-inspector-anchor">
                    <span>{t('studio.inspector.stableAnchor', 'Stable Anchor:')}</span>
                    <code>{effectiveInspectedElement.stableId}</code>
                  </div>
                ) : null}
              </div>

              <div className="zv-canvas-inspector-geometry-grid">
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.boundingBox', 'Bounding Box')}</span>
                  <strong>
                    {effectiveInspectedElement?.dimensions
                      ? `${effectiveInspectedElement.dimensions.width}px × ${effectiveInspectedElement.dimensions.height}px`
                      : '640px × 56px'}
                  </strong>
                </div>
                <div className="zv-canvas-geometry-box">
                  <span className="zv-canvas-geometry-label">{t('studio.inspector.domTag', 'DOM Tag')}</span>
                  <code>{effectiveInspectedElement?.tag?.toUpperCase() || 'H1'}</code>
                </div>
              </div>

              <section className="zv-canvas-inspector-styles">
                <h4 className="zv-canvas-inspector-subtitle">{t('studio.inspector.activeProperties', 'Active CSS Custom Properties')}</h4>
                <div className="zv-canvas-rules-list">
                  {Object.entries(effectiveInspectedElement?.styles || {
                    'color': 'var(--zv-color-primary, #00e88f)',
                    'font-size': '2.25rem',
                    'font-weight': '700',
                    'line-height': '1.25',
                    'margin-bottom': '1rem',
                  }).map(([rule, val]) => (
                    <div key={rule} className="zv-canvas-rule-row">
                      <span className="zv-canvas-rule-name">{rule}:</span>
                      <input
                        type="text"
                        className="zv-canvas-rule-input zv-input zv-input--xs"
                        defaultValue={val}
                        onBlur={(e) => {
                          const newVal = e.target.value.trim();
                          if (newVal && newVal !== val) {
                            handleTweakToken(rule, newVal);
                          }
                        }}
                        aria-label={`Rule ${rule}`}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
  );
}

export function WidgetInspectorTab({ t, handleTweakToken, effectiveInspectedElement }: WidgetInspectorTabProps) {
  return (
    <div id="zv-canvas-inspector-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-inspector-view" data-testid="zv-canvas-inspector-view">
      <div className="zv-canvas-inspector-toolbar">
        <div className="zv-canvas-inspector-meta">
          <span className="zv-canvas-icon"><InspectorIcon /></span>
          <strong>{t('studio.inspector.title', 'DOM Element Inspector Rail')}</strong>
          <span className="zv-badge zv-badge--sm">ZERO-TOKEN EDITING</span>
        </div>
      </div>
      <WidgetInspectorLiveContent
        t={t}
        handleTweakToken={handleTweakToken}
        effectiveInspectedElement={effectiveInspectedElement}
        liveTweaksTestId="zv-canvas-live-tweaks"
      />
    </div>
  );
}

export function WidgetInspectorDrawer({
  t,
  handleTweakToken,
  effectiveInspectedElement,
  toggleInspectorDrawer,
}: WidgetInspectorDrawerProps) {
  return (
    <aside
      className="zv-canvas-drawer zv-canvas-drawer--inspector"
      role="complementary"
      aria-label="DOM Element Inspector Rail"
      data-testid="zv-drawer-inspector"
    >
      <header className="zv-drawer-header">
        <div className="zv-drawer-header-meta">
          <span className="zv-drawer-icon"><SlidersIcon /></span>
          <h3 className="zv-drawer-title">{t('studio.inspector.title', 'DOM Element Inspector Rail')}</h3>
        </div>
        <div className="zv-drawer-header-actions">
          <button
            type="button"
            className="zv-drawer-close-btn"
            onClick={toggleInspectorDrawer}
            aria-label={t('studio.drawers.close', 'Close Drawer')}
            data-testid="zv-drawer-inspector-close"
          >
            <CloseIcon />
          </button>
        </div>
      </header>

      <div className="zv-drawer-body">
        <WidgetInspectorLiveContent
          t={t}
          handleTweakToken={handleTweakToken}
          effectiveInspectedElement={effectiveInspectedElement}
          liveTweaksTestId="zv-drawer-live-tweaks"
        />
      </div>
    </aside>
  );
}

export function WidgetInspectorSheet({
  t,
  handleTweakToken,
  effectiveInspectedElement,
  inspectedText,
  handleUpdateInspectedText,
  handleCopyElementCss,
  copiedCss,
}: WidgetInspectorSheetProps) {
  return (
                      <div
                        className="zv-canvas-drawer zv-canvas-drawer--inspector zv-sidebar-pane"
                        role="region"
                        aria-label="DOM Element Inspector Rail"
                        data-testid="zv-drawer-inspector"
                      >
                        <div className="zv-drawer-body">
                          <div className="zv-inspector-sheet">
                            {/* Target Header Strip */}
                            <div className="zv-sheet-section zv-sheet-section--target">
                              <div className="zv-sheet-target-bar">
                                <span className="zv-sheet-tag-badge">
                                  &lt;{effectiveInspectedElement?.tag?.toLowerCase() || 'h1'}&gt;
                                </span>
                                <span className="zv-sheet-target-selector" title={effectiveInspectedElement?.selector || '#hero-title'}>
                                  {effectiveInspectedElement?.stableId ? `#${effectiveInspectedElement.stableId}` : (effectiveInspectedElement?.selector || '#hero-title')}
                                </span>
                                <span className="zv-sheet-target-dims">
                                  {effectiveInspectedElement?.dimensions
                                    ? `${effectiveInspectedElement.dimensions.width} × ${effectiveInspectedElement.dimensions.height}`
                                    : '620 × 38'}
                                </span>
                                <button
                                  type="button"
                                  className="zv-sheet-copy-btn"
                                  onClick={handleCopyElementCss}
                                  title="Copy CSS rules to clipboard"
                                  aria-label="Copy CSS rules"
                                >
                                  {copiedCss ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                                  <span>{copiedCss ? 'Copied' : 'CSS'}</span>
                                </button>
                              </div>
                            </div>

                            {/* Direct Content Editor */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.contentTitle', 'Content')}</span>
                                <span className="zv-sheet-live-tag">
                                  <span className="zv-sheet-live-dot" />
                                  <span>{t('studio.inspector.liveSync', 'Live')}</span>
                                </span>
                              </div>
                              <div className="zv-sheet-field-wrap">
                                <textarea
                                  className="zv-sheet-textarea"
                                  rows={2}
                                  value={inspectedText}
                                  onChange={(e) => handleUpdateInspectedText(e.target.value)}
                                  placeholder={t('studio.inspector.textPlaceholder', 'Edit text content of selected element...')}
                                  aria-label="Edit element text content"
                                />
                              </div>
                            </div>

                            {/* Typography */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.typographyTitle', 'Typography')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.fontSize', 'Size')}</span>
                                <div className="zv-sheet-stepper">
                                  <button
                                    type="button"
                                    className="zv-sheet-step-btn"
                                    onClick={() => {
                                      const current = parseInt(effectiveInspectedElement?.styles?.['font-size'] || '32', 10) || 32;
                                      const next = Math.max(10, current - 2);
                                      handleTweakToken('font-size', `${next}px`);
                                    }}
                                    aria-label="Decrease font size"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="text"
                                    className="zv-sheet-step-input"
                                    value={effectiveInspectedElement?.styles?.['font-size'] || '32px'}
                                    onChange={(e) => handleTweakToken('font-size', e.target.value)}
                                    aria-label="Font size value"
                                  />
                                  <button
                                    type="button"
                                    className="zv-sheet-step-btn"
                                    onClick={() => {
                                      const current = parseInt(effectiveInspectedElement?.styles?.['font-size'] || '32', 10) || 32;
                                      const next = Math.min(96, current + 2);
                                      handleTweakToken('font-size', `${next}px`);
                                    }}
                                    aria-label="Increase font size"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.weight', 'Weight')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Font Weight">
                                  {[
                                    { label: '400', val: '400', name: 'Regular' },
                                    { label: '500', val: '500', name: 'Medium' },
                                    { label: '600', val: '600', name: 'Semi' },
                                    { label: '700', val: '700', name: 'Bold' },
                                  ].map((w) => {
                                    const active = (effectiveInspectedElement?.styles?.['font-weight'] || '700') === w.val;
                                    return (
                                      <button
                                        key={w.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('font-weight', w.val)}
                                        title={`${w.name} (${w.label})`}
                                      >
                                        {w.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.align', 'Align')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Text Align">
                                  {[
                                    { label: 'Left', val: 'left', icon: <AlignLeft size={12} /> },
                                    { label: 'Center', val: 'center', icon: <AlignCenter size={12} /> },
                                    { label: 'Right', val: 'right', icon: <AlignRight size={12} /> },
                                  ].map((al) => {
                                    const active = (effectiveInspectedElement?.styles?.['text-align'] || 'left') === al.val;
                                    return (
                                      <button
                                        key={al.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn zv-sheet-seg-btn--icon ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('text-align', al.val)}
                                        title={`Align ${al.label}`}
                                        aria-label={`Align ${al.label}`}
                                      >
                                        {al.icon}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Appearance & Color */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.appearanceTitle', 'Appearance')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.textColor', 'Color')}</span>
                                <div className="zv-sheet-color-cluster">
                                  <label className="zv-sheet-swatch-trigger" title="Select color">
                                    <span
                                      className="zv-sheet-swatch-preview"
                                      style={{ backgroundColor: effectiveInspectedElement?.styles?.['color'] || '#ffffff' }}
                                    />
                                    <input
                                      type="color"
                                      className="zv-sheet-color-native"
                                      value={effectiveInspectedElement?.styles?.['color']?.startsWith('#') ? effectiveInspectedElement.styles['color'] : '#ffffff'}
                                      onChange={(e) => handleTweakToken('color', e.target.value)}
                                      aria-label="Color Picker"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    className="zv-sheet-hex-input"
                                    value={effectiveInspectedElement?.styles?.['color'] || '#ffffff'}
                                    onChange={(e) => handleTweakToken('color', e.target.value)}
                                    aria-label="Color Hex"
                                  />
                                  <div className="zv-sheet-quick-palette">
                                    {['#ffffff', '#00e88f', '#94a3b8'].map((c) => (
                                      <button
                                        key={c}
                                        type="button"
                                        className="zv-sheet-palette-dot"
                                        style={{ backgroundColor: c }}
                                        onClick={() => handleTweakToken('color', c)}
                                        title={`Preset ${c}`}
                                        aria-label={`Preset ${c}`}
                                      />
                                    ))}
                                  </div>
                                </div>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.radius', 'Radius')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Border Radius">
                                  {[
                                    { label: '0', val: '0px' },
                                    { label: '4px', val: '4px' },
                                    { label: '8px', val: '8px' },
                                    { label: '16px', val: '16px' },
                                    { label: 'Full', val: '9999px' },
                                  ].map((r) => {
                                    const active = (effectiveInspectedElement?.styles?.['border-radius'] || '0px') === r.val;
                                    return (
                                      <button
                                        key={r.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => {
                                          handleTweakToken('border-radius', r.val);
                                          handleTweakToken('--zv-radius-md', r.val);
                                        }}
                                      >
                                        {r.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Spacing */}
                            <div className="zv-sheet-section">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.spacingTitle', 'Spacing')}</span>
                              </div>

                              <div className="zv-sheet-row">
                                <span className="zv-sheet-row-label">{t('studio.inspector.marginBottom', 'Margin Bottom')}</span>
                                <div className="zv-sheet-segments" role="radiogroup" aria-label="Margin Bottom">
                                  {[
                                    { label: '0', val: '0px' },
                                    { label: '8', val: '8px' },
                                    { label: '16', val: '16px' },
                                    { label: '24', val: '24px' },
                                    { label: '32', val: '32px' },
                                  ].map((m) => {
                                    const active = (effectiveInspectedElement?.styles?.['margin-bottom'] || '16px') === m.val;
                                    return (
                                      <button
                                        key={m.val}
                                        type="button"
                                        className={`zv-sheet-seg-btn ${active ? 'zv-sheet-seg-btn--active' : ''}`}
                                        onClick={() => handleTweakToken('margin-bottom', m.val)}
                                      >
                                        {m.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>

                            {/* Applied Rules */}
                            <div className="zv-sheet-section zv-sheet-section--rules">
                              <div className="zv-sheet-section-header">
                                <span className="zv-sheet-section-label">{t('studio.inspector.activeProperties', 'Applied Rules')}</span>
                              </div>
                              <div className="zv-sheet-rules-table">
                                {Object.entries(effectiveInspectedElement?.styles || {
                                  'font-size': '32px',
                                  'font-weight': '700',
                                  'color': '#ffffff',
                                }).map(([rule, val]) => (
                                  <div key={rule} className="zv-sheet-rule-line">
                                    <span className="zv-sheet-rule-prop">{rule}:</span>
                                    <span className="zv-sheet-rule-val">{val};</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
  );
}
