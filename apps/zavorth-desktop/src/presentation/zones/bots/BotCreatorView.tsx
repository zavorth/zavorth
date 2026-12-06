import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { IconDice, IconChevronDown, IconArrowLeft, IconDownload, IconAdjustmentsHorizontal } from '@tabler/icons-react';
import type { BotPermissionMode, BotReasoningEffort, BotSummary, MessageKey } from '@zavorth/ui';
import {
  ProceduralAvatar,
  AVATAR_SHAPE_IDS,
  proposeAvatarName,
  useLocale,
  useToast,
  useTranslator,
  type AvatarShapeId,
} from '@zavorth/ui';
import { $allAvailableModels, type ModelOption } from '../../../core/providers/ProvidersBus';

export interface BotCreatorViewProps {
  readonly editingBot?: BotSummary | null | undefined;
  readonly onBotCreated: (bot: BotSummary) => void;
  readonly onBotUpdated?: ((bot: BotSummary) => void) | undefined;
  readonly onNavigateBack?: (() => void) | undefined;
  readonly className?: string | undefined;
}

export interface SuggestionPreset {
  readonly id: string;
  readonly nameKey: MessageKey;
  readonly purposeKey: MessageKey;
  readonly shape: AvatarShapeId;
  readonly color: string;
  readonly model?: string | undefined;
}

const COLOR_PRESETS: readonly { id: string; hex: string; labelKey: MessageKey }[] = [
  { id: 'red', hex: '#eb423f', labelKey: 'bots.avatar.color.red' },
  { id: 'orange', hex: '#f36c21', labelKey: 'bots.avatar.color.orange' },
  { id: 'amber', hex: '#f5a623', labelKey: 'bots.avatar.color.amber' },
  { id: 'lime', hex: '#8ece34', labelKey: 'bots.avatar.color.lime' },
  { id: 'green', hex: '#34c759', labelKey: 'bots.avatar.color.green' },
  { id: 'turquoise', hex: '#30b0c7', labelKey: 'bots.avatar.color.turquoise' },
  { id: 'sky', hex: '#38bdf8', labelKey: 'bots.avatar.color.sky' },
  { id: 'blue', hex: '#007aff', labelKey: 'bots.avatar.color.blue' },
  { id: 'navy', hex: '#34479c', labelKey: 'bots.avatar.color.navy' },
  { id: 'indigo', hex: '#5d67ee', labelKey: 'bots.avatar.color.indigo' },
  { id: 'violet', hex: '#7b61ff', labelKey: 'bots.avatar.color.violet' },
  { id: 'magenta', hex: '#d946ef', labelKey: 'bots.avatar.color.magenta' },
  { id: 'pink', hex: '#f27ba5', labelKey: 'bots.avatar.color.pink' },
  { id: 'wine', hex: '#a8324e', labelKey: 'bots.avatar.color.wine' },
  { id: 'brown', hex: '#8b5e3c', labelKey: 'bots.avatar.color.brown' },
  { id: 'sand', hex: '#d6b98c', labelKey: 'bots.avatar.color.sand' },
  { id: 'grey', hex: '#a3a3a3', labelKey: 'bots.avatar.color.grey' },
];

