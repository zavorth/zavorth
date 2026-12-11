import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconBrain,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCoins,
  IconCpu,
  IconDeviceDesktop,
  IconFileText,
  IconFolder,
  IconFolders,
  IconMessagePlus,
  IconPalette,
  IconPlugConnected,
  IconPlus,
  IconPuzzle,
  IconSettings,
  IconShieldLock,
  IconSparkles,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  ProceduralAvatar,
  useTranslator,
  type AvatarShapeId,
  type BotPermissionMode,
  type BotReasoningEffort,
  type BotSummary,
  type MessageKey,
} from '@zavorth/ui';
import {
  botsStore,
  closeBotInspector,
  deleteBot,
  inspectedBotIdStore,
  saveBot,
  spawnBotSession,
} from '@/core/session/SessionBus';
import { $allAvailableModels, type ModelOption } from '@/core/providers/ProvidersBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

type InspectorPage =
  | 'root'
  | 'backup-model'
  | 'instructions'
  | 'memories'
  | 'tools'
  | 'permissions'
  | 'folders'
  | 'advanced';

const WIDTH_STORAGE_KEY = 'zavorth.agentInspector.width';
const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 320;
const MAX_WIDTH = 520;

const REASONING_OPTIONS: readonly { readonly id: BotReasoningEffort; readonly labelKey: MessageKey }[] = [
  { id: 'low', labelKey: 'bots.inspector.reasoning.low' },
  { id: 'medium', labelKey: 'bots.inspector.reasoning.medium' },
  { id: 'high', labelKey: 'bots.inspector.reasoning.high' },
  { id: 'max', labelKey: 'bots.inspector.reasoning.max' },
];

const PERMISSION_OPTIONS: readonly {
  readonly id: BotPermissionMode;
  readonly labelKey: MessageKey;
  readonly descKey: MessageKey;
}[] = [
  {
    id: 'workspace',
    labelKey: 'bots.inspector.perm.workspace',
    descKey: 'bots.inspector.perm.workspaceDesc',
  },
  {
    id: 'ask',
    labelKey: 'bots.inspector.perm.ask',
    descKey: 'bots.inspector.perm.askDesc',
  },
  {
    id: 'full',
    labelKey: 'bots.inspector.perm.full',
    descKey: 'bots.inspector.perm.fullDesc',
  },
];

function loadDrawerWidth(): number {
  if (typeof window === 'undefined') return DEFAULT_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_WIDTH && raw <= MAX_WIDTH) {
      return raw;
    }
  } catch (error) { rendererLogger.debug('Ignore storage read errors in restricted environments.', error); }
  return DEFAULT_WIDTH;
}

interface NavRowProps {
  readonly icon: React.ReactNode;
  readonly label: string;
  readonly value?: string;
  readonly badge?: string;
  readonly onClick: () => void;
  readonly testId?: string;
}

const InspectorNavRow: React.FC<NavRowProps> = ({
  icon,
  label,
  value,
  badge,
  onClick,
  testId,
}) => (
  <button
    type="button"
    data-testid={testId}
    onClick={onClick}
    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-zv-hover/70 cursor-pointer"
  >
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="shrink-0 text-zv-muted">{icon}</span>
      <span className="truncate text-[13px] font-medium text-zv-primary">{label}</span>
    </div>
    <div className="flex items-center gap-1.5 shrink-0 max-w-[48%]">
      {badge && (
        <span className="rounded-full bg-zv-accent-soft px-2 py-0.5 text-[10px] font-semibold text-zv-accent">
          {badge}
        </span>
      )}
      {value && (
        <span className="truncate text-[12px] text-zv-muted">{value}</span>
      )}
      <IconChevronRight size={14} stroke={1.7} className="shrink-0 text-zv-muted" />
    </div>
  </button>
);

