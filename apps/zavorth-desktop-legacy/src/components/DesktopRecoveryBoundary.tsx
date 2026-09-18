import React from 'react';
import { t } from '../i18n';
import { createLogger } from '../logger';
import { RecoveryOverlay } from './ProductPolishComponents';

const logger = createLogger('shell');

type DesktopRecoveryBoundaryProps = {
  children: React.ReactNode;
  onRecover?: () => void;
  onOpenDiagnostics?: () => void;
};

type DesktopRecoveryBoundaryState = {
  error: Error | null;
};

export class DesktopRecoveryBoundary extends React.Component<
  DesktopRecoveryBoundaryProps,
  DesktopRecoveryBoundaryState
> {
  state: DesktopRecoveryBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): DesktopRecoveryBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error('Zavorth desktop renderer recovered from an error.', error, info);
  }

  private handleRecover = () => {
    this.props.onRecover?.();
    this.setState({ error: null });
  };

  private handleDiagnostics = () => {
    this.props.onOpenDiagnostics?.();
  };

  render() {
    if (this.state.error) {
      return (
        <RecoveryOverlay
          title={t('recovery.title')}
          message={t('recovery.message')}
          retryLabel={t('recovery.retry')}
          settingsLabel={t('recovery.diagnostics')}
          onRetry={this.handleRecover}
          onSettings={this.handleDiagnostics}
        />
      );
    }

    return this.props.children;
  }
}