const SUGGESTIONS: readonly SuggestionPreset[] = [
  {
    id: 'inbox-helper',
    nameKey: 'bots.creator.suggestion.inboxHelper.name',
    purposeKey: 'bots.creator.suggestion.inboxHelper.purpose',
    shape: 'squircle',
    color: '#d946ef',
  },
  {
    id: 'trip-planner',
    nameKey: 'bots.creator.suggestion.tripPlanner.name',
    purposeKey: 'bots.creator.suggestion.tripPlanner.purpose',
    shape: 'teardrop',
    color: '#007aff',
  },
  {
    id: 'personal-organizer',
    nameKey: 'bots.creator.suggestion.personalOrganizer.name',
    purposeKey: 'bots.creator.suggestion.personalOrganizer.purpose',
    shape: 'hexagon',
    color: '#f5a623',
  },
  {
    id: 'shopping-scout',
    nameKey: 'bots.creator.suggestion.shoppingScout.name',
    purposeKey: 'bots.creator.suggestion.shoppingScout.purpose',
    shape: 'squircle',
    color: '#34c759',
  },
  {
    id: 'code-engineer',
    nameKey: 'bots.creator.suggestion.codeEngineer.name',
    purposeKey: 'bots.creator.suggestion.codeEngineer.purpose',
    shape: 'hexagon',
    color: '#5d67ee',
  },
  {
    id: 'researcher',
    nameKey: 'bots.creator.suggestion.researcher.name',
    purposeKey: 'bots.creator.suggestion.researcher.purpose',
    shape: 'pebble',
    color: '#f36c21',
  },
];

