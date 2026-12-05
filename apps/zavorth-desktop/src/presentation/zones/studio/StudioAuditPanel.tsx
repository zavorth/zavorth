import React, { useMemo } from 'react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  StudioAccessibilityAuditError,
  auditStudioAccessibility,
  type StudioAccessibilityRule,
} from '@/core/studio/StudioAccessibilityAudit';

const RULE_LABEL_KEYS: Readonly<Record<StudioAccessibilityRule, MessageKey>> = {
  'document-language': 'studio.audit.rule.documentLanguage',
  'image-alt': 'studio.audit.rule.imageAlt',
  'control-name': 'studio.audit.rule.controlName',
  'heading-order': 'studio.audit.rule.headingOrder',
};

export interface StudioAuditPanelProps {
  /** Null means there is no saved document; the panel never audits an empty state. */
  readonly html: string | null;
}

type AuditResolution =
  | { readonly ok: true; readonly findings: ReturnType<typeof auditStudioAccessibility>['findings']; readonly truncated: boolean }
  | { readonly ok: false; readonly error: string };

/**
 * Runs the four deterministic checks over the live canvas.
 *
 * There is no score and no auto-fix: the panel lists what the engine found, so
 * a clean result means these four rules are clean, not that the document is
 * WCAG compliant.
 */
export const StudioAuditPanel: React.FC<StudioAuditPanelProps> = ({ html }) => {
  const t = useTranslator();

  const audit = useMemo<AuditResolution | null>(() => {
    if (html === null) return null;
    try {
      const result = auditStudioAccessibility(html);
      return { ok: true, findings: result.findings, truncated: result.truncated };
    } catch (error: unknown) {
      if (error instanceof StudioAccessibilityAuditError) {
        return { ok: false, error: t('studio.audit.tooLarge') };
      }
      return {
        ok: false,
        error: t('studio.audit.failed', {
          error: error instanceof Error ? error.message : String(error),
        }),
      };
    }
  }, [html, t]);

  if (audit === null) {
    return (
      <div className="flex h-full w-full flex-col gap-3 overflow-y-auto p-4 text-xs" data-testid="studio-audit">
        <div>
          <h3 className="text-xs font-semibold text-zv-primary">{t('studio.audit.title')}</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-zv-muted">
            {t('studio.audit.description')}
          </p>
        </div>
        <p className="rounded-xl border border-zv-line/60 bg-zv-raised/70 p-3 text-zv-muted">
          {t('studio.audit.empty')}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-3 overflow-y-auto p-4 text-xs" data-testid="studio-audit">
      <div>
        <h3 className="text-xs font-semibold text-zv-primary">{t('studio.audit.title')}</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-zv-muted">
          {t('studio.audit.description')}
        </p>
      </div>

      {!audit.ok && (
        <p role="alert" className="rounded-xl border border-zv-line/60 bg-zv-raised/70 p-3 text-zv-danger">
          {audit.error}
        </p>
      )}

      {audit.ok && audit.findings.length === 0 && (
        <p className="rounded-xl border border-zv-line/60 bg-zv-raised/70 p-3 text-zv-success">
          {t('studio.audit.clean')}
        </p>
      )}

      {audit.ok && audit.findings.length > 0 && (
        <>
          <p className="text-[11px] font-medium text-zv-secondary">
            {t('studio.audit.summary', { count: audit.findings.length })}
          </p>
          <ul className="flex flex-col gap-1.5" data-testid="studio-audit-findings">
            {audit.findings.map((finding, index) => (
              <li
                key={`${finding.rule}-${finding.target}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/60 bg-zv-raised/70 px-3 py-2"
              >
                <span className="text-zv-secondary">{t(RULE_LABEL_KEYS[finding.rule])}</span>
                <code className="font-mono text-[11px] text-zv-primary">{finding.target}</code>
              </li>
            ))}
          </ul>
          {audit.truncated && (
            <p className="text-[11px] text-zv-muted">{t('studio.audit.truncated')}</p>
          )}
        </>
      )}
    </div>
  );
};
