import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { IconDice, IconChevronDown, IconArrowLeft } from '@tabler/icons-react';
import type { BotSummary, MessageKey } from '@zavorth/ui';
import {
  ProceduralAvatar,
  AVATAR_SHAPE_IDS,
  proposeAvatarName,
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
  const toast = useToast();
  const availableModels = useStore($allAvailableModels);

  const isEditing = Boolean(editingBot);
  const [name, setName] = useState(editingBot?.name ?? '');
  const [purpose, setPurpose] = useState(editingBot?.mandate ?? editingBot?.role ?? '');
  const [color, setColor] = useState<string | undefined>(editingBot?.color);
  const [shape, setShape] = useState<AvatarShapeId | undefined>(editingBot?.shape as AvatarShapeId | undefined);
  const [model, setModel] = useState<string>(editingBot?.modelPreference ?? 'auto');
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
