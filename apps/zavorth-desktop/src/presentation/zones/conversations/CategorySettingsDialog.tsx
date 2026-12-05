import React, { useState } from 'react';
import { IconTrash, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type {
  ChannelVisibility,
  ConversationCategory,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
} from '@zavorth/gateway-client-core';
import {
  CUSTOM_COLOR_SWATCHES,
  ICON_CATALOG,
  IconColorPickerTrigger,
  renderCatalogGlyph,
} from './IconColorPickerPopover';
import { PermissionOverrideEditor } from './PermissionOverrideEditor';

export { CUSTOM_COLOR_SWATCHES, IconColorPickerTrigger };
export const CUSTOM_ICON_KEYS = ICON_CATALOG.map((entry) => entry.key);
export const renderCustomGlyph = renderCatalogGlyph;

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
  readonly onLoadPermissions?: (scopeType: PermissionScopeType, scopeId: string) => Promise<readonly PermissionOverride[]>;
  readonly onSavePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
    readonly allow: readonly PermissionFlag[];
    readonly deny: readonly PermissionFlag[];
  }) => Promise<void>;
  readonly onDeletePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
  }) => Promise<void>;
  readonly onClose: () => void;
}

export const CategorySettingsDialog: React.FC<CategorySettingsDialogProps> = ({
  category,
  onSave,
  onDelete,
  onLoadPermissions,
  onSavePermission,
  onDeletePermission,
  onClose,
}) => {
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const [activeTab, setActiveTab] = useState<'general' | 'permissions'>('general');
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState<string | null>(category?.icon ?? null);
  const [color, setColor] = useState<string | null>(category?.color ?? null);
  const [defaultVisibility, setDefaultVisibility] = useState<'public' | 'private' | 'role_restricted'>(
    category?.defaultVisibility === 'private' || category?.defaultVisibility === 'role_restricted'
      ? category.defaultVisibility
      : 'public',
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const isEditing = category !== null;
  const canEditPermissions = Boolean(isEditing && onLoadPermissions && onSavePermission);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[3px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[420px] rounded-2xl border border-zv-line bg-zv-canvas p-5 text-zv-primary shadow-[0_24px_60px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-150">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-semibold tracking-tight text-zv-primary">
              {isEditing
                ? isPt
                  ? 'Configurar categoria'
                  : 'Category settings'
                : isPt
                  ? 'Nova categoria'
                  : 'New category'}
            </h3>
            <p className="mt-0.5 text-[12px] text-zv-muted">
              {isPt
                ? 'Clique no ícone para escolher entre 53 opções e cor.'
                : 'Click the icon badge to pick from 53 icons and custom color.'}
            </p>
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

        {canEditPermissions ? (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1">
            <button
              type="button"
              onClick={() => setActiveTab('general')}
              className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'general'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-secondary hover:text-zv-primary'
              }`}
            >
              {isPt ? 'Geral' : 'General'}
            </button>
            <button
              type="button"
              data-testid="category-permissions-tab"
              onClick={() => setActiveTab('permissions')}
              className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                activeTab === 'permissions'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-secondary hover:text-zv-primary'
              }`}
            >
              {isPt ? 'Permissões' : 'Permissions'}
            </button>
          </div>
        ) : null}

        {activeTab === 'permissions' && isEditing && onLoadPermissions && onSavePermission ? (
          <div className="space-y-4">
            <PermissionOverrideEditor
              scopeType="category"
              scopeId={category.id}
              loadOverrides={onLoadPermissions}
              onSaveOverride={onSavePermission}
              onDeleteOverride={onDeletePermission}
            />
            <div className="flex justify-end border-t border-zv-line/70 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas hover:opacity-90"
              >
                {isPt ? 'Concluir' : 'Done'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)}>
            <div className="space-y-4">
              <div>
                <label htmlFor="zv-category-name" className="mb-1.5 block text-xs font-medium text-zv-secondary">
                  {isPt ? 'Ícone e nome' : 'Icon & name'}
                </label>
                <div className="flex items-center gap-2">
                  <IconColorPickerTrigger
                    icon={icon}
                    color={color}
                    fallback="folder"
                    onChangeIcon={setIcon}
                    onChangeColor={setColor}
                    testId="category-icon-picker-trigger"
                  />
                  <input
                    id="zv-category-name"
                    data-testid="category-name-input"
                    type="text"
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isPt ? 'Ex.: Engenharia, Mídias, Produto...' : 'e.g. Engineering, Media, Product...'}
                    className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-[13.5px] text-zv-primary placeholder:text-zv-muted transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zv-secondary">
                  {isPt ? 'Visibilidade padrão para novas salas' : 'Default visibility for new channels'}
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1">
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
        )}
      </div>
    </div>
  );
};
