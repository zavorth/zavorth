import React, { useCallback, useEffect, useState } from 'react';
import { useLocale } from '@zavorth/ui';
import {
  IconCheck,
  IconCopy,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconWebhook,
} from '@tabler/icons-react';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export interface WebhookEndpointRecord {
  readonly id: string;
  readonly name?: string | null;
  readonly url: string;
  readonly events?: readonly string[];
  readonly secret?: string | null;
  readonly active?: boolean;
  readonly created_at?: string | null;
}

export interface ScheduleWebhooksPanelProps {
  readonly onNotify?: (message: string) => void;
}

export const ScheduleWebhooksPanel: React.FC<ScheduleWebhooksPanelProps> = ({ onNotify }) => {
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));

  const [webhooks, setWebhooks] = useState<readonly WebhookEndpointRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hostOffline, setHostOffline] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [eventFilter, setEventFilter] = useState('cron.completed,agent.alert');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadWebhooks = useCallback(async () => {
    setIsLoading(true);
    setHostOffline(false);
    try {
      const res = await fetchGatewayHttpJson<
        readonly WebhookEndpointRecord[] | { readonly webhooks?: readonly WebhookEndpointRecord[] }
      >('/api/webhooks');
      if (!res.ok) {
        setHostOffline(true);
        setWebhooks([]);
      } else {
        const list = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.webhooks)
          ? res.data.webhooks
          : [];
        setWebhooks(list);
      }
    } catch {
      setHostOffline(true);
      setWebhooks([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWebhooks();
  }, [loadWebhooks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = targetUrl.trim();
    if (!url || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const events = eventFilter
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetchGatewayHttpJson<WebhookEndpointRecord>('/api/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim() || undefined,
          url,
          events,
        }),
      });
      if (res.ok && res.data) {
        setWebhooks((prev) => [res.data as WebhookEndpointRecord, ...prev]);
        setName('');
        setTargetUrl('');
        setShowCreate(false);
        setHostOffline(false);
        onNotify?.(isPt ? 'Webhook criado com sucesso.' : 'Webhook created.');
      } else {
        onNotify?.(
          res.error ||
            (isPt
              ? 'Conecte o Zavorth Host para registrar webhooks.'
              : 'Connect Zavorth Host to register webhooks.'),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetchGatewayHttpJson<{ readonly ok?: boolean }>(
      `/api/webhooks/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
      onNotify?.(isPt ? 'Webhook removido.' : 'Webhook removed.');
    } else {
      onNotify?.(isPt ? 'Falha ao remover webhook.' : 'Failed to remove webhook.');
    }
  };

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      onNotify?.(isPt ? 'Não foi possível copiar.' : 'Unable to copy.');
    }
  };

  return (
    <div data-testid="schedule-webhooks-panel" className="flex flex-col gap-4 zv-animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-zv-primary">
            {isPt ? 'Gatilhos de Webhook' : 'Webhook Triggers'}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {isPt
              ? 'Receba eventos externos (GitHub, Stripe, alertas) e dispare rotinas automaticamente via Zavorth Host.'
              : 'Receive external events (GitHub, Stripe, alerts) and trigger routines automatically through Zavorth Host.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadWebhooks()}
            className="p-2 rounded-full border border-zv-line/70 text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={isPt ? 'Atualizar' : 'Refresh'}
          >
            <IconRefresh size={13} />
          </button>
          <button
            type="button"
            data-testid="webhook-new-btn"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
          >
            <IconPlus size={13} />
            <span>{isPt ? 'Novo webhook' : 'New webhook'}</span>
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-2xl border border-zv-line/75 bg-zv-surface/65 p-4 flex flex-col gap-3 zv-animate-fade"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11.5px] font-medium text-zv-secondary">
              <span>{isPt ? 'Nome do gatilho' : 'Trigger name'}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isPt ? 'Ex.: Deploy GitHub' : 'e.g. GitHub Deploy'}
                className="h-8 rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 text-xs text-zv-primary outline-none focus:border-zv-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] font-medium text-zv-secondary">
              <span>{isPt ? 'Eventos (separados por vírgula)' : 'Events (comma-separated)'}</span>
              <input
                type="text"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                placeholder="cron.completed,agent.alert"
                className="h-8 rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 font-mono text-xs text-zv-primary outline-none focus:border-zv-primary"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-[11.5px] font-medium text-zv-secondary">
            <span>{isPt ? 'URL de destino / callback' : 'Target / callback URL'}</span>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com/hooks/zavorth"
              className="h-8 rounded-lg border border-zv-line/70 bg-zv-canvas px-2.5 font-mono text-xs text-zv-primary outline-none focus:border-zv-primary"
            />
          </label>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-full px-3 py-1.5 text-xs text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              {isPt ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !targetUrl.trim()}
              className="rounded-full bg-zv-primary px-4 py-1.5 text-xs font-medium text-zv-canvas hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting
                ? isPt
                  ? 'Salvando...'
                  : 'Saving...'
                : isPt
                ? 'Salvar webhook'
                : 'Save webhook'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1].map((idx) => (
            <div key={idx} className="h-14 rounded-2xl bg-zv-surface/40 zv-animate-skeleton" />
          ))}
        </div>
      ) : webhooks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-zv-line/60 bg-zv-surface/35 px-6 py-12 text-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-zv-surface text-zv-muted">
            <IconWebhook size={18} />
          </div>
          <span className="text-sm font-medium text-zv-primary">
            {hostOffline
              ? isPt
                ? 'Aguardando conexão com o Zavorth Host'
                : 'Waiting for Zavorth Host connection'
              : isPt
              ? 'Nenhum webhook configurado'
              : 'No webhooks configured'}
          </span>
          <span className="max-w-md text-xs leading-relaxed text-zv-secondary">
            {hostOffline
              ? isPt
                ? 'Os webhooks são servidos diretamente pelo endpoint /api/webhooks do Zavorth Host local. Inicie o Host para gerenciar assinaturas reais.'
                : 'Webhooks are served directly from your local Zavorth Host /api/webhooks endpoint. Start the Host to manage live subscriptions.'
              : isPt
              ? 'Crie um webhook para disparar rotinas ou receber notificações assinadas quando agentes concluírem tarefas.'
              : 'Create a webhook to trigger routines or receive signed callbacks when agents complete tasks.'}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {webhooks.map((hook) => (
            <div
              key={hook.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-zv-line/65 bg-zv-surface/55 px-4 py-3"
            >
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      hook.active !== false ? 'bg-zv-success-solid' : 'bg-zv-muted'
                    }`}
                  />
                  <strong className="truncate text-[13px] font-semibold text-zv-primary">
                    {hook.name || hook.url}
                  </strong>
                </div>
                <span className="truncate font-mono text-[11px] text-zv-muted">{hook.url}</span>
                {hook.events && hook.events.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {hook.events.map((ev) => (
                      <span
                        key={ev}
                        className="rounded-full bg-zv-sunken px-2 py-0.5 font-mono text-[10px] text-zv-secondary"
                      >
                        {ev}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(hook.id, hook.url)}
                  className="inline-flex items-center gap-1 rounded-full border border-zv-line/70 px-2.5 py-1 text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  {copiedId === hook.id ? <IconCheck size={12} /> : <IconCopy size={12} />}
                  <span>{copiedId === hook.id ? (isPt ? 'Copiado' : 'Copied') : 'URL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(hook.id)}
                  className="p-1.5 rounded-full text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/40 transition-colors cursor-pointer"
                  title={isPt ? 'Remover' : 'Remove'}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
