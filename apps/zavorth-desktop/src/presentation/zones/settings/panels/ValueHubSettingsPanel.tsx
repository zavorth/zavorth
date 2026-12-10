import React, { useCallback, useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconCreditCard,
  IconFlame,
  IconPlus,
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

export const ValueHubSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const [buckets, setBuckets] = useState<readonly SpendingBucketSummary[]>([]);
  const [cards, setCards] = useState<readonly VirtualCardRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [activePreview, setActivePreview] = useState<ValueHubCardPayload | null>(null);

  const [bucketName, setBucketName] = useState('Default Workspace Allowance');
  const [monthlyLimit, setMonthlyLimit] = useState('5000');
  const [maxPerTx, setMaxPerTx] = useState('500');
  const [autoThreshold, setAutoThreshold] = useState('50');
  const [currency, setCurrency] = useState('BRL');

  const [merchantDomain, setMerchantDomain] = useState('api.example.com');
  const [cardMaxAmount, setCardMaxAmount] = useState('150');

  const [pixKey, setPixKey] = useState('pix@zavorth.local');
  const [pixAmount, setPixAmount] = useState('45.00');

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const [bucketsRes, cardsRes] = await Promise.all([
        fetchGatewayHttpJson<{ readonly buckets?: readonly SpendingBucketSummary[] }>('/api/value-hub/buckets'),
        fetchGatewayHttpJson<{ readonly cards?: readonly VirtualCardRecord[] }>('/api/value-hub/cards'),
      ]);
      if (bucketsRes.ok && Array.isArray(bucketsRes.data?.buckets)) {
        setBuckets(bucketsRes.data.buckets);
        const primary = bucketsRes.data.buckets[0];
        if (primary) {
          setBucketName(primary.name);
          setMonthlyLimit(String(primary.allowances.monthlyLimit));
          setMaxPerTx(String(primary.allowances.maxPerTransaction));
          setAutoThreshold(String(primary.allowances.autoApprovalThreshold));
          setCurrency(primary.allowances.currency);
        }
      }
      if (cardsRes.ok && Array.isArray(cardsRes.data?.cards)) {
        setCards(cardsRes.data.cards);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSaveBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetchGatewayHttpJson('/api/value-hub/buckets', {
      method: 'POST',
      body: JSON.stringify({
        id: buckets[0]?.id ?? 'default',
        name: bucketName.trim() || 'Default Workspace Allowance',
        allowances: {
          monthlyLimit: Number(monthlyLimit) || 5000,
          maxPerTransaction: Number(maxPerTx) || 500,
          autoApprovalThreshold: Number(autoThreshold) || 50,
          currency: currency.trim() || 'BRL',
        },
      }),
    });
    if (res.ok) {
      await loadState();
    }
  };

  const handleIssueCard = async () => {
    const res = await fetchGatewayHttpJson<{ readonly card?: VirtualCardRecord }>('/api/value-hub/cards', {
      method: 'POST',
      body: JSON.stringify({
        personaId: 'default',
        merchantDomain: merchantDomain.trim() || 'example.com',
        maxAmount: Number(cardMaxAmount) || 100,
        currency: currency.trim() || 'BRL',
      }),
    });
    if (res.ok && res.data?.card) {
      setActivePreview({
        kind: 'virtual_card',
        ...res.data.card,
      });
      await loadState();
    }
  };

  const handleCreatePix = async () => {
    const res = await fetchGatewayHttpJson<{
      readonly charge?: {
        readonly txid: string;
        readonly amount: number;
        readonly currency: string;
        readonly merchantName: string;
        readonly copiaECola: string;
        readonly qrVisual: string;
        readonly status: 'pending' | 'paid' | 'cancelled' | 'reconciled';
        readonly expiresAt: string;
      };
    }>('/api/value-hub/pix', {
      method: 'POST',
      body: JSON.stringify({
        key: pixKey.trim() || 'pix@zavorth.local',
        amount: Number(pixAmount) || 45,
        merchantName: 'Zavorth Operator',
      }),
    });
    if (res.ok && res.data?.charge) {
      setActivePreview({
        kind: 'pix',
        ...res.data.charge,
      });
    }
  };

  const handleBurnCard = async (grantId: string) => {
    const res = await fetchGatewayHttpJson(`/api/value-hub/cards/${encodeURIComponent(grantId)}/burn`, {
      method: 'POST',
    });
    if (res.ok) {
      await loadState();
    }
  };

  return (
    <div data-testid="value-hub-settings-panel" className="space-y-5 text-zv-primary">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <IconShieldCheck className="h-4 w-4 text-zv-accent" />
          <h3 className="text-sm font-semibold">Value Hub — Spending Limits, PIX & Virtual Cards</h3>
        </div>
        <button
          type="button"
          onClick={() => void loadState()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-surface px-2.5 py-1 text-xs text-zv-muted hover:text-zv-primary"
        >
          <IconRefresh className="h-3.5 w-3.5" />
          <span>{t('blocoC.usage.refresh')}</span>
        </button>
      </div>

      <form onSubmit={(e) => void handleSaveBucket(e)} className="rounded-xl border border-zv-line bg-zv-surface p-4 space-y-3">
        <div className="text-xs font-semibold text-zv-primary">Spending Bucket Allowance</div>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-zv-muted">Bucket Name</span>
            <input
              value={bucketName}
              onChange={(e) => setBucketName(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zv-muted">Currency</span>
            <input
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zv-muted">Monthly Limit</span>
            <input
              type="number"
              value={monthlyLimit}
              onChange={(e) => setMonthlyLimit(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zv-muted">Max Per Transaction</span>
            <input
              type="number"
              value={maxPerTx}
              onChange={(e) => setMaxPerTx(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-zv-muted">Auto-Approval Threshold</span>
            <input
              type="number"
              value={autoThreshold}
              onChange={(e) => setAutoThreshold(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-zv-accent-solid px-3 py-1.5 text-xs font-medium text-zv-accent-contrast"
          >
            <IconPlus className="h-3.5 w-3.5" />
            <span>Save Allowance</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-zv-line bg-zv-surface p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <IconCreditCard className="h-4 w-4 text-zv-accent" />
            <span>Issue Disposable Virtual Card</span>
          </div>
          <input
            value={merchantDomain}
            onChange={(e) => setMerchantDomain(e.target.value)}
            placeholder="Merchant domain"
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
          />
          <input
            type="number"
            value={cardMaxAmount}
            onChange={(e) => setCardMaxAmount(e.target.value)}
            placeholder="Max amount"
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
          />
          <button
            type="button"
            onClick={() => void handleIssueCard()}
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium hover:bg-zv-surface"
          >
            Issue Single-Use Card
          </button>
        </div>

        <div className="rounded-xl border border-zv-line bg-zv-surface p-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <IconQrcode className="h-4 w-4 text-zv-accent" />
            <span>Generate PIX Charge</span>
          </div>
          <input
            value={pixKey}
            onChange={(e) => setPixKey(e.target.value)}
            placeholder="PIX Key"
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
          />
          <input
            type="number"
            value={pixAmount}
            onChange={(e) => setPixAmount(e.target.value)}
            placeholder="Amount"
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
          />
          <button
            type="button"
            onClick={() => void handleCreatePix()}
            className="w-full rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium hover:bg-zv-surface"
          >
            Create PIX QR & Copia-e-Cola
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
        <div className="rounded-xl border border-zv-line bg-zv-surface p-4 space-y-2">
          <div className="text-xs font-semibold">Issued Virtual Cards ({cards.length})</div>
          <div className="space-y-1.5">
            {cards.map((card) => (
              <div
                key={card.grantId}
                className="flex items-center justify-between rounded-lg border border-zv-line bg-zv-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium">{card.merchantDomain}</span>
                  <span className="ml-2 text-zv-muted">
                    {card.currency} {card.maxAmount.toFixed(2)} • {card.burned ? 'burned' : 'active'}
                  </span>
                </div>
                {!card.burned && (
                  <button
                    type="button"
                    onClick={() => void handleBurnCard(card.grantId)}
                    className="inline-flex items-center gap-1 rounded border border-zv-line px-2 py-1 text-[11px] text-zv-danger"
                  >
                    <IconFlame className="h-3 w-3" />
                    <span>Burn</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
