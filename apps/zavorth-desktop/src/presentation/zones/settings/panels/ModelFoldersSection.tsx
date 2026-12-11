import React, { useMemo, useState } from 'react';
import { atom } from 'nanostores';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconFolder,
  IconFolderPlus,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $availableModels,
  $providersList,
  type ModelOption,
} from '../../../../core/providers/ProvidersBus';
import { ProviderIcon } from '../../composer/ProviderIcons';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export interface ModelFolder {
  readonly id: string;
  readonly name: string;
  readonly modelIds: readonly string[];
}

const STORAGE_KEY = 'zavorth.providers.model_folders';

export function loadModelFolders(): readonly ModelFolder[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ModelFolder =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ModelFolder).id === 'string' &&
        typeof (item as ModelFolder).name === 'string' &&
        Array.isArray((item as ModelFolder).modelIds),
    );
  } catch {
    return [];
  }
}

export function saveModelFolders(folders: readonly ModelFolder[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(folders));
  } catch (error) { rendererLogger.debug('Ignore storage quota errors safely.', error); }
}

export const $modelFoldersStore = atom<readonly ModelFolder[]>(loadModelFolders());

export function addFolderToList(folders: readonly ModelFolder[], name: string): readonly ModelFolder[] {
  const clean = name.trim();
  if (!clean) return folders;
  if (folders.some((f) => f.name.toLowerCase() === clean.toLowerCase())) return folders;
  return [
    ...folders,
    {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      modelIds: [],
    },
  ];
}

export function addModelToFolderList(
  folders: readonly ModelFolder[],
  folderId: string,
  modelId: string,
): readonly ModelFolder[] {
  const clean = modelId.trim();
  if (!clean) return folders;
  return folders.map((folder) => {
    if (folder.id !== folderId) return folder;
    if (folder.modelIds.includes(clean)) return folder;
    return { ...folder, modelIds: [...folder.modelIds, clean] };
  });
}

export function removeModelFromFolderList(
  folders: readonly ModelFolder[],
  folderId: string,
  modelId: string,
): readonly ModelFolder[] {
  return folders.map((folder) =>
    folder.id === folderId
      ? { ...folder, modelIds: folder.modelIds.filter((id) => id !== modelId) }
      : folder,
  );
}

/**
 * Groups available models from connected/enabled providers for visual selection.
 */
export function groupConnectedModelsByProvider(
  availableModels: readonly ModelOption[],
  enabledProviderIds?: ReadonlySet<string>,
): ReadonlyArray<{ readonly providerId: string; readonly providerName: string; readonly models: readonly ModelOption[] }> {
  const groups = new Map<string, { providerId: string; providerName: string; models: ModelOption[] }>();

  for (const model of availableModels) {
    if (model.id.toLowerCase() === 'auto') continue;
    const pid = (model.providerId || model.provider).toLowerCase();
    if (enabledProviderIds && enabledProviderIds.size > 0 && !enabledProviderIds.has(pid)) {
      continue;
    }
    const existing = groups.get(pid);
    if (existing) {
      if (!existing.models.some((m) => m.id === model.id)) {
        existing.models.push(model);
      }
    } else {
      groups.set(pid, {
        providerId: pid,
        providerName: model.provider,
        models: [model],
      });
    }
  }

  return [...groups.values()];
}

