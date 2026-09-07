import { useState, useCallback } from 'react';
import { Shield, Check, X, Folder } from '../icons';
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
    <div
      className="zvd-workspace-trust-banner"
      role="region"
      aria-label={t('trust.workspace.bannerTitle')}
      title={description}
    >
      <div className="zvd-trust-banner-lead">
        <div className="zvd-trust-icon-box">
          <Shield size={15} stroke={2} className="zvd-trust-icon" aria-hidden="true" />
        </div>
        <div className="zvd-trust-text-group">
          <div className="zvd-trust-banner-heading">
            <span className="zvd-trust-banner-title">{t('trust.workspace.bannerTitle')}</span>
            {props.workspaceLabel && (
              <span className="zvd-trust-banner-folder" title={props.workspacePath || props.workspaceLabel}>
                <Folder size={11} stroke={1.8} aria-hidden="true" />
                <span>{props.workspaceLabel}</span>
              </span>
            )}
          </div>
          <span className="zvd-trust-banner-desc">{description}</span>
        </div>
      </div>

      <div className="zvd-trust-banner-actions">
        <button
          type="button"
          className="zvd-trust-btn-primary"
          onClick={handleTrust}
          disabled={submitting}
          title={t('trust.workspace.trustButton')}
        >
          <Check size={12} stroke={2.5} aria-hidden="true" />
          <span>{t('trust.workspace.trustButton')}</span>
        </button>

        <button
          type="button"
          className="zvd-trust-btn-secondary"
          onClick={handleDismiss}
          disabled={submitting}
          title={t('trust.workspace.restrictedButton')}
        >
          <span>{t('trust.workspace.restrictedButton')}</span>
        </button>

        <button
          type="button"
          className="zvd-trust-btn-close"
          onClick={handleDismiss}
          aria-label={t('common.close')}
          title={t('common.close')}
        >
          <X size={13} stroke={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
