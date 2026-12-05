import React, { useState } from 'react';
import {
  IconBook,
  IconBriefcase,
  IconCode,
  IconCpu,
  IconFolder,
  IconHash,
  IconLayoutGrid,
  IconListDetails,
  IconMessage,
  IconPalette,
  IconPhoto,
  IconRocket,
  IconShield,
  IconSparkles,
  IconSpeakerphone,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { ChannelVisibility, ConversationCategory } from '@zavorth/gateway-client-core';

export const CUSTOM_ICON_KEYS = [
  'folder',
  'hash',
  'code',
  'photo',
  'sparkles',
  'speakerphone',
  'book',
  'rocket',
  'shield',
  'cpu',
  'palette',
  'briefcase',
] as const;

export type CustomIconKey = (typeof CUSTOM_ICON_KEYS)[number];

export const CUSTOM_COLOR_SWATCHES = [
  { id: 'default', value: null, label: 'Default' },
  { id: 'indigo', value: '#6366f1', label: 'Indigo' },
  { id: 'emerald', value: '#10b981', label: 'Emerald' },
  { id: 'amber', value: '#f59e0b', label: 'Amber' },
  { id: 'rose', value: '#f43f5e', label: 'Rose' },
  { id: 'violet', value: '#8b5cf6', label: 'Violet' },
  { id: 'cyan', value: '#06b6d4', label: 'Cyan' },
  { id: 'orange', value: '#f97316', label: 'Orange' },
] as const;

export function renderCustomGlyph(
  icon: string | null | undefined,
  size = 13,
  color?: string | null,
  fallback: 'folder' | 'hash' = 'hash',
): React.ReactNode {
  const key = icon || fallback;
  const style = color ? { color } : undefined;
  const props = { size, stroke: 1.75, style, 'aria-hidden': true as const, className: 'shrink-0' };
  switch (key) {
    case 'folder':
      return <IconFolder {...props} />;
    case 'code':
      return <IconCode {...props} />;
    case 'photo':
      return <IconPhoto {...props} />;
    case 'sparkles':
      return <IconSparkles {...props} />;
    case 'speakerphone':
      return <IconSpeakerphone {...props} />;
    case 'book':
      return <IconBook {...props} />;
    case 'rocket':
      return <IconRocket {...props} />;
    case 'shield':
      return <IconShield {...props} />;
    case 'cpu':
      return <IconCpu {...props} />;
    case 'palette':
      return <IconPalette {...props} />;
    case 'briefcase':
      return <IconBriefcase {...props} />;
    case 'gallery':
      return <IconLayoutGrid {...props} />;
    case 'topics':
      return <IconListDetails {...props} />;
    case 'stream':
      return <IconMessage {...props} />;
    case 'hash':
    default:
      return <IconHash {...props} />;
  }
}

export interface SaveCategoryInput {
  readonly name: string;
  readonly icon: string | null;
  readonly color: string | null;
  readonly defaultVisibility: ChannelVisibility;
}

export interface CategorySettingsDialogProps {
  readonly category: ConversationCategory | null;
  readonly onSave: (input: SaveCategoryInput) => Promise<void> | void;
  readonly onDelete?: (categoryId: string) => Promise<void> | void;
  readonly onClose: () => void;
}

export const CategorySettingsDialog: React.FC<CategorySettingsDialogProps> = ({
  category,
  onSave,
  onDelete,
  onClose,
}) => {
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState<string | null>(category?.icon ?? 'folder');
  const [color, setColor] = useState<string | null>(category?.color ?? null);
  const [defaultVisibility, setDefaultVisibility] = useState<'public' | 'private' | 'role_restricted'>(
    category?.defaultVisibility === 'private' || category?.defaultVisibility === 'role_restricted'
      ? category.defaultVisibility
      : 'public',
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const isEditing = category !== null;

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onSave({
        name: trimmed,
        icon,
        color,
        defaultVisibility,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (): Promise<void> => {
    if (!category || !onDelete || busy) return;
    setBusy(true);
    try {
      await onDelete(category.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? category.name : isPt ? 'Nova categoria' : 'New category'}
      data-testid="category-settings-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-[440px] rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-[0_20px_50px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zv-line bg-zv-surface text-zv-secondary"
              style={color ? { borderColor: `${color}45`, backgroundColor: `${color}14` } : undefined}
            >
              {renderCustomGlyph(icon, 16, color, 'folder')}
            </span>
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight text-zv-primary">
                {isEditing
                  ? isPt
                    ? 'Configurar categoria'
                    : 'Category settings'
                  : isPt
                    ? 'Nova categoria'
                    : 'New category'}
              </h3>
              <p className="text-[11px] text-zv-muted">
                {isPt
                  ? 'Agrupe salas livremente com ícone, cor e acesso padrão.'
                  : 'Group channels freely with custom icon, color, and default access.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={uiT('action.cancel')}
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconX size={15} stroke={1.8} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="zv-category-name" className="mb-1.5 block text-xs font-medium text-zv-secondary">
              {isPt ? 'Nome da categoria' : 'Category name'}
            </label>
            <input
              id="zv-category-name"
              data-testid="category-name-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isPt ? 'Ex.: Engenharia, Mídias, Produto...' : 'e.g. Engineering, Media, Product...'}
              className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 text-[13.5px] text-zv-primary placeholder:text-zv-muted transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-zv-secondary">
              {isPt ? 'Ícone' : 'Icon'}
            </div>
            <div className="grid grid-cols-6 gap-1.5 rounded-xl border border-zv-line bg-zv-surface p-1.5">
              {CUSTOM_ICON_KEYS.map((key) => {
                const selected = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    aria-pressed={selected}
                    onClick={() => setIcon(key)}
                    className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
                      selected
                        ? 'bg-zv-primary text-zv-canvas shadow-xs'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    {renderCustomGlyph(key, 15, selected ? undefined : color)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-zv-secondary">
              {isPt ? 'Cor de destaque' : 'Accent color'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {CUSTOM_COLOR_SWATCHES.map((swatch) => {
                const selected = color === swatch.value;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={selected}
                    onClick={() => setColor(swatch.value)}
                    className={`flex h-6 w-6 items-center justify-center rounded-full border transition-transform hover:scale-105 ${
                      selected ? 'ring-2 ring-zv-primary ring-offset-2 ring-offset-zv-canvas' : 'border-zv-line'
                    }`}
                    style={{
                      backgroundColor: swatch.value ?? 'var(--zv-surface)',
                    }}
                  >
                    {swatch.value === null ? (
                      <span className="h-2 w-2 rounded-full bg-zv-muted/60" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-zv-secondary">
              {isPt ? 'Visibilidade padrão para novas salas' : 'Default visibility for new channels'}
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zv-line bg-zv-surface p-1">
              {(['public', 'private', 'role_restricted'] as const).map((vis) => {
                const selected = defaultVisibility === vis;
                const label =
                  vis === 'public'
                    ? isPt
                      ? 'Público'
                      : 'Public'
                    : vis === 'private'
                      ? isPt
                        ? 'Privado'
                        : 'Private'
                      : isPt
                        ? 'Por papel'
                        : 'Role';
                return (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setDefaultVisibility(vis)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-zv-primary text-zv-canvas shadow-xs'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-zv-line/70 pt-4">
          {isEditing && onDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  data-testid="category-confirm-delete"
                  onClick={() => void handleDelete()}
                  className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {isPt ? 'Confirmar exclusão' : 'Confirm delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg px-2 py-1.5 text-xs text-zv-muted hover:bg-zv-hover"
                >
                  {uiT('action.cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="category-delete-button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-500 transition-colors hover:bg-red-500/10"
              >
                <IconTrash size={13.5} stroke={1.7} />
                <span>{isPt ? 'Excluir' : 'Delete'}</span>
              </button>
            )
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
            >
              {uiT('action.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              data-testid="category-save-submit"
              className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {isEditing ? uiT('action.save') : uiT('action.add')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
