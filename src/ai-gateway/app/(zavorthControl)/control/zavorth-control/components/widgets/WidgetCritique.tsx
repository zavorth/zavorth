'use client';

/**
 * WidgetCritique — the WCAG critique surfaces of the Zavorth Studio canvas,
 * extracted verbatim from ZavorthControlCanvasPanel (FASE 3). Client-pure
 * presentation: zero node/service imports; data and callbacks arrive
 * exclusively via props; the panel owns ALL state and the t() pipeline.
 *
 * Exports:
 * - WidgetCritiqueTab: the Tab 10 critique + a11y governance tab panel.
 * - WidgetCritiqueDrawer: the floating critique / WCAG review drawer.
 *
 * The two bodies are kept as independent verbatim extractions (the drawer
 * adds the inline Auto-Fix actions block) instead of aggressive
 * deduplication — rendering fidelity over DRY for the migrated chrome.
 */
import type { CanvasCritiqueReport } from './canvasPanelTypes.js';
import { AlertIcon, CheckIcon, CloseIcon, CritiqueIcon, ZapIcon } from './canvasStudioIcons.js';

export interface WidgetCritiqueTabProps {
  t: (key: string, fallback: string) => string;
  critique: CanvasCritiqueReport | null | undefined;
  effectiveScore: number;
  effectiveAutoFixApplied: boolean;
  effectiveVerifierStatus: 'verified' | 'evaluating' | 'mutating' | 'attention' | 'idle';
  effectiveVerifierLabel: string;
  setLocalAutoFixApplied: (value: boolean) => void;
  onAutoFixA11y?: () => void;
  hasContrastIssue: boolean;
  hasTapTargetIssue: boolean;
  hasSemanticIssue: boolean;
  hasSecurityIssue: boolean;
}

export interface WidgetCritiqueDrawerProps extends WidgetCritiqueTabProps {
  toggleCritiqueDrawer: () => void;
}

