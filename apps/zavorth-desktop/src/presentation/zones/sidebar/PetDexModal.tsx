import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconEye,
  IconEyeOff,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import { ProceduralAvatar, useTranslator, type AvatarShapeId, type MessageKey } from '@zavorth/ui';
import {
  companionPresetStore,
  companionRoamingStore,
  companionScaleStore,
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

export const PetDexModal: React.FC<PetDexModalProps> = ({ isOpen, onClose }) => {
  const t = useTranslator();
  const activePreset = useStore(companionPresetStore);
  const scale = useStore(companionScaleStore);
  const roaming = useStore(companionRoamingStore);
  const surfaceState = useStore(companionSurfaceStateStore);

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
  const currentEntry = PET_DEX_ENTRIES.find((p) => p.id === activePreset) ?? PET_DEX_ENTRIES[0];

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
        className="w-full max-w-xl rounded-2xl border border-zv-line bg-zv-canvas text-zv-primary shadow-2xl overflow-hidden zv-animate-modal-surface"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-zv-line px-5 py-4">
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

        <div className="p-5 space-y-5">
          {/* Active Companion Showcase */}
          <div className="flex items-center gap-4 rounded-2xl border border-zv-line/80 bg-zv-surface/65 p-4">
            <div className="shrink-0">
              <ProceduralAvatar
                name={currentEntry.name}
                shape={currentEntry.shape}
                size={Math.round(52 * Math.min(1.25, Math.max(0.8, scale)))}
                interactive
                motion="stage"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zv-primary">
                  {currentEntry.name}
                </span>
                <span className="rounded-full bg-zv-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-zv-accent">
                  {`${scale.toFixed(1)}x`}
                </span>
              </div>
              <p className="m-0 mt-1 text-xs leading-relaxed text-zv-muted">
                {t(currentEntry.descKey)}
              </p>
            </div>
          </div>

          {/* 4-Card Companion Roster */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
        </div>
      </div>
    </div>
  );
};
