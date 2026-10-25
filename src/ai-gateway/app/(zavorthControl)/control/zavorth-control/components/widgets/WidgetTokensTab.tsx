'use client';

/**
 * WidgetTokensTab — the Tab 8 design system tokens view of the Zavorth
 * Studio canvas, extracted verbatim from ZavorthControlCanvasPanel
 * (FASE 3). Client-pure presentation: data arrives exclusively via props.
 */
import { TokensIcon } from './canvasStudioIcons.js';
import type { DesignSystemContrastFinding } from '../../../../../../../contracts/design/DesignSystemContract.js';

export interface WidgetTokensTabProps {
  t: (key: string, fallback: string) => string;
  resolvedTokens: Record<string, string>;
  colorTokens: [string, string][];
  metricTokens: [string, string][];
  contrastFindings: DesignSystemContrastFinding[];
}

export function WidgetTokensTab({
  t,
  resolvedTokens,
  colorTokens,
  metricTokens,
  contrastFindings,
}: WidgetTokensTabProps) {
  return (
          <div id="zv-canvas-tokens-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-tokens-view" data-testid="zv-canvas-tokens-view">
            <div className="zv-canvas-tokens-toolbar">
              <div className="zv-canvas-tokens-meta">
                <span className="zv-canvas-icon"><TokensIcon /></span>
                <strong>{t('studio.tokens.title', 'Design System Tokens')}</strong>
                <span className="zv-badge zv-badge--sm">CSS VARIABLES</span>
              </div>
              <div className="zv-canvas-tokens-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--ghost"
                  onClick={() => {
                    const cssExport = Object.entries(resolvedTokens)
                      .map(([k, v]) => `  ${k}: ${v};`)
                      .join('\n');
                    void navigator.clipboard?.writeText?.(`:root {\n${cssExport}\n}`);
                  }}
                >
                  {t('studio.tokens.copyCss', 'Copy CSS Variables')}
                </button>
              </div>
            </div>

            <div className="zv-canvas-tokens-content">
              <section className="zv-canvas-token-section">
                <h3 className="zv-canvas-token-heading">Brand Color Palette</h3>
                <div className="zv-canvas-color-swatches-grid">
                  {colorTokens.map(([key, val]) => (
                    <div key={key} className="zv-canvas-swatch-card" onClick={() => void navigator.clipboard?.writeText?.(val)}>
                      <div className="zv-canvas-swatch-chip" style={{ backgroundColor: val }} />
                      <div className="zv-canvas-swatch-info">
                        <code>{key}</code>
                        <span>{val}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Typography & Spacing Scales */}
              <section className="zv-canvas-token-section">
                <h3 className="zv-canvas-token-heading">Scale & Metrics</h3>
                <div className="zv-canvas-metrics-tokens-grid">
                  {metricTokens.map(([key, val]) => (
                    <div key={key} className="zv-canvas-metric-token-card">
                      <code>{key}</code>
                      <strong>{val}</strong>
                    </div>
                  ))}
                </div>
              </section>

              {/* Brand contrast rules judged live by the tweak layer's math */}
              {contrastFindings.length > 0 && (
                <section className="zv-canvas-token-section">
                  <h3 className="zv-canvas-token-heading">
                    {t('studio.tokens.contrast', 'Contrast (brand rules)')}
                  </h3>
                  <div className="zv-canvas-metrics-tokens-grid" data-testid="zv-canvas-contrast-rules">
                    {contrastFindings.map((finding) => (
                      <div
                        key={`${finding.foreground}-${finding.background}`}
                        className="zv-canvas-metric-token-card"
                        data-testid="zv-canvas-contrast-finding"
                        data-passes={finding.passes === null ? 'unknown' : finding.passes ? 'true' : 'false'}
                      >
                        <code>{finding.foreground} / {finding.background}</code>
                        <strong>
                          {finding.ratio === null
                            ? 'not assessable'
                            : `${finding.ratio.toFixed(2)}:1 ${finding.passes ? '≥' : '<'} ${finding.minimum}`}
                        </strong>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
  );
}
