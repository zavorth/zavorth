import React, { useState } from 'react';
import { Icon } from '../../../icons';

const MAX_FOLLOW_UP_ITEMS = 5;
const MAX_FOLLOW_UP_LABEL_CHARS = 140;
const MAX_FOLLOW_UP_PROMPT_CHARS = 600;

export interface FollowUpSuggestionItem {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
}

export interface FollowUpSuggestionsSpec {
  readonly items: readonly FollowUpSuggestionItem[];
}

export interface FollowUpChipsEmbedProps {
  readonly spec: FollowUpSuggestionsSpec;
  readonly onSelectFollowUp?: ((prompt: string) => void | Promise<void>) | undefined;
}

/**
 * Interactive contextual follow-up chips emitted by the agent via `zv-followups`.
 * Content is 100% LLM-authored in the conversation's language.
 */
export const FollowUpChipsEmbed: React.FC<FollowUpChipsEmbedProps> = ({
  spec,
  onSelectFollowUp,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleSelect = (item: FollowUpSuggestionItem): void => {
    setSelectedId(item.id);
    if (onSelectFollowUp) {
      void onSelectFollowUp(item.prompt);
    }
  };

  return (
    <div
      data-testid="chat-followup-chips"
      className="mt-2.5 flex flex-wrap items-center gap-1.5"
    >
      {spec.items.map((item) => {
        const isSelected = selectedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`chat-followup-chip-${item.id}`}
            onClick={() => handleSelect(item)}
            className={`group/chip inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] leading-snug transition-colors cursor-pointer ${
              isSelected
                ? 'border-zv-accent/70 bg-zv-accent-soft/60 text-zv-primary font-medium'
                : 'border-zv-line-subtle/80 bg-zv-raised/55 text-zv-secondary hover:border-zv-line hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <span className="max-w-[320px] truncate">{item.label}</span>
            <Icon
              name={isSelected ? 'chrome.check' : 'chrome.arrow-up-right'}
              size={12}
              className={`shrink-0 transition-transform duration-150 ${
                isSelected
                  ? 'text-zv-accent'
                  : 'text-zv-muted group-hover/chip:text-zv-primary group-hover/chip:translate-x-0.5 group-hover/chip:-translate-y-0.5'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
};

/** Parses and validates a `zv-followups` fenced JSON payload at the renderer boundary. */
export function parseFollowUpSuggestionsPayload(raw: string): FollowUpSuggestionsSpec | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  const rawItems = extractRawFollowUpItems(parsed);
  if (!rawItems) return null;

  const items: FollowUpSuggestionItem[] = [];
  const seenLabels = new Set<string>();

  for (const entry of rawItems) {
    if (items.length >= MAX_FOLLOW_UP_ITEMS) break;
    const normalized = parseFollowUpEntry(entry, items.length + 1);
    if (!normalized) continue;

    const dedupeKey = normalized.label.toLowerCase();
    if (seenLabels.has(dedupeKey)) continue;
    seenLabels.add(dedupeKey);
    items.push(normalized);
  }

  return items.length > 0 ? { items } : null;
}

function extractRawFollowUpItems(parsed: unknown): readonly unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (!isPlainObject(parsed)) return null;
  if (Array.isArray(parsed.items)) return parsed.items;
  if (Array.isArray(parsed.suggestions)) return parsed.suggestions;
  return null;
}

function parseFollowUpEntry(entry: unknown, ordinal: number): FollowUpSuggestionItem | null {
  if (typeof entry === 'string') {
    const label = sanitizeText(entry, MAX_FOLLOW_UP_LABEL_CHARS);
    if (!label) return null;
    return { id: `followup-${ordinal}`, label, prompt: label };
  }

  if (!isPlainObject(entry)) return null;

  const label = sanitizeText(entry.label, MAX_FOLLOW_UP_LABEL_CHARS);
  if (!label) return null;

  const prompt = sanitizeText(entry.prompt, MAX_FOLLOW_UP_PROMPT_CHARS) || label;
  const id = sanitizeText(entry.id, 64) || `followup-${ordinal}`;
  return { id, label, prompt };
}

function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed.length > maxLength ? collapsed.slice(0, maxLength).trim() : collapsed;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
