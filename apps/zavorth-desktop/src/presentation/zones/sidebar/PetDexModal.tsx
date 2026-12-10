import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLoader2,
  IconSparkles,
  IconTrash,
  IconWand,
  IconX,
} from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator, type AvatarShapeId, type MessageKey } from '@zavorth/ui';
import {
  addCustomPet,
  companionPresetStore,
  companionRoamingStore,
  companionScaleStore,
  customPetsStore,
  deriveCustomPetName,
  generateCustomPetArtwork,
  removeCustomPet,
  type CustomCompanionEntry,
} from '@/core/settings/DomainRuntimeConsumers';
import {
  companionSurfaceStateStore,
  hideFloatingSurface,
  showFloatingSurface,
} from '@/core/surfaces/FloatingSurfaceBus';

export interface PetDexModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

interface PetDexEntry {
  readonly id: 'sentinel' | 'spark' | 'monolith' | 'orbital';
  readonly name: string;
  readonly shape: AvatarShapeId;
  readonly descKey: MessageKey;
}

const PET_DEX_ENTRIES: readonly PetDexEntry[] = [
  { id: 'sentinel', name: 'Sentinel', shape: 'hexagon', descKey: 'petDex.desc.sentinel' },
  { id: 'spark', name: 'Spark', shape: 'star', descKey: 'petDex.desc.spark' },
  { id: 'monolith', name: 'Monolith', shape: 'squircle', descKey: 'petDex.desc.monolith' },
  { id: 'orbital', name: 'Orbital', shape: 'cloud', descKey: 'petDex.desc.orbital' },
];

interface ArtStyleOption {
  readonly id: string;
  readonly labelKey: MessageKey;
}

const ART_STYLES: readonly ArtStyleOption[] = [
  { id: 'default', labelKey: 'petDex.gen.styleDefault' },
  { id: '3d-matte', labelKey: 'petDex.gen.style3dMatte' },
  { id: 'minimal', labelKey: 'petDex.gen.styleMinimal' },
  { id: 'pixel-art', labelKey: 'petDex.gen.stylePixel' },
  { id: 'digital-art', labelKey: 'petDex.gen.styleDigital' },
  { id: 'watercolor', labelKey: 'petDex.gen.styleWatercolor' },
];

