import React, { useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';

export interface AskDirectiveOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly value?: string | undefined;
}

export interface AskDirectiveSpec {
  readonly question: string;
  readonly hint?: string | undefined;
  readonly options: readonly AskDirectiveOption[];
}

export function parseAskDirectivePayload(raw: string): AskDirectiveSpec | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const question = typeof record.question === 'string' ? record.question.trim() : '';
    if (!question || !Array.isArray(record.options)) return null;

    const options: AskDirectiveOption[] = [];
    for (let i = 0; i < record.options.length; i += 1) {
      const item = record.options[i];
      if (typeof item === 'string' && item.trim()) {
        options.push({ id: `opt-${i + 1}`, label: item.trim(), value: item.trim() });
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        const obj = item as Record<string, unknown>;
        const label = typeof obj.label === 'string' ? obj.label.trim() : '';
        if (!label) continue;
        options.push({
          id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `opt-${i + 1}`,
          label,
          description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
          value: typeof obj.value === 'string' && obj.value.trim() ? obj.value.trim() : label,
        });
      }
    }

    if (options.length === 0) return null;
    return {
      question,
      hint: typeof record.hint === 'string' ? record.hint.trim() : undefined,
      options,
    };
  } catch {
    return null;
  }
}

export interface AskDirectiveCardProps {
  readonly spec: AskDirectiveSpec;
  readonly onSelectOption?: ((answer: string, spec: AskDirectiveSpec) => void | Promise<void>) | undefined;
}

/**
 * Interactive structured clarification card rendered inline for `zv-ask` blocks.
 */
export const AskDirectiveCard: React.FC<AskDirectiveCardProps> = ({ spec, onSelectOption }) => {
  const t = useTranslator();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleChoose = (opt: AskDirectiveOption) => {
    setSelectedId(opt.id);
    if (onSelectOption) {
      void onSelectOption(opt.value ?? opt.label, spec);
    }
  };

  return (
    <div
      data-testid="chat-ask-directive-card"
      className="my-2.5 max-w-[560px] rounded-2xl border border-zv-line/70 bg-zv-raised/55 px-4 py-3.5 shadow-zv-sm"
    >
      <div className="flex items-center gap-2 text-[11px] font-medium text-zv-accent">
        <Icon name="chrome.pin" size={13} />
        <span>{t('chat.askDirective.badge')}</span>
      </div>
      <div className="mt-1.5 text-[13.5px] font-medium text-zv-primary leading-snug">
        {spec.question}
      </div>
      {spec.hint && (
        <div className="mt-0.5 text-[12px] text-zv-muted leading-relaxed">{spec.hint}</div>
      )}
      <div className="mt-3 flex flex-col gap-1.5">
        {spec.options.map((opt) => {
          const isSelected = selectedId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`ask-directive-option-${opt.id}`}
              onClick={() => handleChoose(opt)}
              className={`w-full text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                isSelected
                  ? 'border-zv-accent/70 bg-zv-accent-soft/60 text-zv-primary'
                  : 'border-zv-line/60 bg-zv-surface/70 text-zv-secondary hover:text-zv-primary hover:bg-zv-hover hover:border-zv-line'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium leading-tight">{opt.label}</div>
                {opt.description && (
                  <div className="mt-0.5 text-[11px] text-zv-muted leading-snug">
                    {opt.description}
                  </div>
                )}
              </div>
              {isSelected && (
                <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-zv-accent-soft px-2 py-0.5 text-[10.5px] font-medium text-zv-accent">
                  <Icon name="chrome.check" size={11} />
                  {t('chat.askDirective.selected')}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {!selectedId && (
        <div className="mt-2 text-[11px] text-zv-muted/80">{t('chat.askDirective.chooseOne')}</div>
      )}
    </div>
  );
};
