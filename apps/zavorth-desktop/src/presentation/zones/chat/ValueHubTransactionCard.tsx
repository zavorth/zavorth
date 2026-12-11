import React, { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconCheck,
  IconCopy,
  IconCreditCard,
  IconEye,
  IconEyeOff,
  IconFlame,
  IconQrcode,
  IconX,
} from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface ValueHubPixCardData {
  readonly kind: 'pix';
  readonly txid: string;
  readonly amount: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly copiaECola: string;
  readonly qrVisual: string;
  readonly status: 'pending' | 'paid' | 'cancelled' | 'reconciled';
  readonly expiresAt: string;
}

export interface ValueHubVirtualCardData {
  readonly kind: 'virtual_card';
  readonly grantId: string;
  readonly merchantDomain: string;
  readonly maxAmount: number;
  readonly currency: string;
  readonly surrogateCardToken: string;
  readonly burned: boolean;
  readonly expiresAt: string;
}

export type ValueHubCardPayload = ValueHubPixCardData | ValueHubVirtualCardData;

export interface ValueHubTransactionCardProps {
  readonly payload: ValueHubCardPayload;
  readonly onStatusChange?: (nextStatus: string) => void;
}

function maskCardToken(token: string): string {
  if (token.length <= 8) return '****';
  return `${token.slice(0, 6)}••••${token.slice(-4)}`;
}

export const ValueHubTransactionCard: React.FC<ValueHubTransactionCardProps> = ({
  payload,
  onStatusChange,
}) => {
  const t = useTranslator();
  const statusLabel = (status: string): string => {
    switch (status) {
      case 'pending': return t('valueHub.card.statusPending');
      case 'paid': return t('valueHub.card.statusPaid');
      case 'cancelled': return t('valueHub.card.statusCancelled');
      case 'reconciled': return t('valueHub.card.statusReconciled');
      case 'burned': return t('valueHub.card.statusBurned');
      case 'active': return t('valueHub.card.statusActive');
      default: return status;
    }
  };
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const resolvedInitialStatus =
    payload.kind === 'pix' ? payload.status : payload.burned ? 'burned' : 'active';
  const [localStatus, setLocalStatus] = useState<string>(resolvedInitialStatus);

  React.useEffect(() => {
    setLocalStatus(resolvedInitialStatus);
    setRevealed(false);
  }, [resolvedInitialStatus, payload]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (error) { rendererLogger.debug('Clipboard may be restricted in headless test environments.', error); }
  };

  const handlePixConfirm = async (status: 'paid' | 'cancelled') => {
    if (payload.kind !== 'pix' || busy) return;
    setBusy(true);
    try {
      const res = await fetchGatewayHttpJson(`/api/value-hub/pix/${encodeURIComponent(payload.txid)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setLocalStatus(status);
        onStatusChange?.(status);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBurnCard = async () => {
    if (payload.kind !== 'virtual_card' || busy) return;
    setBusy(true);
    try {
      const res = await fetchGatewayHttpJson(
        `/api/value-hub/cards/${encodeURIComponent(payload.grantId)}/burn`,
        { method: 'POST' },
      );
      if (res.ok) {
        setLocalStatus('burned');
        onStatusChange?.('burned');
      }
    } finally {
      setBusy(false);
    }
  };

  if (payload.kind === 'pix') {
    const isResolved = localStatus === 'paid' || localStatus === 'cancelled' || localStatus === 'reconciled';
    return (
      <div
        data-testid="value-hub-pix-card"
        className="rounded-xl border border-zv-line bg-zv-surface p-3.5 text-zv-primary shadow-sm space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <IconQrcode className="h-4 w-4 text-zv-accent" />
            <span>{t('valueHub.card.pixTitle', { merchant: payload.merchantName })}</span>
          </div>
          <span className="rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-[11px] font-medium text-zv-muted">
            {payload.currency} {payload.amount.toFixed(2)} • {statusLabel(localStatus)}
          </span>
        </div>

        <pre className="overflow-x-auto rounded-lg border border-zv-line bg-zv-canvas p-2 text-[10px] leading-tight text-zv-muted">
          {payload.qrVisual}
        </pre>

        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-[11px] text-zv-primary">
            {payload.copiaECola}
          </code>
          <button
            type="button"
            onClick={() => void handleCopy(payload.copiaECola)}
            className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs font-medium text-zv-primary hover:bg-zv-surface"
          >
            {copied ? <IconCheck className="h-3.5 w-3.5" /> : <IconCopy className="h-3.5 w-3.5" />}
            <span>{copied ? t('valueHub.card.copied') : t('valueHub.card.copy')}</span>
          </button>
        </div>

        {!isResolved && (
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePixConfirm('cancelled')}
              className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-muted hover:text-zv-primary disabled:opacity-50"
            >
              <IconX className="h-3.5 w-3.5" />
              <span>{t('action.cancel')}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePixConfirm('paid')}
              className="inline-flex items-center gap-1 rounded-lg bg-zv-accent-solid px-3 py-1.5 text-xs font-medium text-zv-accent-contrast hover:opacity-90 disabled:opacity-50"
            >
              <IconCheck className="h-3.5 w-3.5" />
              <span>{t('valueHub.card.confirmPaid')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const isBurned = localStatus === 'burned';
  return (
    <div
      data-testid="value-hub-virtual-card"
      className="rounded-xl border border-zv-line bg-zv-surface p-3.5 text-zv-primary shadow-sm space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <IconCreditCard className="h-4 w-4 text-zv-accent" />
          <span>{t('valueHub.card.virtualTitle', { merchant: payload.merchantDomain })}</span>
        </div>
        <span className="rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-[11px] font-medium text-zv-muted">
          {payload.currency} {payload.maxAmount.toFixed(2)} • {statusLabel(localStatus)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <code className="flex-1 truncate rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary">
          {revealed ? payload.surrogateCardToken : maskCardToken(payload.surrogateCardToken)}
        </code>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs font-medium text-zv-primary hover:bg-zv-surface"
        >
          {revealed ? <IconEyeOff className="h-3.5 w-3.5" /> : <IconEye className="h-3.5 w-3.5" />}
          <span>{revealed ? t('valueHub.card.hide') : t('valueHub.card.reveal')}</span>
        </button>
        {!isBurned && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBurnCard()}
            className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs font-medium text-zv-danger hover:opacity-90 disabled:opacity-50"
          >
            <IconFlame className="h-3.5 w-3.5" />
            <span>{t('valueHub.card.burn')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