export const PetDexModal: React.FC<PetDexModalProps> = ({ isOpen, onClose }) => {
  const t = useTranslator();
  const activePreset = useStore(companionPresetStore);
  const customPets = useStore(customPetsStore);
  const scale = useStore(companionScaleStore);
  const roaming = useStore(companionRoamingStore);
  const surfaceState = useStore(companionSurfaceStateStore);

  const [genMode, setGenMode] = useState(false);
  const [dreamSceneOpen, setDreamSceneOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<string>('default');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genUnavailable, setGenUnavailable] = useState(false);
  const [draft, setDraft] = useState<{
    readonly artworkUrl: string;
    readonly prompt: string;
    readonly style: string;
    readonly name: string;
  } | null>(null);
  const [previewMotion, setPreviewMotion] = useState<'idle' | 'wave' | 'jump' | 'run'>('idle');
  const [isSpriteSheet, setIsSpriteSheet] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isVisible = surfaceState === 'visible';
  const activeCustom: CustomCompanionEntry | undefined = customPets.find((p) => p.id === activePreset);
  const currentEntry = PET_DEX_ENTRIES.find((p) => p.id === activePreset) ?? PET_DEX_ENTRIES[0];
  const showcaseSize = Math.round(52 * Math.min(1.25, Math.max(0.8, scale)));

  const handleGenerate = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || generating) return;
    setGenerating(true);
    setGenError(null);
    setGenUnavailable(false);
    try {
      const result = await generateCustomPetArtwork({ prompt: cleanPrompt, style });
      if (!result.ok || !result.artworkUrl) {
        setGenUnavailable(Boolean(result.unavailable));
        setGenError(result.error ?? t('petDex.gen.errorFallback'));
        return;
      }
      setDraft({
        artworkUrl: result.artworkUrl,
        prompt: cleanPrompt,
        style,
        name: result.suggestedName || deriveCustomPetName(cleanPrompt),
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleAdoptDraft = () => {
    if (!draft) return;
    const id = `custom-${Date.now().toString(36)}`;
    addCustomPet({
      id,
      name: draft.name.trim() || deriveCustomPetName(draft.prompt),
      prompt: draft.prompt,
      style: draft.style,
      artworkUrl: draft.artworkUrl,
      createdAt: new Date().toISOString(),
    });
    setDraft(null);
    setPrompt('');
    setGenMode(false);
  };

  return (
    <div
      data-testid="pet-dex-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('petDex.title')}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zv-scrim backdrop-blur-sm p-4 zv-animate-modal-backdrop"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl border border-zv-line bg-zv-canvas text-zv-primary shadow-2xl overflow-hidden zv-animate-modal-surface"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-zv-line px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line bg-zv-surface text-zv-accent">
              <IconSparkles size={18} stroke={1.7} />
            </div>
            <div className="min-w-0">
              <h2 className="m-0 text-sm font-semibold text-zv-primary">
                {t('petDex.title')}
              </h2>
              <p className="m-0 text-xs text-zv-muted truncate">
                {t('petDex.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="pet-dex-generate-toggle"
              onClick={() => {
                setGenMode((prev) => !prev);
                setGenError(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
                genMode
                  ? 'border border-zv-line bg-zv-surface text-zv-primary hover:bg-zv-hover'
                  : 'bg-zv-primary text-zv-canvas hover:opacity-90'
              }`}
            >
              {genMode ? <IconArrowLeft size={13.5} /> : <IconWand size={13.5} />}
              <span>{genMode ? t('petDex.gen.toggleBack') : t('petDex.gen.toggleOpen')}</span>
            </button>

            <button
              type="button"
              data-testid="pet-dex-toggle-visibility"
              onClick={() =>
                isVisible
                  ? hideFloatingSurface('companion', 'user')
                  : showFloatingSurface('companion')
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer ${
                isVisible
                  ? 'bg-zv-success-soft text-zv-success'
                  : 'border border-zv-line bg-zv-surface text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              {isVisible ? <IconEye size={13.5} /> : <IconEyeOff size={13.5} />}
              <span>{isVisible ? t('action.hide') : t('action.show')}</span>
            </button>

            <button
              type="button"
              data-testid="pet-dex-close"
              onClick={onClose}
              aria-label={t('action.close')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <IconX size={15} stroke={1.8} />
            </button>
          </div>
        </header>

        <div className="p-5 space-y-5 overflow-y-auto scrollbar-thin">
          {genMode ? (
            <div data-testid="pet-dex-gen-panel" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-[176px_1fr] gap-4 items-stretch">
                {/* Preview Stage */}
                <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-4 flex flex-col items-center justify-center text-center min-h-[196px]">
                  {generating ? (
                    <div
                      data-testid="pet-dex-hatching-stage"
                      className="flex flex-col items-center justify-center gap-2.5 animate-in fade-in duration-200"
                    >
                      <div className="relative flex h-20 w-20 items-center justify-center">
                        <span className="absolute inset-0 rounded-full bg-zv-accent/20 animate-ping" />
                        <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-zv-accent/50 bg-zv-overlay shadow-lg animate-bounce">
                          <IconSparkles size={22} className="text-zv-accent" />
                        </span>
                      </div>
                      <div className="text-[12px] font-semibold text-zv-primary">
                        {t('petDex.gen.hatchingTitle')}
                      </div>
                      <div className="text-[10.5px] text-zv-muted leading-snug">
                        {t('petDex.gen.hatchingHint')}
                      </div>
                    </div>
                  ) : draft ? (
                    <div
                      data-testid="pet-dex-gen-preview"
                      className="flex flex-col items-center gap-2.5 animate-in fade-in zoom-in-95 duration-200"
                    >
                      <div className="relative flex flex-col items-center justify-center py-2">
                        <img
                          src={draft.artworkUrl}
                          alt={draft.name}
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            setIsSpriteSheet(
                              img.naturalWidth >= 1536 && img.naturalHeight >= 1872,
                            );
                          }}
                          className={`h-32 w-32 object-contain drop-shadow-lg transition-transform duration-300 ${
                            previewMotion === 'jump'
                              ? 'animate-bounce'
                              : previewMotion === 'wave'
                                ? 'rotate-3 scale-105'
                                : previewMotion === 'run'
                                  ? 'animate-pulse -translate-y-0.5'
                                  : ''
                          }`}
                        />
                        <span
                          aria-hidden="true"
                          className="mt-1 h-2 w-16 rounded-full bg-zv-primary/15 blur-sm"
                        />
                      </div>

                      <div
                        data-testid="pet-dex-preview-motion-tabs"
                        className="inline-flex items-center gap-1 rounded-full border border-zv-line/80 bg-zv-canvas/80 p-0.5"
                      >
                        {(['idle', 'wave', 'jump', 'run'] as const).map((stateId) => (
                          <button
                            key={stateId}
                            type="button"
                            data-testid={`pet-dex-motion-${stateId}`}
                            onClick={() => setPreviewMotion(stateId)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors cursor-pointer ${
                              previewMotion === stateId
                                ? 'bg-zv-primary text-zv-canvas'
                                : 'text-zv-muted hover:text-zv-primary'
                            }`}
                          >
                            {stateId}
                          </button>
                        ))}
                      </div>

                      <span className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas px-2.5 py-0.5 text-[10.5px] font-medium text-zv-secondary">
                        <span>
                          {t(ART_STYLES.find((s) => s.id === draft.style)?.labelKey ?? 'petDex.gen.styleDefault')}
                        </span>
                        {isSpriteSheet && (
                          <span className="text-[9.5px] text-zv-accent font-mono">192x208</span>
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="rounded-2xl border border-dashed border-zv-line/80 bg-zv-canvas/60 p-4">
                        <ProceduralAvatar
                          name={currentEntry.name}
                          shape={currentEntry.shape}
                          size={56}
                        />
                      </div>
                      <p className="m-0 text-[11px] text-zv-muted leading-snug">
                        {t('petDex.gen.previewEmpty')}
                      </p>
                    </div>
                  )}
                </div>

                {/* Controls */}
                <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-4 flex flex-col justify-between gap-3.5">
                  <div className="space-y-3">
                    <div>
                      <h3 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                        {t('petDex.gen.title')}
                      </h3>
                      <p className="m-0 mt-0.5 text-[11.5px] text-zv-muted leading-relaxed">
                        {t('petDex.gen.subtitle')}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-zv-secondary">
                        {t('petDex.gen.promptLabel')}
                      </label>
                      <textarea
                        rows={2}
                        data-testid="pet-dex-gen-prompt"
                        value={prompt}
                        onChange={(event) => setPrompt(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            void handleGenerate();
                          }
                        }}
                        placeholder={t('petDex.gen.promptPlaceholder')}
                        className="w-full resize-none rounded-xl border border-zv-line bg-zv-canvas px-3 py-2 text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-medium text-zv-secondary">
                        {t('petDex.gen.styleLabel')}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ART_STYLES.map((styleOpt) => (
                          <button
                            key={styleOpt.id}
                            type="button"
                            data-testid={`pet-dex-style-${styleOpt.id}`}
                            onClick={() => setStyle(styleOpt.id)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                              style === styleOpt.id
                                ? 'border-zv-accent bg-zv-accent-soft/35 text-zv-primary'
                                : 'border-zv-line bg-zv-canvas text-zv-muted hover:text-zv-primary'
                            }`}
                          >
                            {t(styleOpt.labelKey)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {draft ? (
                    <div className="pt-2 border-t border-zv-line/60 space-y-2.5">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-zv-muted">
                          {t('petDex.gen.nameLabel')}
                        </label>
                        <input
                          type="text"
                          data-testid="pet-dex-gen-name"
                          value={draft.name}
                          onChange={(event) =>
                            setDraft((prev) => (prev ? { ...prev, name: event.target.value } : null))
                          }
                          placeholder={t('petDex.gen.namePlaceholder')}
                          className="w-full h-8 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-xs text-zv-primary outline-none focus:border-zv-accent"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          data-testid="pet-dex-gen-discard"
                          onClick={() => {
                            setDraft(null);
                            void handleGenerate();
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zv-line bg-zv-canvas px-3 text-xs font-medium text-zv-secondary hover:text-zv-primary cursor-pointer"
                        >
                          <IconWand size={12.5} />
                          <span>{t('petDex.gen.regenerateBtn')}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="pet-dex-gen-adopt"
                          onClick={handleAdoptDraft}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 cursor-pointer"
                        >
                          <IconCheck size={13} />
                          <span>{t('petDex.gen.adoptBtn')}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end pt-1">
                      <button
                        type="button"
                        data-testid="pet-dex-gen-submit"
                        disabled={generating || !prompt.trim()}
                        onClick={() => void handleGenerate()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zv-primary px-4 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                      >
                        {generating ? (
                          <IconLoader2 size={13.5} className="animate-spin" />
                        ) : (
                          <IconWand size={13.5} />
                        )}
                        <span>
                          {generating ? t('petDex.gen.generatingBtn') : t('petDex.gen.generateBtn')}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {genError && (
                <div
                  data-testid="pet-dex-gen-error"
                  role="alert"
                  className="rounded-xl border border-zv-line bg-zv-surface/80 px-3.5 py-3 text-xs text-zv-secondary flex items-start gap-2.5"
                >
                  <IconAlertCircle size={16} className="shrink-0 text-zv-accent mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-medium text-zv-primary break-words">{genError}</div>
                    {genUnavailable && (
                      <div className="text-[11px] text-zv-muted leading-relaxed">
                        {t('petDex.gen.unavailableHint')}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Active Companion Showcase */}
              <div className="flex items-center gap-4 rounded-2xl border border-zv-line/80 bg-zv-surface/65 p-4">
                <div className="shrink-0">
                  {activeCustom ? (
                    <img
                      src={activeCustom.artworkUrl}
                      alt={activeCustom.name}
                      style={{ width: showcaseSize, height: showcaseSize }}
                      className="rounded-2xl object-cover border border-zv-line bg-zv-sunken"
                    />
                  ) : (
                    <ProceduralAvatar
                      name={currentEntry.name}
                      shape={currentEntry.shape}
                      size={showcaseSize}
                      interactive
                      motion="stage"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-zv-primary">
                      {activeCustom ? activeCustom.name : currentEntry.name}
                    </span>
                    {activeCustom && (
                      <span className="rounded-full bg-zv-accent-soft px-2 py-0.5 text-[10px] font-medium text-zv-accent">
                        {t('petDex.gen.customBadge')}
                      </span>
                    )}
                    <span className="rounded-full bg-zv-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-zv-accent">
                      {`${scale.toFixed(1)}x`}
                    </span>
                  </div>
                  <p className="m-0 mt-1 text-xs leading-relaxed text-zv-muted line-clamp-2">
                    {activeCustom ? activeCustom.prompt : t(currentEntry.descKey)}
                  </p>
                </div>
              </div>

                <div className="flex items-center justify-end gap-2 mt-3">
                  <button
                    type="button"
                    data-testid="pet-dex-dream-toggle"
                    aria-pressed={dreamSceneOpen}
                    onClick={() => setDreamSceneOpen((prev) => !prev)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      dreamSceneOpen
                        ? 'border-zv-accent bg-zv-accent-soft/30 text-zv-primary'
                        : 'border-zv-line bg-zv-canvas text-zv-muted hover:text-zv-primary'
                    }`}
                  >
                    {dreamSceneOpen ? 'Hide Dream' : 'Dream Scene'}
                  </button>
                </div>

                {dreamSceneOpen && (
                  <div
                    data-testid="pet-dex-dream-scene"
                    className="relative mt-3 overflow-hidden rounded-2xl border border-zv-line bg-zv-sunken px-4 py-5 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11.5px] font-semibold text-zv-primary">
                        Memory Consolidation Dreaming
                      </div>
                      <p className="m-0 text-[11px] text-zv-muted leading-relaxed">
                        Offline pattern synthesis & episode distilled quietly in background memory.
                      </p>
                    </div>
                    <div className="relative shrink-0 p-2 rounded-full border border-zv-line-subtle bg-zv-canvas/80">
                      <ProceduralAvatar
                        name={activeCustom ? activeCustom.name : currentEntry.name}
                        shape={currentEntry.shape}
                        size={42}
                        motion="idle"
                      />
                    </div>
                  </div>
                )}

              {/* Custom + 4-Card Companion Roster */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customPets.map((pet) => {
                  const selected = activePreset === pet.id;
                  return (
                    <div
                      key={pet.id}
                      data-testid={`pet-dex-card-${pet.id}`}
                      onClick={() => companionPresetStore.set(pet.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          companionPresetStore.set(pet.id);
                        }
                      }}
                      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-zv-accent bg-zv-accent-soft/25 ring-1 ring-zv-accent/25'
                          : 'border-zv-line/80 bg-zv-surface/50 hover:border-zv-line hover:bg-zv-surface'
                      }`}
                    >
                      <img
                        src={pet.artworkUrl}
                        alt={pet.name}
                        className="h-[38px] w-[38px] rounded-xl object-cover border border-zv-line bg-zv-sunken shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-zv-primary truncate">
                            {pet.name}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {selected && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-zv-primary px-2 py-0.5 text-[10px] font-semibold text-zv-canvas">
                                <IconCheck size={10} stroke={2.4} />
                                <span>{t('petDex.active')}</span>
                              </span>
                            )}
                            <button
                              type="button"
                              data-testid={`pet-dex-card-remove-${pet.id}`}
                              title={t('petDex.gen.removeCustom')}
                              aria-label={t('petDex.gen.removeCustom')}
                              onClick={(event) => {
                                event.stopPropagation();
                                removeCustomPet(pet.id);
                              }}
                              className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                            >
                              <IconTrash size={12} />
                            </button>
                          </div>
                        </div>
                        <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-zv-muted line-clamp-2">
                          {pet.prompt}
                        </p>
                      </div>
                    </div>
                  );
                })}

                {PET_DEX_ENTRIES.map((pet) => {
                  const selected = activePreset === pet.id;
                  return (
                    <button
                      key={pet.id}
                      type="button"
                      data-testid={`pet-dex-card-${pet.id}`}
                      onClick={() => companionPresetStore.set(pet.id)}
                      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-zv-accent bg-zv-accent-soft/25 ring-1 ring-zv-accent/25'
                          : 'border-zv-line/80 bg-zv-surface/50 hover:border-zv-line hover:bg-zv-surface'
                      }`}
                    >
                      <div className="shrink-0 pt-0.5">
                        <ProceduralAvatar name={pet.name} shape={pet.shape} size={38} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-zv-primary">
                            {pet.name}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-zv-primary px-2 py-0.5 text-[10px] font-semibold text-zv-canvas">
                              <IconCheck size={10} stroke={2.4} />
                              <span>{t('petDex.active')}</span>
                            </span>
                          )}
                        </div>
                        <p className="m-0 mt-1 text-[11.5px] leading-relaxed text-zv-muted line-clamp-2">
                          {t(pet.descKey)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Controls: Scale & Roaming */}
              <div className="rounded-2xl border border-zv-line/80 bg-zv-surface/50 divide-y divide-zv-line/60">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <span className="text-xs font-medium text-zv-primary">
                    {t('petDex.scale')}
                  </span>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      data-testid="pet-dex-scale-range"
                      min="0.6"
                      max="1.6"
                      step="0.1"
                      value={scale}
                      onChange={(event) => companionScaleStore.set(Number(event.target.value))}
                      className="w-32 accent-zv-primary cursor-pointer"
                    />
                    <span className="w-9 text-right font-mono text-xs text-zv-secondary">
                      {`${scale.toFixed(1)}x`}
                    </span>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zv-primary">
                      {t('petDex.roaming')}
                    </div>
                    <div className="text-[11px] text-zv-muted">
                      {t('petDex.roamingDesc')}
                    </div>
                  </div>
                  <span className="relative inline-flex shrink-0 items-center">
                    <input
                      type="checkbox"
                      data-testid="pet-dex-roaming-toggle"
                      checked={roaming}
                      onChange={(event) => companionRoamingStore.set(event.target.checked)}
                      className="peer sr-only"
                    />
                    <span className="h-5 w-9 rounded-full border border-zv-line bg-zv-sunken transition-colors peer-checked:border-transparent peer-checked:bg-zv-primary" />
                    <span className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-zv-canvas shadow-xs transition-transform peer-checked:translate-x-4" />
                  </span>
                </label>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