export function WidgetCritiqueTab({
  t,
  critique,
  effectiveScore,
  effectiveAutoFixApplied,
  effectiveVerifierStatus,
  effectiveVerifierLabel,
  setLocalAutoFixApplied,
  onAutoFixA11y,
  hasContrastIssue,
  hasTapTargetIssue,
  hasSemanticIssue,
  hasSecurityIssue,
}: WidgetCritiqueTabProps) {
  return (
          <div id="zv-canvas-critique-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-critique-view" data-testid="zv-canvas-critique-view">
            <div className="zv-canvas-critique-toolbar">
              <div className="zv-canvas-critique-meta">
                <span className="zv-canvas-icon"><CritiqueIcon /></span>
                <strong>{t('studio.critique.title', 'UI Review & Quality Governance')}</strong>
                <div
                  className={`zv-verifier-pill zv-verifier-pill--${effectiveVerifierStatus}`}
                  data-testid="zv-verifier-pill"
                  title={`Studio Verifier: ${effectiveVerifierLabel}`}
                  aria-label={`Studio Verifier: ${effectiveVerifierLabel}`}
                >
                  <span className="zv-verifier-dot" aria-hidden="true" />
                  <span className="zv-verifier-label">{effectiveVerifierLabel}</span>
                </div>
                <span className="zv-badge zv-badge--success zv-badge--sm">WCAG 2.2 AA</span>
              </div>
              <div className="zv-canvas-critique-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--primary"
                  onClick={() => {
                    setLocalAutoFixApplied(true);
                    onAutoFixA11y?.();
                  }}
                >
                  <span className="zv-btn-icon"><ZapIcon /></span>
                  {t('studio.critique.autoFix', 'Auto-Fix A11y (0 tokens)')}
                </button>
              </div>
            </div>

            <div className="zv-canvas-critique-content">
              {/* Scorecard */}
              <div className="zv-canvas-critique-scorecard">
                <div className="zv-canvas-score-circle">
                  <span className="zv-canvas-score-val">{effectiveScore}</span>
                  <span className="zv-canvas-score-max">/ 100</span>
                </div>
                <div className="zv-canvas-score-details">
                  <h3>Compliance: {critique?.complianceLevel ?? 'AA'} (Verified)</h3>
                  <p>{critique?.summary || 'Contrast ratios, touch bounding boxes, and monotonic headings verified against WCAG 2.2 AA.'}</p>
                  {effectiveAutoFixApplied ? (
                    <span className="zv-badge zv-badge--success">
                      {t('studio.critique.autoFixSuccess', 'Auto-fix applied with zero LLM tokens')}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Quality Heuristics Checklist */}
              <section className="zv-canvas-critique-checklist">
                <h4>Heuristic Quality Checks</h4>
                <div className="zv-canvas-checklist-items">
                  <div className={`zv-canvas-check-row ${hasContrastIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasContrastIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Text Contrast Ratio</strong>
                      <small>
                        {hasContrastIssue
                          ? 'Contrast issues detected below 4.5:1 ratio (AA standard).'
                          : 'All text elements exceed 4.5:1 against background (AA standard).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasTapTargetIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasTapTargetIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Touch Target Dimensions</strong>
                      <small>
                        {hasTapTargetIssue
                          ? 'Interactive buttons or inputs below 44×44px detected.'
                          : 'Interactive buttons and inputs exceed 44×44px on mobile viewports.'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSemanticIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSemanticIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Heading Monotonicity</strong>
                      <small>
                        {hasSemanticIssue
                          ? 'Heading ranks or semantic structure require attention.'
                          : 'Heading ranks follow strict sequential hierarchy (H1 → H2 → H3).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSecurityIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSecurityIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Dual Egress & CSP Guard</strong>
                      <small>
                        {hasSecurityIssue
                          ? 'Unapproved network egress attempt detected.'
                          : 'Unapproved external endpoints quarantined by CanvasEgressGuardService.'}
                      </small>
                    </div>
                  </div>
                </div>
              </section>

              {/* Detected Issues */}
              {(critique?.issues && critique.issues.length > 0) ? (
                <section className="zv-canvas-critique-issues">
                  <h4>Identified Issues ({critique.issues.length})</h4>
                  <ul className="zv-canvas-issues-list">
                    {critique.issues.map((issue) => (
                      <li key={issue.id} className={`zv-canvas-issue-item zv-canvas-issue-item--${issue.severity}`}>
                        <span className={`zv-badge zv-badge--${issue.severity === 'high' ? 'danger' : 'warning'}`}>
                          {issue.severity.toUpperCase()}
                        </span>
                        <span>{issue.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
  );
}

export function WidgetCritiqueDrawer({
  t,
  critique,
  effectiveScore,
  effectiveAutoFixApplied,
  effectiveVerifierStatus,
  effectiveVerifierLabel,
  setLocalAutoFixApplied,
  onAutoFixA11y,
  hasContrastIssue,
  hasTapTargetIssue,
  hasSemanticIssue,
  hasSecurityIssue,
  toggleCritiqueDrawer,
}: WidgetCritiqueDrawerProps) {
  return (
        <aside
          className="zv-canvas-drawer zv-canvas-drawer--critique"
          role="complementary"
          aria-label="UI Critique & Quality Governance"
          data-testid="zv-drawer-critique"
        >
          <header className="zv-drawer-header">
            <div className="zv-drawer-header-meta">
              <span className="zv-drawer-icon"><CritiqueIcon /></span>
              <h3 className="zv-drawer-title">{t('studio.critique.title', 'UI Review & Quality Governance')}</h3>
            </div>
            <div className="zv-drawer-header-actions">
              <div
                className={`zv-verifier-pill zv-verifier-pill--${effectiveVerifierStatus}`}
                data-testid="zv-verifier-pill"
                title={`Studio Verifier: ${effectiveVerifierLabel}`}
                aria-label={`Studio Verifier: ${effectiveVerifierLabel}`}
              >
                <span className="zv-verifier-dot" aria-hidden="true" />
                <span className="zv-verifier-label">{effectiveVerifierLabel}</span>
              </div>
              <span className="zv-badge zv-badge--success zv-badge--sm">WCAG 2.2 AA</span>
              <button
                type="button"
                className="zv-drawer-close-btn"
                onClick={toggleCritiqueDrawer}
                aria-label={t('studio.drawers.close', 'Close Drawer')}
                data-testid="zv-drawer-critique-close"
              >
                <CloseIcon />
              </button>
            </div>
          </header>

          <div className="zv-drawer-body">
            <div className="zv-canvas-critique-content">
              {/* Scorecard */}
              <div className="zv-canvas-critique-scorecard">
                <div className="zv-canvas-score-circle">
                  <span className="zv-canvas-score-val">{effectiveScore}</span>
                  <span className="zv-canvas-score-max">/ 100</span>
                </div>
                <div className="zv-canvas-score-details">
                  <h3>Compliance: {critique?.complianceLevel ?? 'AA'} (Verified)</h3>
                  <p>{critique?.summary || 'Contrast ratios, touch bounding boxes, and monotonic headings verified against WCAG 2.2 AA.'}</p>
                  {effectiveAutoFixApplied ? (
                    <span className="zv-badge zv-badge--success">
                      {t('studio.critique.autoFixSuccess', 'Auto-fix applied with zero LLM tokens')}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Actions */}
              <div className="zv-drawer-actions">
                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--primary zv-btn--full"
                  onClick={() => {
                    setLocalAutoFixApplied(true);
                    onAutoFixA11y?.();
                  }}
                  data-testid="zv-drawer-autofix-btn"
                >
                  <span className="zv-btn-icon"><ZapIcon /></span>
                  {t('studio.critique.autoFix', 'Auto-Fix A11y (0 tokens)')}
                </button>
              </div>

              {/* Quality Heuristics Checklist */}
              <section className="zv-canvas-critique-checklist">
                <h4>Heuristic Quality Checks</h4>
                <div className="zv-canvas-checklist-items">
                  <div className={`zv-canvas-check-row ${hasContrastIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasContrastIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Text Contrast Ratio</strong>
                      <small>
                        {hasContrastIssue
                          ? 'Contrast issues detected below 4.5:1 ratio (AA standard).'
                          : 'All text elements exceed 4.5:1 against background (AA standard).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasTapTargetIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasTapTargetIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Touch Target Dimensions</strong>
                      <small>
                        {hasTapTargetIssue
                          ? 'Interactive buttons or inputs below 44×44px detected.'
                          : 'Interactive buttons and inputs exceed 44×44px on mobile viewports.'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSemanticIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSemanticIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Heading Monotonicity</strong>
                      <small>
                        {hasSemanticIssue
                          ? 'Heading ranks or semantic structure require attention.'
                          : 'Heading ranks follow strict sequential hierarchy (H1 → H2 → H3).'}
                      </small>
                    </div>
                  </div>
                  <div className={`zv-canvas-check-row ${hasSecurityIssue ? 'zv-canvas-check-row--fail' : 'zv-canvas-check-row--pass'}`}>
                    <span className="zv-canvas-status-icon">{hasSecurityIssue ? <AlertIcon /> : <CheckIcon />}</span>
                    <div>
                      <strong>Dual Egress & CSP Guard</strong>
                      <small>
                        {hasSecurityIssue
                          ? 'Unapproved network egress attempt detected.'
                          : 'Unapproved external endpoints quarantined by CanvasEgressGuardService.'}
                      </small>
                    </div>
                  </div>
                </div>
              </section>

              {/* Detected Issues */}
              {(critique?.issues && critique.issues.length > 0) ? (
                <section className="zv-canvas-critique-issues">
                  <h4>Identified Issues ({critique.issues.length})</h4>
                  <ul className="zv-canvas-issues-list">
                    {critique.issues.map((issue) => (
                      <li key={issue.id} className={`zv-canvas-issue-item zv-canvas-issue-item--${issue.severity}`}>
                        <span className={`zv-badge zv-badge--${issue.severity === 'high' ? 'danger' : 'warning'}`}>
                          {issue.severity.toUpperCase()}
                        </span>
                        <span>{issue.label}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </div>
        </aside>
  );
}