export const BotCreatorView: React.FC<BotCreatorViewProps> = ({
  editingBot,
  onBotCreated,
  onBotUpdated,
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));
  const toast = useToast();
  const availableModels = useStore($allAvailableModels);

  const isEditing = Boolean(editingBot);
  const [name, setName] = useState(editingBot?.name ?? '');
  const [purpose, setPurpose] = useState(editingBot?.mandate ?? editingBot?.role ?? '');
  const [color, setColor] = useState<string | undefined>(editingBot?.color);
  const [shape, setShape] = useState<AvatarShapeId | undefined>(editingBot?.shape as AvatarShapeId | undefined);
  const [model, setModel] = useState<string>(editingBot?.modelPreference ?? 'auto');
  const [fallbackModel, setFallbackModel] = useState<string>(editingBot?.fallbackModelPreference ?? 'none');
  const [reasoningEffort, setReasoningEffort] = useState<BotReasoningEffort>(editingBot?.reasoningEffort ?? 'medium');
  const [permissionMode, setPermissionMode] = useState<BotPermissionMode>(editingBot?.permissionMode ?? 'ask');
  const [agentsMd, setAgentsMd] = useState<string>(editingBot?.agentsMd ?? '');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(
    Boolean(
      editingBot?.fallbackModelPreference ||
        editingBot?.reasoningEffort ||
        editingBot?.permissionMode ||
        editingBot?.agentsMd,
    ),
  );
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [isPopActive, setIsPopActive] = useState(false);
  const [diceNonce, setDiceNonce] = useState(1);
  const popTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setName(editingBot?.name ?? '');
    setPurpose(editingBot?.mandate ?? editingBot?.role ?? '');
    setColor(editingBot?.color);
    setShape(editingBot?.shape as AvatarShapeId | undefined);
    setModel(editingBot?.modelPreference ?? 'auto');
    setFallbackModel(editingBot?.fallbackModelPreference ?? 'none');
    setReasoningEffort(editingBot?.reasoningEffort ?? 'medium');
    setPermissionMode(editingBot?.permissionMode ?? 'ask');
    setAgentsMd(editingBot?.agentsMd ?? '');
    setActiveSuggestionId(null);
  }, [editingBot]);

  useEffect(() => {
    return () => {
      if (popTimerRef.current) {
        clearTimeout(popTimerRef.current);
        popTimerRef.current = null;
      }
    };
  }, []);

  const selectableModels = useMemo(() => {
    const seen = new Set<string>();
    const list: ModelOption[] = [];
    for (const m of availableModels) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      list.push(m);
    }
    return list;
  }, [availableModels]);

  const hasSelectedModelInList = model === 'auto' || selectableModels.some((m) => m.id === model);

  const triggerPop = () => {
    if (popTimerRef.current) {
      clearTimeout(popTimerRef.current);
    }
    setIsPopActive(true);
    popTimerRef.current = setTimeout(() => {
      setIsPopActive(false);
      popTimerRef.current = null;
    }, 300);
  };

  const handleRandomizeName = () => {
    const nextNonce = diceNonce + 1;
    setDiceNonce(nextNonce);
    const proposed = proposeAvatarName(nextNonce);
    setName(proposed);
    triggerPop();
  };

  const handleSelectSuggestion = (suggestion: SuggestionPreset) => {
    setActiveSuggestionId(suggestion.id);
    setName(t(suggestion.nameKey));
    setPurpose(t(suggestion.purposeKey));
    setShape(suggestion.shape);
    setColor(suggestion.color);
    setModel(suggestion.model ?? 'auto');
    triggerPop();
  };

  const handleSelectColor = (hex: string | undefined) => {
    setColor(hex);
    triggerPop();
  };

  const handleSelectShape = (shapeId: AvatarShapeId | undefined) => {
    setShape(shapeId);
    triggerPop();
  };

  const displayName = name.trim() || t('bots.creator.title');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (isEditing && editingBot) {
      const updatedBot: BotSummary = {
        ...editingBot,
        name: name.trim(),
        role: purpose.trim() || editingBot.role,
        mandate: purpose.trim() || editingBot.mandate,
        color,
        shape,
        modelPreference: model === 'auto' ? undefined : model,
        fallbackModelPreference: fallbackModel === 'none' ? undefined : fallbackModel,
        reasoningEffort,
        permissionMode,
        agentsMd: agentsMd.trim() || undefined,
      };
      toast.success(t('bots.creator.updatedToast'), { description: updatedBot.name });
      if (onBotUpdated) {
        onBotUpdated(updatedBot);
      } else {
        onBotCreated(updatedBot);
      }
      return;
    }

    const botId =
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `agent-${Date.now().toString(36)}`;

    const newBot: BotSummary = {
      id: botId,
      name: name.trim(),
      role: purpose.trim() || t('bots.studio.defaultRole'),
      mandate:
        purpose.trim() ||
        t('bots.creator.defaultMandate'),
      avatar: 'sparkles',
      composition: 'specialist',
      isolationMode: 'direct',
      presence: 'active',
      modelPreference: model === 'auto' ? undefined : model,
      fallbackModelPreference: fallbackModel === 'none' ? undefined : fallbackModel,
      reasoningEffort,
      permissionMode,
      agentsMd: agentsMd.trim() || undefined,
      color,
      shape,
      group: t('bots.group.myAgents'),
    };

    toast.success(t('bots.creator.createdToast'), { description: newBot.name });
    onBotCreated(newBot);
  };

  return (
    <div
      className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none ${className}`}
      data-testid="bot-creator-view"
    >
      {/* Top Navigation Header */}
      <header className="h-10 px-4 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        <div className="flex items-center gap-2 min-w-0">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer mr-1"
              title={t('action.back')}
            >
              <IconArrowLeft size={14} />
            </button>
          )}
          <ProceduralAvatar
            size={18}
            name={displayName}
            color={color}
            shape={shape}
            motion="idle"
          />
          <h1 className="text-[13px] font-medium text-zv-primary truncate">
            {isEditing ? t('bots.creator.editTitle', { name: displayName }) : displayName}
          </h1>
        </div>
      </header>

      {/* Main Content Viewport */}
      <div className="flex-1 overflow-y-auto px-6 py-6 flex flex-col justify-between scrollbar-thin">
        {/* Stage & Form Container */}
        <div className="max-w-[440px] w-full mx-auto flex flex-col gap-5 pt-2">
          {/* Centered Large Living Avatar with Ambient Glow & Eye Tracking */}
          <div className="relative self-center flex items-center justify-center p-2 mb-1">
            <div className="zv-avatar-stage-glow" />
            <div className={isPopActive ? 'zv-avatar--pop' : ''}>
              <ProceduralAvatar
                size={108}
                name={displayName}
                color={color}
                shape={shape}
                interactive={true}
                motion="stage"
              />
            </div>
          </div>

          {/* Color Swatches (2 rows of 9) */}
          <div className="flex flex-col gap-1.5 items-center">
            <div className="flex flex-wrap items-center justify-center gap-2 max-w-[340px]">
              {/* Auto DNA Color Circle */}
              <button
                type="button"
                onClick={() => handleSelectColor(undefined)}
                title={t('bots.creator.autoColor')}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  color === undefined
                    ? 'ring-2 ring-offset-2 ring-offset-zv-canvas ring-zv-primary shadow-zv-sm scale-110'
                    : 'hover:scale-105 opacity-85 hover:opacity-100'
                }`}
                style={{
                  background: 'conic-gradient(from 180deg at 50% 50%, #eb423f, #f5a623, #34c759, #007aff, #7b61ff, #eb423f)',
                }}
              />

              {COLOR_PRESETS.map((c) => {
                const isSelected = color?.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectColor(c.hex)}
                    title={t(c.labelKey)}
                    className={`w-6 h-6 rounded-full transition-all cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-offset-2 ring-offset-zv-canvas ring-zv-primary shadow-zv-sm scale-110'
                        : 'hover:scale-105 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Archetype Shapes Row */}
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {AVATAR_SHAPE_IDS.map((shapeId) => {
              const isSelected = shape === shapeId;
              const shapeLabel = t(`bots.avatar.shape.${shapeId}`);
              return (
                <button
                  key={shapeId}
                  type="button"
                  onClick={() => handleSelectShape(shapeId)}
                  title={shapeLabel}
                  aria-label={shapeLabel}
                  aria-pressed={isSelected}
                  className={`w-8 h-8 rounded-lg p-1 flex items-center justify-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised border-2 border-zv-primary shadow-zv-sm scale-105'
                      : 'bg-zv-raised/60 hover:bg-zv-hover border border-zv-line/70'
                  }`}
                >
                  <ProceduralAvatar
                    size={22}
                    name={shapeId}
                    shape={shapeId}
                    color={color ?? '#52525b'}
                    motion="none"
                  />
                </button>
              );
            })}
          </div>

          {/* Form Fields */}
          <form onSubmit={handleCreate} className="flex flex-col gap-3.5 pt-1">
            {/* Name */}
            <div className="flex flex-col gap-1">
              <label className="text-[11.5px] font-medium text-zv-secondary">
                {t('bots.creator.name')} <span className="text-zv-danger-solid">*</span>
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setActiveSuggestionId(null);
                  }}
                  placeholder={t('bots.creator.namePlaceholder')}
                  className="w-full h-8 pl-3 pr-8 rounded-lg bg-zv-raised/70 border border-zv-line focus:border-zv-line-strong text-[12.5px] text-zv-primary placeholder-zv-muted outline-none transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={handleRandomizeName}
                  className="absolute right-2 p-1 text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  title={t('bots.creator.randomize')}
                >
                  <IconDice size={15} />
                </button>
              </div>
            </div>

            {/* Purpose / Mandate */}
            <div className="flex flex-col gap-1">
              <label className="text-[11.5px] font-medium text-zv-secondary">
                {t('bots.creator.purpose')}
              </label>
              <textarea
                value={purpose}
                onChange={(e) => {
                  setPurpose(e.target.value);
                  setActiveSuggestionId(null);
                }}
                rows={3}
                placeholder={t('bots.creator.purposePlaceholder')}
                className="w-full px-3 py-2 rounded-lg bg-zv-raised/70 border border-zv-line focus:border-zv-line-strong text-[12.5px] text-zv-primary placeholder-zv-muted outline-none transition-colors resize-none leading-relaxed"
              />
            </div>

            {/* Model */}
            <div className="flex flex-col gap-1">
              <label className="text-[11.5px] font-medium text-zv-secondary">
                {t('bots.creator.model')}
              </label>
              <div className="relative">
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full h-8 pl-3 pr-8 rounded-lg bg-zv-raised/70 border border-zv-line focus:border-zv-line-strong text-[12.5px] text-zv-primary outline-none transition-colors appearance-none cursor-pointer"
                >
                  <option value="auto" className="bg-zv-canvas text-zv-primary">
                    {t('bots.creator.modelAuto')}
                  </option>
                  {selectableModels.map((m) => (
                    <option key={m.id} value={m.id} className="bg-zv-canvas text-zv-primary">
                      {m.name} ({m.provider})
                    </option>
                  ))}
                  {!hasSelectedModelInList && model && (
                    <option value={model} className="bg-zv-canvas text-zv-primary">
                      {model}
                    </option>
                  )}
                </select>
                <IconChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none" />
              </div>
            </div>

            {/* Wave C (Option A): Collapsible Advanced Workbench (Fallback, Reasoning, 3-Tier Permissions, AGENTS.md, Export) */}
            <div className="rounded-xl border border-zv-line/75 bg-zv-raised/35">
              <button
                type="button"
                data-testid="bot-advanced-config-toggle"
                onClick={() => setAdvancedOpen((prev) => !prev)}
                aria-expanded={advancedOpen}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <IconAdjustmentsHorizontal size={14} stroke={1.7} className="text-zv-muted" />
                  <span>
                    Advanced · Fallback, Reasoning, Permissions &amp; AGENTS.md
                  </span>
                </span>
                <IconChevronDown
                  size={14}
                  className={`text-zv-muted transition-transform duration-150 ${advancedOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {advancedOpen ? (
                <div
                  data-testid="bot-advanced-config-panel"
                  className="flex flex-col gap-3.5 border-t border-zv-line/65 px-3 py-3"
                >
                  {/* Fallback Model */}
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-medium text-zv-secondary">
                      Fallback model
                    </label>
                    <div className="relative">
                      <select
                        data-testid="bot-fallback-model-select"
                        value={fallbackModel}
                        onChange={(e) => setFallbackModel(e.target.value)}
                        className="w-full h-8 pl-3 pr-8 rounded-lg bg-zv-canvas border border-zv-line focus:border-zv-line-strong text-[12px] text-zv-primary outline-none appearance-none cursor-pointer"
                      >
                        <option value="none" className="bg-zv-canvas text-zv-primary">
                          None (primary only)
                        </option>
                        {selectableModels.map((m) => (
                          <option key={`fb-${m.id}`} value={m.id} className="bg-zv-canvas text-zv-primary">
                            {m.name} ({m.provider})
                          </option>
                        ))}
                      </select>
                      <IconChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none" />
                    </div>
                  </div>

                  {/* Reasoning Effort */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-zv-secondary">
                      {t('effort.popover.dialogLabel')}
                    </span>
                    <div className="grid grid-cols-4 gap-1" data-testid="bot-reasoning-effort-group">
                      {(
                        [
                          { id: 'low', label: 'Low' },
                          { id: 'medium', label: 'Medium' },
                          { id: 'high', label: 'High' },
                          { id: 'max', label: 'Max' },
                        ] as const
                      ).map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setReasoningEffort(lvl.id)}
                          className={`h-7 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            reasoningEffort === lvl.id
                              ? 'border-zv-line-strong bg-zv-hover text-zv-primary'
                              : 'border-zv-line/60 bg-zv-canvas text-zv-muted hover:text-zv-primary'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3-Tier Permissions */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-zv-secondary">
                      {t('composer.permission.title')}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5" data-testid="bot-permission-mode-group">
                      {(
                        [
                          {
                            id: 'workspace',
                            title: 'Workspace',
                            desc: 'Local folder only',
                          },
                          {
                            id: 'ask',
                            title: 'Ask first',
                            desc: 'Critical actions',
                          },
                          {
                            id: 'full',
                            title: 'Full access',
                            desc: 'Autonomous',
                          },
                        ] as const
                      ).map((perm) => (
                        <button
                          key={perm.id}
                          type="button"
                          onClick={() => setPermissionMode(perm.id)}
                          className={`flex flex-col rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                            permissionMode === perm.id
                              ? 'border-zv-line-strong bg-zv-hover text-zv-primary'
                              : 'border-zv-line/60 bg-zv-canvas text-zv-secondary hover:text-zv-primary'
                          }`}
                        >
                          <span className="text-[11.5px] font-medium">
                            {perm.title}
                          </span>
                          <span className="text-[10px] text-zv-muted">
                            {perm.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Permanent Instructions / AGENTS.md */}
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-medium text-zv-secondary">
                      Permanent rules &amp; memory (AGENTS.md)
                    </label>
                    <textarea
                      data-testid="bot-agents-md-input"
                      rows={3}
                      value={agentsMd}
                      onChange={(e) => setAgentsMd(e.target.value)}
                      placeholder="E.g., Always respond concisely. Never touch production without approval."
                      className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-2 font-mono text-[11.5px] leading-relaxed text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong focus:outline-none resize-y"
                    />
                  </div>

                  {/* Export / Share Template JSON */}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="bot-export-template-button"
                      onClick={() => {
                        const payload = JSON.stringify(
                          {
                            schema: 'zavorth.agent.template.v1',
                            name: displayName,
                            role: purpose.trim(),
                            color,
                            shape,
                            modelPreference: model === 'auto' ? undefined : model,
                            fallbackModelPreference: fallbackModel === 'none' ? undefined : fallbackModel,
                            reasoningEffort,
                            permissionMode,
                            agentsMd: agentsMd.trim() || undefined,
                          },
                          null,
                          2,
                        );
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          void navigator.clipboard.writeText(payload).catch(() => {});
                        }
                        toast.success(
                          isPt ? 'Template JSON copiado!' : 'Template JSON copied!',
                          { description: displayName },
                        );
                      }}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                    >
                      <IconDownload size={13} stroke={1.8} />
                      <span>{isPt ? 'Exportar template JSON' : 'Export JSON template'}</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Submit Button: create or save the agent */}
            <div className="pt-2 flex justify-center">
              <button
                type="submit"
                disabled={!name.trim()}
                className="w-full max-w-[200px] h-9 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 active:scale-[0.98] text-[13px] font-medium transition-all shadow-zv-sm cursor-pointer disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
              >
                <span>{isEditing ? t('bots.creator.save') : t('bots.creator.create')}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Bottom Suggestions Carousel Section (Pro-Tier Cards) */}
        <div className="w-full pt-8 pb-4">
          <div className="max-w-[800px] mx-auto flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[12px] font-semibold text-zv-secondary tracking-wide">
                {t('bots.creator.suggestions')}
              </h2>
              <span className="text-[10.5px] text-zv-muted font-mono">
                {t('bots.creator.templateCount', { count: SUGGESTIONS.length })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {SUGGESTIONS.map((s) => {
                const isSelected = activeSuggestionId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectSuggestion(s)}
                    className={`p-3.5 rounded-xl flex flex-col gap-2.5 text-left transition-all cursor-pointer group relative ${
                      isSelected
                        ? 'bg-zv-raised border-2 border-zv-primary shadow-zv-sm ring-1 ring-zv-primary/25'
                        : 'bg-zv-raised/40 hover:bg-zv-raised/80 border border-zv-line/70 hover:border-zv-line-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProceduralAvatar
                          size={28}
                          name={t(s.nameKey)}
                          shape={s.shape}
                          color={s.color}
                          motion="idle"
                        />
                        <strong className="text-[12.5px] font-semibold text-zv-primary transition-colors truncate">
                          {t(s.nameKey)}
                        </strong>
                      </div>
                      <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded-full bg-zv-overlay border border-zv-line text-zv-secondary shrink-0">
                        {s.model ? s.model.split('-')[0] : t('common.auto')}
                      </span>
                    </div>
                    <span className="text-[11.5px] text-zv-muted line-clamp-2 leading-relaxed">
                      {t(s.purposeKey)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
