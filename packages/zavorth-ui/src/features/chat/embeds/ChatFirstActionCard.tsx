import React, { useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import { ProceduralAvatar } from '../../bots/ProceduralAvatar';

export interface ChatFirstActionSpec {
  readonly kind: 'create-bot' | 'create-bot-group' | 'create-room';
  readonly scope?: 'bots' | 'rooms' | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly members?: readonly string[] | undefined;
  readonly instructions?: string | undefined;
}

export function parseChatFirstActionPayload(raw: string): ChatFirstActionSpec | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const kind =
      record.kind === 'create-bot' ||
      record.kind === 'create-bot-group' ||
      record.kind === 'create-room'
        ? record.kind
        : null;
    const scope =
      record.scope === 'bots' || record.scope === 'rooms' ? record.scope : undefined;
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    if (!kind || !title) return null;
    return {
      kind,
      scope,
      title,
      description: typeof record.description === 'string' ? record.description.trim() : undefined,
      members: Array.isArray(record.members)
        ? record.members.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : undefined,
      instructions:
        typeof record.instructions === 'string' ? record.instructions.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export interface ChatFirstActionCardProps {
  readonly spec: ChatFirstActionSpec;
  readonly onConfirm?: ((spec: ChatFirstActionSpec) => void | Promise<void>) | undefined;
}

/** Refined, tactile 1-click inline confirmation card with live bot/room avatars. */
export const ChatFirstActionCard: React.FC<ChatFirstActionCardProps> = ({ spec, onConfirm }) => {
  const t = useTranslator();
  const [status, setStatus] = useState<'idle' | 'confirmed'>('idle');

  const isBot = spec.kind === 'create-bot';
  const isBotGroup = spec.kind === 'create-bot-group' || spec.scope === 'bots';
  const roomMembers = spec.members && spec.members.length > 0 ? spec.members : [spec.title];

  const ctaLabel =
    status === 'confirmed'
      ? t('chat.firstAction.confirmed')
      : isBot
        ? t('chat.firstAction.createBot')
        : isBotGroup
          ? t('bots.sidebar.createGroup')
          : t('chat.firstAction.createRoom');

  return (
    <div
      data-testid={`chat-first-action-${spec.kind}`}
      className="group/action my-2.5 max-w-[500px] rounded-2xl border border-zv-line/65 bg-zv-raised/50 hover:bg-zv-raised/75 hover:border-zv-line transition-all px-4 py-3 flex items-center justify-between gap-3.5 shadow-zv-sm"
    >
      <div className="flex items-center gap-3 min-w-0">
        {isBot ? (
          <div className="shrink-0 transition-transform duration-200 group-hover/action:scale-105">
            <ProceduralAvatar name={spec.title} size={36} interactive />
          </div>
        ) : (
          <div className="flex -space-x-2 shrink-0">
            {roomMembers.slice(0, 3).map((member) => (
              <span
                key={member}
                className="inline-flex rounded-full ring-2 ring-zv-surface"
              >
                <ProceduralAvatar name={member} size={28} />
              </span>
            ))}
          </div>
        )}

        <div className="min-w-0 space-y-0.5">
          <div className="text-[13.5px] font-semibold text-zv-primary truncate">
            {spec.title}
          </div>
          {spec.description && (
            <p className="m-0 text-[12px] text-zv-muted leading-snug line-clamp-2">
              {spec.description}
            </p>
          )}
        </div>
      </div>

      <button
        type="button"
        data-testid={`chat-first-action-confirm-${spec.kind}`}
        disabled={status === 'confirmed'}
        onClick={() => {
          setStatus('confirmed');
          void onConfirm?.(spec);
        }}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium shrink-0 transition-all cursor-pointer ${
          status === 'confirmed'
            ? 'bg-zv-accent-soft text-zv-accent cursor-default'
            : 'bg-zv-primary text-zv-canvas hover:opacity-90 active:scale-95'
        }`}
      >
        {status === 'confirmed' && <Icon name="chrome.check" size={12} />}
        <span>{ctaLabel}</span>
      </button>
    </div>
  );
};