export const AgentInspectorDrawer: React.FC = () => {
  const t = useTranslator();
  const inspectedBotId = useStore(inspectedBotIdStore);
  const bots = useStore(botsStore);
  const availableModels = useStore($allAvailableModels);

  const bot = useMemo(
    () => (inspectedBotId ? bots.find((entry) => entry.id === inspectedBotId) ?? null : null),
    [bots, inspectedBotId],
  );

  const [page, setPage] = useState<InspectorPage>('root');
  const [width, setWidth] = useState<number>(loadDrawerWidth);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPage('root');
    setAvatarPickerOpen(false);
    setConfirmDelete(false);
    setNewFolderDraft('');
  }, [inspectedBotId]);

  useEffect(() => {
    if (inspectedBotId && !bot) {
      closeBotInspector();
    }
  }, [inspectedBotId, bot]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const uniqueModels = useMemo(() => {
    const seen = new Set<string>();
    const list: ModelOption[] = [];
    for (const model of availableModels) {
      if (seen.has(model.id)) continue;
      seen.add(model.id);
      list.push(model);
    }
    return list;
  }, [availableModels]);

  if (!bot) return null;

  const commitPatch = (patch: Partial<BotSummary>): void => {
    const latest = botsStore.get().find((entry) => entry.id === bot.id) ?? bot;
    saveBot({ ...latest, ...patch });
    setSavedPulse(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setSavedPulse(false);
      savedTimerRef.current = null;
    }, 1200);
  };

  const handleResizeMouseDown = (event: React.MouseEvent): void => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    let latestWidth = width;
    const maxViewportWidth =
      typeof window !== 'undefined' ? Math.max(MIN_WIDTH, window.innerWidth - 320) : MAX_WIDTH;
    const maxAllowed = Math.min(MAX_WIDTH, maxViewportWidth);

    const onMouseMove = (moveEvent: MouseEvent): void => {
      const delta = startX - moveEvent.clientX;
      const next = Math.min(Math.max(startWidth + delta, MIN_WIDTH), maxAllowed);
      latestWidth = next;
      setWidth(next);
    };

    const onMouseUp = (): void => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      try {
        window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidth));
      } catch (error) { rendererLogger.debug('Ignore storage errors.', error); }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const permissionLabel = (mode: BotPermissionMode | undefined): string => {
    switch (mode ?? 'ask') {
      case 'workspace':
        return t('bots.inspector.perm.workspace');
      case 'full':
        return t('bots.inspector.perm.full');
      default:
        return t('bots.inspector.perm.ask');
    }
  };

  const subPageTitle = (): string => {
    switch (page) {
      case 'backup-model':
        return t('bots.inspector.backupModel');
      case 'instructions':
        return t('bots.inspector.instructions');
      case 'memories':
        return t('bots.inspector.memories');
      case 'tools':
        return t('bots.inspector.skills');
      case 'permissions':
        return t('bots.inspector.permissions');
      case 'folders':
        return t('bots.inspector.folders');
      case 'advanced':
        return t('bots.inspector.advanced');
      default:
        return t('bots.inspector.title');
    }
  };

  const activeFolders = bot.allowedFolders ?? [];

  const handleAddFolder = (): void => {
    const clean = newFolderDraft.trim();
    if (!clean) return;
    if (!activeFolders.includes(clean)) {
      commitPatch({ allowedFolders: [...activeFolders, clean] });
    }
    setNewFolderDraft('');
  };

  return (
    <aside
      data-testid="agent-inspector-drawer"
      aria-label={t('bots.inspector.title')}
      style={{ width }}
      className="relative flex h-full shrink-0 flex-col border-l border-zv-line bg-zv-canvas text-zv-primary shadow-xl select-none z-20"
    >
      {/* Left Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={Math.round(width)}
        onMouseDown={handleResizeMouseDown}
        data-testid="agent-inspector-resize-handle"
        className="group absolute inset-y-0 -left-1 w-2 cursor-col-resize z-30 flex items-center justify-center"
      >
        <div className="h-full w-px bg-transparent group-hover:w-[2px] group-hover:bg-zv-accent/60 transition-all" />
      </div>

      {/* Top Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-zv-line px-3.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {page !== 'root' && (
            <button
              type="button"
              data-testid="agent-inspector-back"
              onClick={() => setPage('root')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              aria-label={t('action.back')}
            >
              <IconChevronLeft size={16} stroke={1.8} />
            </button>
          )}
          <h2 className="m-0 truncate text-[13.5px] font-semibold tracking-tight text-zv-primary">
            {subPageTitle()}
          </h2>
          {savedPulse && (
            <span
              data-testid="agent-inspector-saved-pill"
              className="inline-flex items-center gap-1 rounded-full bg-zv-success-soft px-2 py-0.5 text-[10.5px] font-medium text-zv-success"
            >
              <IconCheck size={11} stroke={2.2} />
              <span>{t('bots.inspector.saved')}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          data-testid="agent-inspector-close"
          onClick={closeBotInspector}
          aria-label={t('bots.inspector.close')}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          <IconX size={15} stroke={1.8} />
        </button>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 scrollbar-thin">
        {page === 'root' && (
          <>
            {/* Identity Block */}
            <section className="space-y-3">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  data-testid="agent-inspector-avatar-btn"
                  onClick={() => setAvatarPickerOpen((prev) => !prev)}
                  title={t('bots.inspector.avatarPicker')}
                  className="relative group shrink-0 rounded-2xl p-1 transition-transform hover:scale-105 cursor-pointer"
                >
                  <ProceduralAvatar
                    name={bot.name}
                    shape={bot.shape}
                    color={bot.color}
                    size={54}
                    interactive
                  />
                  <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-zv-line bg-zv-canvas text-zv-secondary shadow-xs group-hover:text-zv-primary">
                    <IconPalette size={11} stroke={1.8} />
                  </span>
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    type="text"
                    aria-label={t('bots.inspector.nameLabel')}
                    data-testid="agent-inspector-name-input"
                    value={bot.name}
                    onChange={(e) => commitPatch({ name: e.target.value })}
                    className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[15px] font-semibold text-zv-primary outline-none hover:border-zv-line/70 focus:border-zv-accent focus:bg-zv-surface transition-colors"
                  />
                  <input
                    type="text"
                    aria-label={t('bots.inspector.roleLabel')}
                    data-testid="agent-inspector-role-input"
                    value={bot.role}
                    onChange={(e) => commitPatch({ role: e.target.value })}
                    placeholder={t('bots.studio.defaultRole')}
                    className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-zv-muted outline-none hover:border-zv-line/70 focus:border-zv-accent focus:bg-zv-surface focus:text-zv-primary transition-colors"
                  />
                </div>
              </div>

              {avatarPickerOpen && (
                <div
                  data-testid="agent-inspector-avatar-popover"
                  className="rounded-2xl border border-zv-line bg-zv-surface/80 p-3 space-y-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zv-muted">
                      {t('bots.avatar.shapeLabel')}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {AVATAR_SHAPE_IDS.map((shapeId: AvatarShapeId) => {
                        const active = bot.shape === shapeId;
                        return (
                          <button
                            key={shapeId}
                            type="button"
                            data-testid={`agent-inspector-shape-${shapeId}`}
                            onClick={() => commitPatch({ shape: shapeId })}
                            className={`flex items-center justify-center rounded-xl border p-1.5 transition-all cursor-pointer ${
                              active
                                ? 'border-zv-accent bg-zv-accent-soft/50 ring-1 ring-zv-accent/30'
                                : 'border-zv-line/60 bg-zv-canvas hover:border-zv-line'
                            }`}
                          >
                            <ProceduralAvatar
                              name={bot.name}
                              shape={shapeId}
                              color={bot.color}
                              size={26}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-zv-muted">
                      {t('bots.avatar.colorLabel')}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {AVATAR_PALETTE.map((swatch) => {
                        const active = bot.color === swatch.hex;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            data-testid={`agent-inspector-color-${swatch.id}`}
                            aria-label={swatch.id}
                            onClick={() => commitPatch({ color: swatch.hex })}
                            className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer ${
                              active ? 'border-zv-primary scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <textarea
                aria-label={t('bots.inspector.purposeLabel')}
                data-testid="agent-inspector-purpose-input"
                rows={2}
                value={bot.mandate ?? ''}
                onChange={(e) => commitPatch({ mandate: e.target.value })}
                placeholder={t('bots.creator.purposePlaceholder')}
                className="w-full resize-none rounded-xl border border-zv-line/70 bg-zv-surface/55 px-3 py-2 text-xs leading-relaxed text-zv-secondary placeholder:text-zv-muted outline-none focus:border-zv-accent focus:bg-zv-canvas focus:text-zv-primary transition-colors"
              />
            </section>

            {/* Group: Brain */}
            <section className="space-y-1.5">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('bots.inspector.section.brain')}
              </div>
              <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 divide-y divide-zv-line/50 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 shrink-0">
                    <IconBrain size={15} stroke={1.6} className="text-zv-muted" />
                    <span className="text-[13px] font-medium text-zv-primary">
                      {t('bots.inspector.model')}
                    </span>
                  </div>
                  <select
                    aria-label={t('bots.inspector.model')}
                    data-testid="agent-inspector-model-select"
                    value={bot.modelPreference ?? 'auto'}
                    onChange={(e) =>
                      commitPatch({
                        modelPreference: e.target.value === 'auto' ? undefined : e.target.value,
                      })
                    }
                    className="max-w-[175px] truncate rounded-lg border border-zv-line bg-zv-canvas px-2 py-1 text-xs text-zv-primary outline-none focus:border-zv-accent"
                  >
                    <option value="auto">{t('bots.creator.modelAuto')}</option>
                    {uniqueModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.name}
                      </option>
                    ))}
                    {bot.modelPreference &&
                      !uniqueModels.some((m) => m.id === bot.modelPreference) && (
                        <option value={bot.modelPreference}>{bot.modelPreference}</option>
                      )}
                  </select>
                </div>

                <InspectorNavRow
                  icon={<IconCpu size={15} stroke={1.6} />}
                  label={t('bots.inspector.backupModel')}
                  value={bot.fallbackModelPreference || t('bots.inspector.backupModelNone')}
                  onClick={() => setPage('backup-model')}
                  testId="agent-inspector-row-backup-model"
                />

                <div className="px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <IconSparkles size={15} stroke={1.6} className="text-zv-muted" />
                    <span className="text-[13px] font-medium text-zv-primary">
                      {t('bots.inspector.reasoning')}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-xl bg-zv-sunken/80 p-0.5">
                    {REASONING_OPTIONS.map((opt) => {
                      const active = (bot.reasoningEffort ?? 'medium') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`agent-inspector-effort-${opt.id}`}
                          onClick={() => commitPatch({ reasoningEffort: opt.id })}
                          className={`rounded-lg py-1 text-[11px] font-medium transition-all cursor-pointer ${
                            active
                              ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                              : 'text-zv-muted hover:text-zv-primary'
                          }`}
                        >
                          {t(opt.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Group: Knows */}
            <section className="space-y-1.5">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('bots.inspector.section.knows')}
              </div>
              <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 divide-y divide-zv-line/50 overflow-hidden">
                <InspectorNavRow
                  icon={<IconFileText size={15} stroke={1.6} />}
                  label={t('bots.inspector.instructions')}
                  value={
                    bot.agentsMd && bot.agentsMd.trim().length > 0
                      ? `${bot.agentsMd.trim().length} ch`
                      : t('bots.inspector.instructionsEmpty')
                  }
                  onClick={() => setPage('instructions')}
                  testId="agent-inspector-row-instructions"
                />
                <InspectorNavRow
                  icon={<IconBrain size={15} stroke={1.6} />}
                  label={t('bots.inspector.memories')}
                  value={bot.agentsMd?.trim() ? t('bots.inspector.memoryConfigured') : undefined}
                  onClick={() => setPage('memories')}
                  testId="agent-inspector-row-memories"
                />
                <InspectorNavRow
                  icon={<IconPuzzle size={15} stroke={1.6} />}
                  label={t('bots.inspector.skills')}
                  value={bot.allowedTools?.length ? String(bot.allowedTools.length) : undefined}
                  onClick={() => setPage('tools')}
                  testId="agent-inspector-row-skills"
                />
                <InspectorNavRow
                  icon={<IconFolder size={15} stroke={1.6} />}
                  label={t('bots.inspector.files')}
                  onClick={() => {
                    openSurface('workspace');
                    openRightPaneTab('files');
                  }}
                  testId="agent-inspector-row-files"
                />
              </div>
            </section>

            {/* Group: Does */}
            <section className="space-y-1.5">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('bots.inspector.section.does')}
              </div>
              <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 divide-y divide-zv-line/50 overflow-hidden">
                <InspectorNavRow
                  icon={<IconDeviceDesktop size={15} stroke={1.6} className="text-zv-accent" />}
                  label={t('bots.inspector.screen')}
                  badge={t('bots.inspector.screenBadge')}
                  onClick={() => {
                    openSurface('workspace');
                    openRightPaneTab('screen');
                    closeBotInspector();
                  }}
                  testId="agent-inspector-open-screen"
                />
                <InspectorNavRow
                  icon={<IconClock size={15} stroke={1.6} />}
                  label={t('bots.inspector.routines')}
                  value={typeof bot.routinesCount === 'number' ? String(bot.routinesCount) : undefined}
                  onClick={() => {
                    closeBotInspector();
                    openSurface('scheduled');
                  }}
                  testId="agent-inspector-row-routines"
                />
                <InspectorNavRow
                  icon={<IconCoins size={15} stroke={1.6} />}
                  label={t('bots.inspector.usage')}
                  onClick={() => {
                    closeBotInspector();
                    openSurface('usage');
                  }}
                  testId="agent-inspector-row-usage"
                />
                <InspectorNavRow
                  icon={<IconPlugConnected size={15} stroke={1.6} />}
                  label={t('bots.inspector.connectors')}
                  onClick={() => {
                    closeBotInspector();
                    openSurface('marketplace');
                  }}
                  testId="agent-inspector-row-connectors"
                />
              </div>
            </section>

            {/* Group: Rules */}
            <section className="space-y-1.5">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                {t('bots.inspector.section.rules')}
              </div>
              <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 divide-y divide-zv-line/50 overflow-hidden">
                <InspectorNavRow
                  icon={<IconShieldLock size={15} stroke={1.6} />}
                  label={t('bots.inspector.permissions')}
                  value={permissionLabel(bot.permissionMode)}
                  onClick={() => setPage('permissions')}
                  testId="agent-inspector-row-permissions"
                />
                <InspectorNavRow
                  icon={<IconFolders size={15} stroke={1.6} />}
                  label={t('bots.inspector.folders')}
                  value={
                    activeFolders.length > 0
                      ? String(activeFolders.length)
                      : t('bots.inspector.foldersEmpty')
                  }
                  onClick={() => setPage('folders')}
                  testId="agent-inspector-row-folders"
                />
                <InspectorNavRow
                  icon={<IconSettings size={15} stroke={1.6} />}
                  label={t('bots.inspector.advanced')}
                  onClick={() => setPage('advanced')}
                  testId="agent-inspector-row-advanced"
                />
              </div>
            </section>
          </>
        )}

        {/* Drill-down: Backup Model */}
        {page === 'backup-model' && (
          <div data-testid="agent-inspector-page-backup-model" className="space-y-2">
            <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 divide-y divide-zv-line/50 overflow-hidden">
              <button
                type="button"
                data-testid="agent-inspector-backup-none"
                onClick={() => commitPatch({ fallbackModelPreference: undefined })}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[13px] hover:bg-zv-hover/70 cursor-pointer"
              >
                <span className="font-medium text-zv-primary">
                  {t('bots.inspector.backupModelNone')}
                </span>
                {!bot.fallbackModelPreference && (
                  <IconCheck size={15} stroke={2} className="text-zv-accent" />
                )}
              </button>
              {uniqueModels.map((model) => {
                const selected = bot.fallbackModelPreference === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    data-testid={`agent-inspector-backup-${model.id}`}
                    onClick={() => commitPatch({ fallbackModelPreference: model.id })}
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-zv-hover/70 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-zv-primary">
                        {model.name}
                      </div>
                      <div className="truncate font-mono text-[10.5px] text-zv-muted">
                        {model.provider}
                      </div>
                    </div>
                    {selected && <IconCheck size={15} stroke={2} className="shrink-0 text-zv-accent" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Drill-down: Instructions (AGENTS.md) */}
        {page === 'instructions' && (
          <div data-testid="agent-inspector-page-instructions" className="space-y-3">
            <textarea
              data-testid="agent-inspector-instructions-editor"
              rows={16}
              value={bot.agentsMd ?? ''}
              onChange={(e) => commitPatch({ agentsMd: e.target.value })}
              placeholder={t('bots.inspector.instructionsPlaceholder')}
              className="w-full rounded-2xl border border-zv-line bg-zv-surface/60 p-3.5 font-mono text-xs leading-relaxed text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent focus:bg-zv-canvas transition-colors"
            />
            <div className="flex items-center justify-between text-[11px] text-zv-muted px-1">
              <span>AGENTS.md</span>
              <span className="font-mono">{(bot.agentsMd ?? '').length} chars</span>
            </div>
          </div>
        )}

        {/* Drill-down: Memories Summary */}
        {page === 'memories' && (
          <div data-testid="agent-inspector-page-memories" className="space-y-3">
            <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-3.5 space-y-2.5">
              <div className="text-[12.5px] font-semibold text-zv-primary">
                {t('bots.inspector.memoryScopeTitle')}
              </div>
              <p className="m-0 text-xs text-zv-muted leading-relaxed">
                {bot.agentsMd?.trim()
                  ? bot.agentsMd.trim().slice(0, 220) + (bot.agentsMd.trim().length > 220 ? '...' : '')
                  : t('bots.inspector.memoryScopeEmpty')}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="rounded-full bg-zv-sunken border border-zv-line/60 px-2 py-0.5 text-[10.5px] text-zv-secondary">
                  {permissionLabel(bot.permissionMode)}
                </span>
                <span className="rounded-full bg-zv-sunken border border-zv-line/60 px-2 py-0.5 text-[10.5px] text-zv-secondary">
                  {t('bots.inspector.memoryFoldersCount', { count: activeFolders.length })}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                data-testid="agent-inspector-open-instructions-from-memories"
                onClick={() => setPage('instructions')}
                className="flex w-full items-center justify-between rounded-xl border border-zv-line bg-zv-surface/60 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <span>{t('bots.inspector.instructions')}</span>
                <IconChevronRight size={14} className="text-zv-muted" />
              </button>
              <button
                type="button"
                data-testid="agent-inspector-open-global-memory"
                onClick={() => {
                  closeBotInspector();
                  openSettings('memory');
                }}
                className="flex w-full items-center justify-between rounded-xl border border-zv-line bg-zv-surface/60 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <span>{t('bots.inspector.openGlobalMemory')}</span>
                <IconChevronRight size={14} className="text-zv-muted" />
              </button>
            </div>
          </div>
        )}

        {/* Drill-down: Tools & Skills Summary */}
        {page === 'tools' && (
          <div data-testid="agent-inspector-page-tools" className="space-y-3">
            <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-zv-primary">
                  {t('bots.inspector.toolsAllowedTitle')}
                </span>
                <span className="text-[10.5px] font-mono text-zv-muted">
                  {bot.allowedTools?.length ?? 0}
                </span>
              </div>
              {bot.allowedTools && bot.allowedTools.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {bot.allowedTools.map((tool) => (
                    <span
                      key={tool}
                      className="rounded-lg bg-zv-sunken border border-zv-line/60 px-2 py-0.5 font-mono text-[11px] text-zv-primary"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-xs text-zv-muted leading-relaxed">
                  {t('bots.inspector.toolsAllDefault')}
                </p>
              )}
              <div className="pt-1 border-t border-zv-line/50 flex items-center justify-between text-[11.5px]">
                <span className="text-zv-muted">{t('bots.inspector.computerUse')}</span>
                <span
                  className={`font-medium ${
                    bot.computerUseEnabled ? 'text-zv-success' : 'text-zv-muted'
                  }`}
                >
                  {bot.computerUseEnabled ? t('bots.inspector.enabled') : t('bots.inspector.disabled')}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-testid="agent-inspector-open-marketplace-from-tools"
              onClick={() => {
                closeBotInspector();
                openSurface('marketplace');
              }}
              className="flex w-full items-center justify-between rounded-xl border border-zv-line bg-zv-surface/60 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <span>{t('bots.inspector.browseSkillsMarketplace')}</span>
              <IconChevronRight size={14} className="text-zv-muted" />
            </button>
          </div>
        )}

        {/* Drill-down: Permissions */}
        {page === 'permissions' && (
          <div data-testid="agent-inspector-page-permissions" className="space-y-4">
            <div className="space-y-2">
              {PERMISSION_OPTIONS.map((opt) => {
                const active = (bot.permissionMode ?? 'ask') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`agent-inspector-perm-${opt.id}`}
                    onClick={() => commitPatch({ permissionMode: opt.id })}
                    className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-zv-accent bg-zv-accent-soft/30'
                        : 'border-zv-line/80 bg-zv-surface/55 hover:border-zv-line hover:bg-zv-surface'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-zv-primary">
                        {t(opt.labelKey)}
                      </div>
                      <p className="m-0 mt-0.5 text-xs leading-relaxed text-zv-muted">
                        {t(opt.descKey)}
                      </p>
                    </div>
                    {active && (
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zv-primary text-zv-canvas">
                        <IconCheck size={12} stroke={2.4} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center justify-between gap-3 rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-3.5 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-zv-primary">
                  {t('bots.inspector.computerUse')}
                </div>
                <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
                  {t('bots.inspector.computerUseDesc')}
                </p>
              </div>
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  data-testid="agent-inspector-computer-use-toggle"
                  checked={Boolean(bot.computerUseEnabled)}
                  onChange={(e) => commitPatch({ computerUseEnabled: e.target.checked })}
                  className="peer sr-only"
                />
                <span className="h-5 w-9 rounded-full border border-zv-line bg-zv-sunken transition-colors peer-checked:border-transparent peer-checked:bg-zv-primary" />
                <span className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-zv-canvas shadow-xs transition-transform peer-checked:translate-x-4" />
              </span>
            </label>
          </div>
        )}

        {/* Drill-down: Allowed Folders */}
        {page === 'folders' && (
          <div data-testid="agent-inspector-page-folders" className="space-y-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="agent-inspector-folder-input"
                value={newFolderDraft}
                onChange={(e) => setNewFolderDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFolder();
                  }
                }}
                placeholder={t('bots.inspector.foldersAddPlaceholder')}
                className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 font-mono text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent"
              />
              <button
                type="button"
                data-testid="agent-inspector-folder-add"
                onClick={handleAddFolder}
                disabled={!newFolderDraft.trim()}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-zv-primary px-3 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                <IconPlus size={14} stroke={2} />
                <span>{t('action.add')}</span>
              </button>
            </div>

            {activeFolders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zv-line bg-zv-surface/40 px-4 py-6 text-center text-xs text-zv-muted">
                {t('bots.inspector.foldersEmpty')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {activeFolders.map((folder) => (
                  <div
                    key={folder}
                    data-testid={`agent-inspector-folder-row-${folder}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/80 bg-zv-surface/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <IconFolder size={14} stroke={1.6} className="shrink-0 text-zv-muted" />
                      <span className="truncate font-mono text-xs text-zv-primary">{folder}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch({
                          allowedFolders: activeFolders.filter((entry) => entry !== folder),
                        })
                      }
                      aria-label={t('action.dismiss')}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zv-muted hover:bg-zv-danger-soft hover:text-zv-danger transition-colors cursor-pointer"
                    >
                      <IconTrash size={13} stroke={1.7} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Drill-down: Advanced */}
        {page === 'advanced' && (
          <div data-testid="agent-inspector-page-advanced" className="space-y-3">
            <button
              type="button"
              data-testid="agent-inspector-new-chat"
              onClick={() => {
                void spawnBotSession(bot.id);
                openSurface('workspace');
                closeBotInspector();
              }}
              className="flex w-full items-center gap-2.5 rounded-2xl border border-zv-line/80 bg-zv-surface/55 px-4 py-3 text-left text-[13px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconMessagePlus size={16} stroke={1.7} className="text-zv-muted" />
              <span>{t('bots.inspector.newChat')}</span>
            </button>

            <button
              type="button"
              data-testid="agent-inspector-delete-bot"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  return;
                }
                const targetId = bot.id;
                closeBotInspector();
                deleteBot(targetId);
              }}
              className={`flex w-full items-center gap-2.5 rounded-2xl border px-4 py-3 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                confirmDelete
                  ? 'border-zv-danger bg-zv-danger-soft text-zv-danger'
                  : 'border-zv-line/80 bg-zv-surface/55 text-zv-danger hover:border-zv-danger/50 hover:bg-zv-danger-soft/50'
              }`}
            >
              <IconTrash size={16} stroke={1.7} />
              <span>
                {confirmDelete
                  ? t('bots.inspector.deleteConfirm')
                  : t('bots.inspector.deleteAgent')}
              </span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
