import React, { useRef, useState } from 'react';
import { IconArrowUp, IconMessageCircleQuestion, IconX } from '@tabler/icons-react';
import { ProceduralAvatar, useLocale, useTranslator, type BotSummary } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { MarkdownRenderer } from '../workspace/MarkdownRenderer';

export interface SideQuestionExchange {
  readonly id: string;
  readonly question: string;
  readonly askedAt: number;
  readonly answer: string | null;
  readonly answeredAt: number | null;
  readonly error?: string | null;
}

export interface SideQuestionPanelProps {
  readonly open: boolean;
  readonly channelName: string;
  readonly agent?: BotSummary | undefined;
  readonly contextSummary?: string | undefined;
  readonly onClose: () => void;
  /** Optional custom handler for live dispatch or testing. */
  readonly onAskQuestion?: (question: string) => Promise<string>;
}

async function dispatchRealSideQuestion(
  question: string,
  channelName: string,
  agent: BotSummary | undefined,
  contextSummary: string | undefined,
): Promise<string> {
  const response = await fetchGatewayHttpJson<{
    readonly reply?: string;
    readonly content?: string;
    readonly answer?: string;
    readonly message?: string;
  }>('/api/chat/side-question', {
    method: 'POST',
    body: JSON.stringify({
      question,
      channelName,
      agentId: agent?.id,
      contextSummary,
    }),
    timeoutMs: 30_000,
  });
  if (!response.ok) {
    throw new Error(
      response.error || `Side-question request failed with HTTP ${response.status}`,
    );
  }
  const payload = response.data;
  const text = payload?.answer ?? payload?.reply ?? payload?.content ?? payload?.message;
  if (typeof text === 'string' && text.trim().length > 0) {
    return text.trim();
  }
  throw new Error('Empty response from side-question endpoint');
}

export const SideQuestionPanel: React.FC<SideQuestionPanelProps> = ({
  open,
  channelName,
  agent,
  contextSummary,
  onClose,
  onAskQuestion,
}) => {
  const locale = useLocale();
  const isPt = locale.toLowerCase().startsWith('pt');
  const [exchanges, setExchanges] = useState<readonly SideQuestionExchange[]>([]);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!open) return null;

  const agentLabel = agent?.name ?? channelName;
  const t = useTranslator();

  const handleSubmit = async (): Promise<void> => {
    const trimmed = draft.trim();
    if (!trimmed || asking) return;
    const id = `sq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setDraft('');
    setAsking(true);
    setExchanges((prev) => [
      ...prev,
      { id, question: trimmed, askedAt: Date.now(), answer: null, answeredAt: null },
    ]);

    try {
      const answer = onAskQuestion
        ? await onAskQuestion(trimmed)
        : await dispatchRealSideQuestion(trimmed, channelName, agent, contextSummary);
      setExchanges((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, answer, answeredAt: Date.now(), error: null } : item,
        ),
      );
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : String(err);
      setExchanges((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                error: isPt
                  ? `Não foi possível obter resposta agora (${detail}).`
                  : `Could not get an answer right now (${detail}).`,
              }
            : item,
        ),
      );
    } finally {
      setAsking(false);
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  };

  return (
    <aside
      id="side-question-panel"
      data-testid="side-question-panel"
      aria-label={t('sideQuestion.ariaLabel')}
      className="flex h-full w-[320px] shrink-0 flex-col border-l border-zv-line bg-zv-canvas"
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-zv-line px-4">
        <div className="flex min-w-0 items-center gap-2">
          <IconMessageCircleQuestion
            size={16}
            stroke={1.8}
            className="shrink-0 text-zv-secondary"
            aria-hidden="true"
          />
          <h2 className="m-0 truncate text-[13px] font-semibold text-zv-primary">
            {isPt ? 'Perguntas' : 'Questions'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-testid="side-question-close"
          aria-label={isPt ? 'Fechar painel de perguntas' : 'Close questions panel'}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
        >
          <IconX size={15} stroke={1.8} />
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-4">
        {exchanges.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-zv-surface text-zv-muted">
              <IconMessageCircleQuestion size={20} stroke={1.6} />
            </span>
            <strong className="text-[13px] font-semibold text-zv-primary">
              {t('sideQuestion.emptyTitle')}
            </strong>
            <p className="m-0 text-[12px] leading-relaxed text-zv-muted">
              {isPt
                ? `Faça uma pergunta paralela para ${agentLabel}. O histórico principal continua intacto.`
                : `Ask ${agentLabel} a side question. Your main conversation stays clean.`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {exchanges.map((ex) => (
              <div key={ex.id} className="flex flex-col gap-2">
                <div className="ml-6 rounded-2xl rounded-tr-sm bg-zv-surface px-3 py-2 text-[12.5px] leading-relaxed text-zv-primary">
                  {ex.question}
                </div>
                {ex.answer !== null ? (
                  <div className="flex items-start gap-2">
                    {agent ? (
                      <ProceduralAvatar
                        size={20}
                        name={agent.name}
                        shape={agent.shape}
                        color={agent.color}
                        motion="none"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-zv-line/80 bg-zv-raised/50 px-3 py-2 text-[12.5px] leading-relaxed text-zv-primary">
                      <MarkdownRenderer content={ex.answer} />
                    </div>
                  </div>
                ) : ex.error ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-zv-line-danger/60 bg-zv-danger-soft/40 px-3 py-2 text-[11.5px] text-zv-danger"
                  >
                    {ex.error}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pl-1 text-[11.5px] text-zv-muted">
                    <span className="h-1.5 w-1.5 rounded-full bg-zv-accent-solid animate-pulse" />
                    <span>{isPt ? 'Pensando…' : 'Thinking…'}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
        className="shrink-0 border-t border-zv-line p-3"
      >
        <div className="flex items-end gap-1.5 rounded-xl border border-zv-line bg-zv-surface px-2.5 py-1.5 focus-within:border-zv-line-accent">
          <textarea
            rows={1}
            value={draft}
            disabled={asking}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void handleSubmit();
              }
            }}
            data-testid="side-question-input"
            placeholder={isPt ? 'Perguntar em paralelo…' : 'Ask a side question…'}
            className="max-h-24 min-h-[24px] flex-1 resize-none bg-transparent text-[12.5px] leading-snug text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || asking}
            data-testid="side-question-submit"
            aria-label={isPt ? 'Enviar pergunta' : 'Send question'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zv-inverse-surface text-zv-inverse transition-opacity hover:bg-zv-inverse-surface-hover disabled:opacity-30 cursor-pointer"
          >
            <IconArrowUp size={14} stroke={2.2} />
          </button>
        </div>
      </form>
    </aside>
  );
};
