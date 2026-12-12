import React, { useCallback, useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconAlertCircle,
  IconCheck,
  IconCreditCard,
  IconFlame,
  IconQrcode,
  IconRefresh,
  IconShieldCheck,
} from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { ValueHubTransactionCard, type ValueHubCardPayload } from '../../chat/ValueHubTransactionCard';

interface SpendingBucketSummary {
  readonly id: string;
  readonly name: string;
  readonly allowances: {
    readonly monthlyLimit: number;
    readonly maxPerTransaction: number;
    readonly autoApprovalThreshold: number;
    readonly currency: string;
  };
}

interface VirtualCardRecord {
  readonly grantId: string;
  readonly personaId: string;
  readonly merchantDomain: string;
  readonly maxAmount: number;
  readonly currency: string;
  readonly surrogateCardToken: string;
  readonly burned: boolean;
  readonly expiresAt: string;
}

interface PixChargeRecord {
  readonly txid: string;
  readonly amount: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly copiaECola: string;
  readonly qrVisual: string;
  readonly status: 'pending' | 'paid' | 'cancelled' | 'reconciled';
  readonly expiresAt: string;
}

interface PanelFeedback {
  readonly tone: 'success' | 'error';
  readonly text: string;
}

export const ValueHubSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const [buckets, setBuckets] = useState<readonly SpendingBucketSummary[]>([]);
  const [cards, setCards] = useState<readonly VirtualCardRecord[]>([]);
  const [pixCharges, setPixCharges] = useState<readonly PixChargeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<'bucket' | 'card' | 'pix' | null>(null);
  const [feedback, setFeedback] = useState<PanelFeedback | null>(null);
  const [activePreview, setActivePreview] = useState<ValueHubCardPayload | null>(null);

  const [bucketName, setBucketName] = useState(() => t('valueHub.panel.defaultBucketName'));
  const [monthlyLimit, setMonthlyLimit] = useState('5000');
  const [maxPerTx, setMaxPerTx] = useState('500');
  const [autoThreshold, setAutoThreshold] = useState('50');
  const [currency, setCurrency] = useState('BRL');

  const [merchantDomain, setMerchantDomain] = useState('');
  const [cardMaxAmount, setCardMaxAmount] = useState('150');

  const [pixKey, setPixKey] = useState('');
  const [pixAmount, setPixAmount] = useState('45.00');

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const [bucketsRes, cardsRes, pixRes] = await Promise.all([
        fetchGatewayHttpJson<{ readonly buckets?: readonly SpendingBucketSummary[] }>('/api/value-hub/buckets'),
        fetchGatewayHttpJson<{ readonly cards?: readonly VirtualCardRecord[] }>('/api/value-hub/cards'),
        fetchGatewayHttpJson<{ readonly charges?: readonly PixChargeRecord[] }>('/api/value-hub/pix'),
      ]);

      if (!bucketsRes.ok && !cardsRes.ok && !pixRes.ok) {
        setFeedback({
          tone: 'error',
          text: bucketsRes.error || t('conversations.presence.offline'),
        });
        return;
      }

      if (bucketsRes.ok && Array.isArray(bucketsRes.data?.buckets)) {
        setBuckets(bucketsRes.data.buckets);
        const primary = bucketsRes.data.buckets[0];
        if (primary) {
          setBucketName(primary.name);
          setMonthlyLimit(String(primary.allowances.monthlyLimit));
          setMaxPerTx(String(primary.allowances.maxPerTransaction));
          setAutoThreshold(String(primary.allowances.autoApprovalThreshold));
          setCurrency(primary.allowances.currency || 'BRL');
        }
      }
      if (cardsRes.ok && Array.isArray(cardsRes.data?.cards)) {
        setCards(cardsRes.data.cards);
      }
      if (pixRes.ok && Array.isArray(pixRes.data?.charges)) {
        setPixCharges(pixRes.data.charges);
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSaveBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const normalizedCurrency = currency.trim().toUpperCase() || 'BRL';
    const parsedMonthly = Number(monthlyLimit);
    const parsedMaxTx = Number(maxPerTx);
    const parsedAuto = Number(autoThreshold);
    if (!Number.isFinite(parsedMonthly) || parsedMonthly <= 0 || !Number.isFinite(parsedMaxTx) || parsedMaxTx <= 0) {
      setFeedback({ tone: 'error', text: t('valueHub.panel.monthlyLimit') });
      return;
    }

    setSubmitting('bucket');
    try {
      const res = await fetchGatewayHttpJson('/api/value-hub/buckets', {
        method: 'POST',
        body: JSON.stringify({
          id: buckets[0]?.id ?? 'default',
          name: bucketName.trim() || t('valueHub.panel.defaultBucketName'),
          allowances: {
            monthlyLimit: parsedMonthly,
            maxPerTransaction: parsedMaxTx,
            autoApprovalThreshold: Number.isFinite(parsedAuto) && parsedAuto >= 0 ? parsedAuto : 0,
            currency: normalizedCurrency,
          },
        }),
      });
      if (res.ok) {
        setFeedback({ tone: 'success', text: t('valueHub.panel.saveAllowance') });
        await loadState();
      } else {
        setFeedback({ tone: 'error', text: res.error || t('common.error') });
      }
    } finally {
      setSubmitting(null);
    }
  };

  const handleIssueCard = async () => {
    setFeedback(null);
    const domain = merchantDomain.trim();
    const parsedMax = Number(cardMaxAmount);
    if (!domain || !Number.isFinite(parsedMax) || parsedMax <= 0) {
      setFeedback({ tone: 'error', text: t('valueHub.panel.merchantDomainPlaceholder') });
      return;
    }

    setSubmitting('card');
    try {
      const res = await fetchGatewayHttpJson<{ readonly card?: VirtualCardRecord }>('/api/value-hub/cards', {
        method: 'POST',
        body: JSON.stringify({
          personaId: 'default',
          merchantDomain: domain,
          maxAmount: parsedMax,
          currency: currency.trim().toUpperCase() || 'BRL',
        }),
      });
      if (res.ok && res.data?.card) {
        setActivePreview({
          kind: 'virtual_card',
          ...res.data.card,
        });
        setMerchantDomain('');
        setFeedback({ tone: 'success', text: t('valueHub.panel.issueCardTitle') });
        await loadState();
      } else {
        setFeedback({ tone: 'error', text: res.error || t('common.error') });
      }
    } finally {
      setSubmitting(null);
    }
  };

  const handleCreatePix = async () => {
    setFeedback(null);
    const key = pixKey.trim();
    const parsedAmount = Number(pixAmount);
    if (!key || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFeedback({ tone: 'error', text: t('valueHub.panel.pixKeyPlaceholder') });
      return;
    }

    setSubmitting('pix');
    try {
      const res = await fetchGatewayHttpJson<{ readonly charge?: PixChargeRecord }>('/api/value-hub/pix', {
        method: 'POST',
        body: JSON.stringify({
          key,
          amount: parsedAmount,
          merchantName: bucketName.trim() || t('valueHub.panel.defaultBucketName'),
        }),
      });
      if (res.ok && res.data?.charge) {
        setActivePreview({
          kind: 'pix',
          ...res.data.charge,
        });
        setFeedback({ tone: 'success', text: t('valueHub.panel.pixTitle') });
        await loadState();
      } else {
        setFeedback({ tone: 'error', text: res.error || t('common.error') });
      }
    } finally {
      setSubmitting(null);
    }
  };

  const handleBurnCard = async (grantId: string) => {
    setFeedback(null);
    const res = await fetchGatewayHttpJson(`/api/value-hub/cards/${encodeURIComponent(grantId)}/burn`, {
      method: 'POST',
    });
    if (res.ok) {
      setFeedback({ tone: 'success', text: t('valueHub.card.statusBurned') });
      await loadState();
    } else {
      setFeedback({ tone: 'error', text: res.error || t('common.error') });
    }
  };

  const activeCardCount = cards.filter((c) => !c.burned).length;

  return (
    <div data-testid="value-hub-settings-panel" className="space-y-6 text-zv-primary">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <IconShieldCheck className="h-4 w-4 text-zv-accent shrink-0" />
            <h3 className="text-[14px] font-semibold tracking-tight">{t('valueHub.panel.title')}</h3>
          </div>
          <p className="text-[12px] text-zv-muted">
            {t('valueHub.panel.bucketSection')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadState()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line/70 bg-zv-surface/70 px-3 py-1.5 text-[12px] font-medium text-zv-secondary hover:text-zv-primary hover:border-zv-line-strong transition-colors cursor-pointer disabled:opacity-50"
        >
          <IconRefresh className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('settings.host.backup.refresh')}</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[12px] ${
            feedback.tone === 'error'
              ? 'border-zv-danger/35 bg-zv-danger/10 text-zv-danger'
              : 'border-zv-success/35 bg-zv-success/10 text-zv-success'
          }`}
        >
          {feedback.tone === 'error' ? (
            <IconAlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <IconCheck className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-zv-line/60 bg-zv-surface/50 px-3.5 py-2.5">
          <div className="text-[11px] text-zv-muted">{t('valueHub.panel.monthlyLimit')}</div>
          <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums">
            {currency.toUpperCase() || 'BRL'} {Number(monthlyLimit || 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-zv-line/60 bg-zv-surface/50 px-3.5 py-2.5">
          <div className="text-[11px] text-zv-muted">{t('valueHub.panel.autoApprovalThreshold')}</div>
          <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums">
            {currency.toUpperCase() || 'BRL'} {Number(autoThreshold || 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-zv-line/60 bg-zv-surface/50 px-3.5 py-2.5">
          <div className="text-[11px] text-zv-muted">{t('valueHub.panel.issuedCards', { count: activeCardCount })}</div>
          <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums">
            {activeCardCount} / {cards.length}
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSaveBucket(e)}
        className="rounded-2xl border border-zv-line/70 bg-zv-surface/60 p-4 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="text-[12.5px] font-semibold text-zv-primary">{t('valueHub.panel.bucketSection')}</div>
          <button
            type="submit"
            disabled={submitting === 'bucket'}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zv-accent-solid px-3.5 py-1.5 text-[12px] font-medium text-zv-accent-contrast hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
          >
            <IconCheck className="h-3.5 w-3.5" />
            <span>{t('valueHub.panel.saveAllowance')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-[11.5px]">
            <span className="text-zv-muted">{t('valueHub.panel.bucketName')}</span>
            <input
              value={bucketName}
              onChange={(e) => setBucketName(e.target.value)}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary focus:border-zv-accent focus:outline-none transition-colors"
            />
          </label>
          <label className="space-y-1 text-[11.5px]">
            <span className="text-zv-muted">{t('valueHub.panel.currency')}</span>
            <select
              value={currency || 'BRL'}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary focus:border-zv-accent focus:outline-none transition-colors"
            >
              <option value="BRL">BRL</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          <label className="space-y-1 text-[11.5px]">
            <span className="text-zv-muted">{t('valueHub.panel.monthlyLimit')}</span>
            <input
              type="number"
              min="1"
              value={monthlyLimit}
              onChange={(e) => setMonthlyLimit(e.target.value)}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary font-mono focus:border-zv-accent focus:outline-none transition-colors"
            />
          </label>
          <label className="space-y-1 text-[11.5px]">
            <span className="text-zv-muted">{t('valueHub.panel.maxPerTransaction')}</span>
            <input
              type="number"
              min="1"
              value={maxPerTx}
              onChange={(e) => setMaxPerTx(e.target.value)}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary font-mono focus:border-zv-accent focus:outline-none transition-colors"
            />
          </label>
          <label className="space-y-1 text-[11.5px] sm:col-span-2">
            <span className="text-zv-muted">{t('valueHub.panel.autoApprovalThreshold')}</span>
            <input
              type="number"
              min="0"
              value={autoThreshold}
              onChange={(e) => setAutoThreshold(e.target.value)}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary font-mono focus:border-zv-accent focus:outline-none transition-colors"
            />
          </label>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/60 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold">
              <IconCreditCard className="h-4 w-4 text-zv-accent" />
              <span>{t('valueHub.panel.issueCardTitle')}</span>
            </div>
            <input
              value={merchantDomain}
              onChange={(e) => setMerchantDomain(e.target.value)}
              placeholder={t('valueHub.panel.merchantDomainPlaceholder')}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary focus:border-zv-accent focus:outline-none transition-colors"
            />
            <input
              type="number"
              min="1"
              value={cardMaxAmount}
              onChange={(e) => setCardMaxAmount(e.target.value)}
              placeholder={t('valueHub.panel.maxAmountPlaceholder')}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary font-mono focus:border-zv-accent focus:outline-none transition-colors"
            />
          </div>
          <button
            type="button"
            disabled={submitting === 'card'}
            onClick={() => void handleIssueCard()}
            className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-50"
          >
            {t('valueHub.panel.issueCardButton')}
          </button>
        </div>

        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/60 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold">
              <IconQrcode className="h-4 w-4 text-zv-accent" />
              <span>{t('valueHub.panel.pixTitle')}</span>
            </div>
            <input
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder={t('valueHub.panel.pixKeyPlaceholder')}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary focus:border-zv-accent focus:outline-none transition-colors"
            />
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={pixAmount}
              onChange={(e) => setPixAmount(e.target.value)}
              placeholder={t('valueHub.panel.amountPlaceholder')}
              className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12.5px] text-zv-primary font-mono focus:border-zv-accent focus:outline-none transition-colors"
            />
          </div>
          <button
            type="button"
            disabled={submitting === 'pix'}
            onClick={() => void handleCreatePix()}
            className="w-full rounded-lg border border-zv-line/80 bg-zv-canvas px-3 py-2 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-50"
          >
            {t('valueHub.panel.createPixButton')}
          </button>
        </div>
      </div>

      {activePreview && (
        <ValueHubTransactionCard
          payload={activePreview}
          onStatusChange={() => void loadState()}
        />
      )}

      {cards.length > 0 && (
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/60 p-4 space-y-2.5">
          <div className="text-[12.5px] font-semibold">
            {t('valueHub.panel.issuedCards', { count: cards.length })}
          </div>
          <div className="space-y-2">
            {cards.map((card) => (
              <div
                key={card.grantId}
                className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/60 bg-zv-canvas/80 px-3.5 py-2.5 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-zv-primary truncate">{card.merchantDomain}</div>
                  <div className="text-[11px] text-zv-muted font-mono">
                    {card.currency} {card.maxAmount.toFixed(2)} ·{' '}
                    {card.burned ? t('valueHub.card.statusBurned') : t('valueHub.card.statusActive')}
                  </div>
                </div>
                {!card.burned && (
                  <button
                    type="button"
                    onClick={() => void handleBurnCard(card.grantId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zv-danger/35 bg-zv-danger/10 px-2.5 py-1 text-[11px] font-medium text-zv-danger hover:bg-zv-danger/20 transition-colors cursor-pointer shrink-0"
                  >
                    <IconFlame className="h-3.5 w-3.5" />
                    <span>{t('valueHub.card.burn')}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {pixCharges.length > 0 && (
        <div className="rounded-2xl border border-zv-line/70 bg-zv-surface/60 p-4 space-y-2.5">
          <div className="text-[12.5px] font-semibold">
            {t('valueHub.panel.pixTitle')} ({pixCharges.length})
          </div>
          <div className="space-y-2">
            {pixCharges.map((charge) => (
              <button
                key={charge.txid}
                type="button"
                onClick={() => setActivePreview({ kind: 'pix', ...charge })}
                className="w-full text-left flex items-center justify-between gap-3 rounded-xl border border-zv-line/60 bg-zv-canvas/80 px-3.5 py-2.5 text-[12px] hover:border-zv-line-strong transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-medium text-zv-primary truncate">{charge.merchantName}</div>
                  <div className="text-[11px] text-zv-muted font-mono truncate">{charge.txid}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-medium">
                    {charge.currency} {charge.amount.toFixed(2)}
                  </div>
                  <div className="text-[10.5px] text-zv-muted">{charge.status}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
