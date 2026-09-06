import { useState, useCallback } from 'react';
import { Shield, Check, X } from '../icons';
import { resolveWorkspaceTrust } from '../apiClient';
import { t } from '../i18n';

interface WorkspaceTrustBannerProps {
  workspaceId: string;
  workspaceLabel: string;
  workspacePath?: string | null;
  trusted: boolean;
  onTrust(): void;
  onDismiss?(): void;
}

export function WorkspaceTrustBanner(props: WorkspaceTrustBannerProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(`zvd_trust_dismissed_${props.workspaceId}`) === 'true';
    } catch {
      return false;
    }
  });
  const [submitting, setSubmitting] = useState(false);

  const handleTrust = useCallback(async () => {
    setSubmitting(true);
    try {
      if (props.workspacePath) {
        await resolveWorkspaceTrust({
          workspaceId: props.workspaceId,
          rootPath: props.workspacePath,
          trusted: true,
          allowRiskUpTo: 'LOW',
          allowPackageInstall: true,
          allowNetwork: true,
        }).catch(() => {
          // Graceful degradation when offline or socket unreachable
        });
      }
    } finally {
      setSubmitting(false);
      props.onTrust();
    }
  }, [props]);

  const handleDismiss = useCallback(() => {
    try {
      sessionStorage.setItem(`zvd_trust_dismissed_${props.workspaceId}`, 'true');
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setDismissed(true);
    props.onDismiss?.();
  }, [props]);

  if (props.trusted || dismissed) {
    return null;
  }

  const description = t('trust.workspace.bannerDesc').replace('{workspace}', props.workspaceLabel);

  return (
    <div className="zvd-workspace-trust-banner" role="region" aria-label={t('trust.workspace.bannerTitle')}>
      <div className="zvd-trust-banner-icon-wrap" aria-hidden="true">
        <Shield size={20} stroke={2} />
      </div>

      <div className="zvd-trust-banner-content">
        <div className="zvd-trust-banner-header">
          <h3 className="zvd-trust-banner-title">{t('trust.workspace.bannerTitle')}</h3>
          <button
            type="button"
            className="zvd-trust-btn-close"
            onClick={handleDismiss}
            aria-label={t('common.close')}
            title={t('common.close')}
          >
            <X size={15} stroke={2} />
          </button>
        </div>

        <p className="zvd-trust-banner-desc">{description}</p>

        <div className="zvd-trust-banner-actions">
          <button
            type="button"
            className="zvd-trust-btn-primary"
            onClick={handleTrust}
            disabled={submitting}
          >
            <Check size={14} stroke={2.5} />
            <span>{t('trust.workspace.trustButton')}</span>
          </button>

          <button
            type="button"
            className="zvd-trust-btn-secondary"
            onClick={handleDismiss}
            disabled={submitting}
          >
            {t('trust.workspace.restrictedButton')}
          </button>
        </div>
      </div>
    </div>
  );
}