export const ModelFoldersSection: React.FC = () => {
  const t = useTranslator();
  const folders = useStore($modelFoldersStore);
  const availableModels = useStore($availableModels);
  const providers = useStore($providersList);
  const [newFolderName, setNewFolderName] = useState('');
  const [pickerFolderId, setPickerFolderId] = useState<string | null>(null);

  const commitFolders = (next: readonly ModelFolder[]) => {
    $modelFoldersStore.set(next);
    saveModelFolders(next);
  };

  const connectedProviderGroups = useMemo(() => {
    const enabledSet = new Set(
      providers.filter((p) => p.enabled).map((p) => p.id.toLowerCase()),
    );
    const connected = groupConnectedModelsByProvider(
      availableModels,
      enabledSet.size > 0 ? enabledSet : undefined,
    );
    return connected.length > 0 ? connected : groupConnectedModelsByProvider(availableModels);
  }, [availableModels, providers]);

  const modelLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of availableModels) {
      if (!map.has(m.id)) map.set(m.id, m.name);
    }
    return map;
  }, [availableModels]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const next = addFolderToList(folders, newFolderName);
    commitFolders(next);
    setNewFolderName('');
    const created = next[next.length - 1];
    if (created) setPickerFolderId(created.id);
  };

  return (
    <div className="space-y-4 pt-2" data-testid="model-folders-section">
      <p className="text-[12px] text-zv-muted leading-relaxed">
        {t('providers.folders.subtitle')}
      </p>

      <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
        <input
          type="text"
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          placeholder={t('providers.folders.newNamePlaceholder')}
          data-testid="model-folder-name-input"
          className="flex-1 bg-zv-surface border border-zv-line focus:border-zv-primary/40 rounded-xl px-3 py-1.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
        />
        <button
          type="submit"
          data-testid="model-folder-create-btn"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shrink-0"
        >
          <IconFolderPlus size={14} />
          <span>{t('providers.folders.createFolder')}</span>
        </button>
      </form>

      {folders.length === 0 ? (
        <div
          data-testid="model-folders-empty"
          className="rounded-2xl border border-zv-line/60 bg-zv-surface/50 px-4 py-6 text-center text-xs text-zv-muted"
        >
          {t('providers.folders.empty')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {folders.map((folder) => {
            const isPickerOpen = pickerFolderId === folder.id;
            return (
              <div
                key={folder.id}
                data-testid={`model-folder-card-${folder.id}`}
                className="rounded-2xl border border-zv-line/70 bg-zv-surface/70 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <IconFolder size={15} className="text-zv-accent shrink-0" />
                    <span className="text-[13px] font-medium text-zv-primary truncate">
                      {folder.name}
                    </span>
                    <span className="rounded-full bg-zv-raised px-2 py-0.5 text-[10.5px] font-mono text-zv-muted">
                      {folder.modelIds.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid={`model-folder-pick-btn-${folder.id}`}
                      onClick={() => setPickerFolderId(isPickerOpen ? null : folder.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line/70 text-[11px] font-medium text-zv-primary transition-colors cursor-pointer"
                    >
                      {isPickerOpen ? (
                        <>
                          <IconChevronUp size={12} />
                          <span>{t('providers.folders.donePicking')}</span>
                        </>
                      ) : (
                        <>
                          <IconPlus size={12} />
                          <span>{t('providers.folders.pickModels')}</span>
                          <IconChevronDown size={11} className="opacity-70" />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => commitFolders(folders.filter((f) => f.id !== folder.id))}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                      title={t('providers.folders.deleteFolder')}
                      aria-label={t('providers.folders.deleteFolder')}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                </div>

                {folder.modelIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {folder.modelIds.map((modelId) => (
                      <span
                        key={modelId}
                        className="inline-flex items-center gap-1.5 rounded-full border border-zv-accent/40 bg-zv-accent-soft/50 px-2.5 py-0.5 text-[11px] text-zv-primary"
                      >
                        <span>{modelLabelById.get(modelId) ?? modelId}</span>
                        <button
                          type="button"
                          onClick={() =>
                            commitFolders(removeModelFromFolderList(folders, folder.id, modelId))
                          }
                          className="text-zv-muted hover:text-zv-danger cursor-pointer"
                          aria-label={modelId}
                        >
                          <IconX size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {isPickerOpen && (
                  <div
                    data-testid={`model-folder-picker-${folder.id}`}
                    className="rounded-xl border border-zv-line/60 bg-zv-canvas/60 p-3 space-y-2.5 max-h-[240px] overflow-y-auto custom-scrollbar"
                  >
                    {connectedProviderGroups.length === 0 ? (
                      <div className="text-[11.5px] text-zv-muted text-center py-3">
                        {t('providers.folders.noConnectedModels')}
                      </div>
                    ) : (
                      connectedProviderGroups.map((group) => (
                        <div key={group.providerId} className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-muted">
                            <ProviderIcon
                              providerId={group.providerId}
                              providerName={group.providerName}
                              size={12}
                            />
                            <span>{group.providerName}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {group.models.map((m) => {
                              const isAdded = folder.modelIds.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() =>
                                    commitFolders(
                                      isAdded
                                        ? removeModelFromFolderList(folders, folder.id, m.id)
                                        : addModelToFolderList(folders, folder.id, m.id),
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                                    isAdded
                                      ? 'border-zv-accent/60 bg-zv-accent-soft/50 text-zv-primary font-medium'
                                      : 'border-zv-line/60 bg-zv-surface/80 text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                                  }`}
                                >
                                  {isAdded ? <IconCheck size={11} /> : <IconPlus size={11} />}
                                  <span>{m.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
