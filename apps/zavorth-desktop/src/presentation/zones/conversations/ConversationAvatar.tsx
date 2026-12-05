import React from 'react';
import { ProceduralAvatar, type BotSummary } from '@zavorth/ui';
import type { Message } from '@zavorth/gateway-client-core';

export interface AuthorPresentation {
  readonly displayName: string;
  readonly modelLabel: string | null;
  readonly isAgent: boolean;
  readonly bot: BotSummary | undefined;
}

const PERSON_TONES = [
  'bg-zv-sunken text-zv-primary ring-zv-line',
  'bg-zv-success-soft text-zv-success ring-zv-line-success',
  'bg-zv-info-soft text-zv-info ring-zv-line-info',
  'bg-zv-warning-soft text-zv-warning ring-zv-line-warning',
  'bg-zv-violet-soft text-zv-violet ring-zv-line-violet',
] as const;

function hashName(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function readStringMeta(
  metadata: Readonly<Record<string, unknown>> | undefined,
  keys: readonly string[],
): string | null {
  if (!metadata) return null;
  for (const key of keys) {
    const val = metadata[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

export function resolveAuthorPresentation(
  msg: Pick<Message, 'author' | 'metadata'>,
  bots: readonly BotSummary[],
): AuthorPresentation {
  const isAgent = msg.author.type === 'agent';
  const metaAgentId = readStringMeta(msg.metadata, ['agentId', 'botId']);
  const bot = isAgent
    ? bots.find(
        (b) =>
          b.id === msg.author.id ||
          (metaAgentId !== null && b.id === metaAgentId) ||
          b.name.toLowerCase() === msg.author.id.toLowerCase(),
      )
    : undefined;

  const metaName = readStringMeta(msg.metadata, ['authorName', 'agentName', 'displayName']);
  const displayName = metaName ?? bot?.name ?? msg.author.id;
  const modelLabel = isAgent
    ? readStringMeta(msg.metadata, ['model', 'modelId', 'modelName']) ?? bot?.modelPreference ?? null
    : null;

  return {
    displayName,
    modelLabel,
    isAgent,
    bot,
  };
}

export interface ConversationAvatarProps {
  readonly kind: 'person' | 'agent';
  readonly name: string;
  readonly size?: 24 | 28 | 32 | 36;
  readonly bot?: BotSummary;
  readonly motion?: 'none' | 'idle' | 'stage';
  readonly className?: string;
}

/**
 * Unified conversation avatar inspired by agentes-chat and native Zavorth Desktop:
 * - Agents render Zavorth's live ProceduralAvatar inside a cut-corner squircle tile.
 * - People render a refined circular monogram tile with subtle deterministic tinting.
 */
export const ConversationAvatar: React.FC<ConversationAvatarProps> = ({
  kind,
  name,
  size = 32,
  bot,
  motion = 'idle',
  className = '',
}) => {
  if (kind === 'agent') {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <ProceduralAvatar
          size={size}
          name={bot?.name ?? name}
          shape={bot?.shape}
          color={bot?.color}
          motion={motion}
        />
      </span>
    );
  }

  const tone = PERSON_TONES[hashName(name) % PERSON_TONES.length];
  const fontSize = size <= 24 ? 'text-[10px]' : 'text-[11.5px]';
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-tight ring-1 ${tone} ${fontSize} ${className}`}
    >
      {initialsOf(name)}
    </span>
  );
};
