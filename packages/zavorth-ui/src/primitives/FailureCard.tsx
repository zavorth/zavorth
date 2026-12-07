import { useState, type ReactElement } from 'react';
import {
  errorCardKey,
  errorRecoveryPlan,
  formatErrorDiagnostics,
  type ErrorCardKey,
  type ErrorRecoveryPlan,
  type ErrorSurface,
} from '@zavorth/core';
import { Icon } from '../icons/Icon';
import { useTranslator } from '../i18n';
import type { TranslationKey } from '../i18n/catalog';
import { Button } from './Button';
import { cx } from '../utils/cx';

export type FailureCardVariant = 'inline' | 'toast' | 'modal';

export type FailureCardActionType =
  | 'retry'
  | 'chooseModel'
  | 'compress'
  | 'startNewSession'
  | 'editMessage'
  | 'openZavorthFolder'
  | 'updateApiKey'
  | 'signInAgain'
  | 'signInFreeTier'
  | 'switchProvider';

export interface FailureCardProps {
  readonly surface?: ErrorSurface | null | undefined;
  readonly errorText?: string | undefined;
  readonly title?: string | undefined;
  readonly body?: string | undefined;
  readonly variant?: FailureCardVariant | undefined;
  readonly onAction?: ((action: FailureCardActionType) => void) | undefined;
  readonly onDismiss?: (() => void) | undefined;
  readonly showDiagnostics?: boolean | undefined;
  readonly appVersion?: string | undefined;
  readonly className?: string | undefined;
}

function resolveCardCopy(
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  key: ErrorCardKey,
  surface?: ErrorSurface | null
): { title: string; body: string } {
  // If dedicated OAuth or API key rejection, use auth kind strings
  if (surface?.layer === 'auth' && surface.authKind === 'oauth') {
    return {
      title: t('error.auth.oauth.title'),
      body: t('error.auth.oauth.body'),
    };
  }

  if (surface?.layer === 'auth' && surface.authKind === 'api_key') {
    return {
      title: t('error.auth.api_key.title'),
      body: t('error.auth.api_key.body'),
    };
  }

  if ('code' in key) {
    const codeTitleKey = `error.code.${key.code}.title` as TranslationKey;
    const codeBodyKey = `error.code.${key.code}.body` as TranslationKey;

    // For free tier refusals, prefer server-supplied message if present
    const body = surface?.message || t(codeBodyKey);
    return {
      title: t(codeTitleKey),
      body,
    };
  }

  const layerTitleKey = `error.layer.${key.layer}.title` as TranslationKey;
  const layerBodyKey = `error.layer.${key.layer}.body` as TranslationKey;

  return {
    title: t(layerTitleKey),
    body: t(layerBodyKey),
  };
}

/**
 * Visual error presentation card conforming to design system specifications.
 * Renders structured failure descriptors, deterministic recovery buttons,
 * and expandable diagnostics with one-click copy.
 */
export function FailureCard({
  surface,
  errorText = '',
  title: titleProp,
  body: bodyProp,
  variant = 'inline',
  onAction,
  onDismiss,
  showDiagnostics = true,
  appVersion,
  className,
}: FailureCardProps): ReactElement {
  const t = useTranslator();
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const key = errorCardKey(surface);
  const resolved = resolveCardCopy(t, key, surface);

  const title = titleProp ?? resolved.title;
  const body =
    bodyProp ?? ('code' in key ? resolved.body : errorText || resolved.body);

  const plan: ErrorRecoveryPlan = errorRecoveryPlan(surface);

  const diagnosticsText = formatErrorDiagnostics({
    appVersion,
    errorText: errorText || body,
    model: surface?.model,
    provider: surface?.providerLabel || surface?.provider,
    surface,
  });

  const handleCopyDiagnostics = async (): Promise<void> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(diagnosticsText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard write failure fallback
    }
  };

  const variantClass =
    variant === 'modal'
      ? 'zv-failure-card--modal'
      : variant === 'toast'
        ? 'zv-failure-card--toast'
        : 'zv-failure-card--inline';

  return (
    <div
      className={cx('zv-failure-card', variantClass, className)}
      role="alert"
      aria-live="assertive"
    >
      <div className="zv-failure-card__header">
        <div className="zv-failure-card__icon-wrapper" aria-hidden="true">
          <Icon name="chrome.alert-circle" size={17} />
        </div>

        <div className="zv-failure-card__heading">
          <div className="zv-failure-card__title-row">
            <h3 className="zv-failure-card__title">{title}</h3>
            {surface?.layer && (
              <span className="zv-failure-card__layer-badge">{surface.layer}</span>
            )}
          </div>
          <p className="zv-failure-card__body">{body}</p>
        </div>

        {onDismiss && (
          <button
            type="button"
            className="zv-failure-card__dismiss"
            onClick={onDismiss}
            aria-label={t('error.dismiss')}
          >
            <Icon name="chrome.x" size={15} />
          </button>
        )}
      </div>

      {/* Recovery action buttons derived strictly from recovery plan */}
      <div className="zv-failure-card__actions">
        {plan.retry && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onAction?.('retry')}
          >
            {t('error.action.retry')}
          </Button>
        )}

        {plan.signInAgain && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onAction?.('signInAgain')}
          >
            {t('error.action.signInAgain')}
          </Button>
        )}

        {plan.signInFreeTier && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onAction?.('signInFreeTier')}
          >
            {t('error.action.signInFreeTier')}
          </Button>
        )}

        {plan.switchProvider && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('switchProvider')}
          >
            {t('error.action.switchProvider')}
          </Button>
        )}

        {plan.updateApiKey && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('updateApiKey')}
          >
            {t('error.action.updateApiKey')}
          </Button>
        )}

        {plan.chooseModel && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('chooseModel')}
          >
            {t('error.action.chooseModel')}
          </Button>
        )}

        {plan.compress && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('compress')}
          >
            {t('error.action.compress')}
          </Button>
        )}

        {plan.startNewSession && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('startNewSession')}
          >
            {t('error.action.startNewSession')}
          </Button>
        )}

        {plan.editMessage && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('editMessage')}
          >
            {t('error.action.editMessage')}
          </Button>
        )}

        {plan.openZavorthFolder && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onAction?.('openZavorthFolder')}
          >
            {t('error.action.openZavorthFolder')}
          </Button>
        )}
      </div>

      {/* Diagnostics disclosure and copy feedback */}
      {showDiagnostics && (
        <div className="zv-failure-card__diagnostics-container">
          <div className="zv-failure-card__diagnostics-bar">
            <button
              type="button"
              className="zv-failure-card__diagnostics-toggle"
              onClick={() => setDiagnosticsOpen((prev) => !prev)}
              aria-expanded={diagnosticsOpen}
            >
              <Icon
                name={diagnosticsOpen ? 'chrome.chevron-down' : 'chrome.chevron-right'}
                size={14}
              />
              <span>{t('error.details')}</span>
            </button>

            <Button
              variant="ghost"
              size="sm"
              iconStart={copied ? 'chrome.check' : 'chrome.copy'}
              onClick={handleCopyDiagnostics}
            >
              {copied ? t('error.diagnosticsCopied') : t('error.copyDiagnostics')}
            </Button>
          </div>

          {diagnosticsOpen && (
            <pre className="zv-failure-card__diagnostics-pre">{diagnosticsText}</pre>
          )}
        </div>
      )}
    </div>
  );
}
