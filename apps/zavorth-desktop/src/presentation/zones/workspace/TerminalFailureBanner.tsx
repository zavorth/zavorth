import React from 'react';
import { useStore } from '@nanostores/react';
import { IconAlertTriangle, IconSparkles, IconX } from '@tabler/icons-react';
import { useToast, useTranslator } from '@zavorth/ui';
import {
  $terminalFailureNotice,
  dismissTerminalFailure,
  sendTerminalFailureToComposer,
} from '@/core/workspace/terminalFailureStore';

export const TerminalFailureBanner: React.FC = () => {
  const t = useTranslator();
  const toast = useToast();
  const failure = useStore($terminalFailureNotice);

  if (!failure) return null;

  const handleSendToAgent = (): void => {
    if (sendTerminalFailureToComposer()) {
      toast.success(t('terminal.failureSent'));
    }
  };

  return (
    <div
      data-testid="terminal-failure-banner"
      className="flex items-center justify-between gap-3 px-3 py-2 border-b border-zv-danger/30 bg-zv-danger/10 text-[12px]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <IconAlertTriangle size={14} stroke={1.8} className="text-zv-danger shrink-0" />
        <span className="font-medium text-zv-primary truncate">
          {t('terminal.failureTitle')} ({failure.exitCode})
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="terminal-send-failure-btn"
          onClick={handleSendToAgent}
          className="inline-flex h-7 items-center gap-1.5 rounded-md bg-zv-primary text-zv-canvas hover:opacity-90 px-2.5 text-[11.5px] font-medium transition-opacity cursor-pointer"
        >
          <IconSparkles size={12} stroke={1.8} />
          <span>{t('terminal.sendFailureToAgent')}</span>
        </button>
        <button
          type="button"
          data-testid="terminal-dismiss-failure-btn"
          onClick={dismissTerminalFailure}
          title={t('terminal.dismissFailure')}
          aria-label={t('terminal.dismissFailure')}
          className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <IconX size={13} stroke={1.7} />
        </button>
      </div>
    </div>
  );
};
