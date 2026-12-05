/*
 * The avatar picker.
 *
 * Three sources, one preview. The operator sees the face they are choosing
 * at the sizes the product actually renders it, picks it, and the same
 * choice follows the assistant everywhere it appears.
 *
 * The image source is honest about what exists today: an assistant can
 * design a face, an upload is on its way, and the panel says so instead of
 * pretending otherwise.
 */

import React, { useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useDirection, useTranslator } from '../../i18n';
import { Icon } from '../../icons';
import { cx } from '../../utils/cx';
import { AssistantAvatar } from './AssistantAvatar';
import type { AssistantAvatarSize } from './AssistantAvatar';
import { AVATAR_EMOJI } from './avatarEmoji';
import { AVATAR_PRESETS } from './avatarPresets';
import { parseAssistantAvatarValue } from './avatarValue';

/** The three sources the picker offers. */
export type AssistantAvatarTabId = 'emoji' | 'presets' | 'image';

/** An image artifact the operator can pick as the assistant's face. */
export interface AssistantAvatarImageOption {
  readonly artifactId: string;
  readonly title: string;
  readonly previewUrl?: string | undefined;
}

export interface AssistantAvatarPickerProps {
  /** The current compact value, or `null` when nothing was chosen. */
  readonly value: string | null;
  /** The assistant's name — the alt text of every preview. */
  readonly name: string;
  /** Called with the new compact value whenever the operator chooses a face. */
  readonly onChange: (value: string) => void;
  /** Called when the operator clears the choice. */
  readonly onReset?: (() => void) | undefined;
  /** Resolves an `image:` artifact to a URL for the preview. */
  readonly resolveImage?: ((artifactId: string) => string | null | undefined) | undefined;
  /** Image artifacts available to pick as the assistant face. */
  readonly imageOptions?: readonly AssistantAvatarImageOption[] | undefined;
  /** Called when the operator selects a local image file to upload. */
  readonly onUploadImageFile?: ((file: File) => void | Promise<void>) | undefined;
  /** Whether an image upload is currently in flight. */
  readonly imageUploadBusy?: boolean | undefined;
  /** Optional upload error message. */
  readonly imageUploadError?: string | null | undefined;
  /** Whether the picker renders its own title and description. */
  readonly showHeader?: boolean | undefined;
  /** Extra class names on the wrapper. */
  readonly className?: string | undefined;
}

/** The sizes the preview shows, largest first. */
const PREVIEW_SIZES: readonly AssistantAvatarSize[] = [64, 40, 32, 24];

export function AssistantAvatarPicker({
  value,
  name,
  onChange,
  onReset,
  resolveImage,
  imageOptions,
  onUploadImageFile,
  imageUploadBusy = false,
  imageUploadError = null,
  showHeader = true,
  className = '',
}: AssistantAvatarPickerProps): React.ReactElement {
  const t = useTranslator();
  const direction = useDirection();
  const baseId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [activeTab, setActiveTab] = useState<AssistantAvatarTabId>('emoji');
  const [showArtifactGrid, setShowArtifactGrid] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const parsedValue = parseAssistantAvatarValue(value);
  const imageArtifactId = parsedValue?.kind === 'image' ? parsedValue.payload : null;
  const availableImages = imageOptions ?? [];

  const tabs = useMemo(
    () =>
      [
        { id: 'emoji' as const, label: t('avatar.tab.emoji') },
        { id: 'presets' as const, label: t('avatar.tab.presets') },
        { id: 'image' as const, label: t('avatar.tab.image') },
      ],
    [t],
  );

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    if (currentIndex === -1) return;

    // The arrow keys follow the reading direction, so a right-to-left locale
    // moves the way the operator expects.
    const forward = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft';

    let nextIndex = -1;
    if (event.key === forward) nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === backward) nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else return;

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <section
      className={cx('zv-avatar-picker', className)}
      aria-labelledby={showHeader ? `${baseId}-title` : undefined}
      aria-label={showHeader ? undefined : t('avatar.picker.title')}
    >
      {showHeader ? (
        <header className="zv-avatar-picker__header">
          <h4 id={`${baseId}-title`} className="zv-avatar-picker__title">
            {t('avatar.picker.title')}
          </h4>
          <p className="zv-avatar-picker__description">{t('avatar.picker.description')}</p>
        </header>
      ) : null}

      <div
        className="zv-avatar-picker__preview"
        role="group"
        aria-label={t('avatar.picker.title')}
      >
        <AssistantAvatar value={value} name={name} size={64} resolveImage={resolveImage} />
        <div className="zv-avatar-picker__preview-sizes">
          {PREVIEW_SIZES.filter((size) => size !== 64).map((size) => (
            <span
              key={size}
              className="zv-avatar-picker__preview-size"
              title={`${size} px`}
            >
              <AssistantAvatar
                value={value}
                name={name}
                size={size}
                resolveImage={resolveImage}
              />
            </span>
          ))}
        </div>
        <span className="zv-avatar-picker__preview-name">{name}</span>
      </div>

      <div
        className="zv-avatar-picker__tabs"
        role="tablist"
        aria-label={t('avatar.picker.title')}
        onKeyDown={handleTabKeyDown}
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              className="zv-avatar-picker__tab"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel-emoji`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-emoji`}
        tabIndex={0}
        className="zv-avatar-picker__panel"
        hidden={activeTab !== 'emoji'}
      >
        <div
          className="zv-avatar-picker__grid"
          role="group"
          aria-label={t('avatar.tab.emoji')}
        >
          {AVATAR_EMOJI.map((emoji) => {
            const selected = value === `emoji:${emoji}`;
            return (
              <button
                key={emoji}
                type="button"
                className="zv-avatar-picker__option"
                aria-label={emoji}
                aria-pressed={selected}
                onClick={() => onChange(`emoji:${emoji}`)}
              >
                <span className="zv-avatar-picker__option-art" aria-hidden="true">
                  <AssistantAvatar value={`emoji:${emoji}`} name={name} size={32} />
                </span>
                {selected ? (
                  <span className="zv-avatar-picker__option-check" aria-hidden="true">
                    <Icon name="chrome.check" size={11} stroke={2.4} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`${baseId}-panel-presets`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-presets`}
        tabIndex={0}
        className="zv-avatar-picker__panel"
        hidden={activeTab !== 'presets'}
      >
        <div
          className="zv-avatar-picker__grid zv-avatar-picker__grid--presets"
          role="group"
          aria-label={t('avatar.tab.presets')}
        >
          {AVATAR_PRESETS.map((preset) => {
            const selected = value === `preset:${preset.id}`;
            return (
              <button
                key={preset.id}
                type="button"
                className="zv-avatar-picker__option zv-avatar-picker__option--preset"
                aria-label={preset.name}
                title={preset.name}
                aria-pressed={selected}
                onClick={() => onChange(`preset:${preset.id}`)}
              >
                <span className="zv-avatar-picker__option-art" aria-hidden="true">
                  <AssistantAvatar value={`preset:${preset.id}`} name={name} size={32} />
                </span>
                <span className="zv-avatar-picker__option-name">{preset.name}</span>
                {selected ? (
                  <span className="zv-avatar-picker__option-check" aria-hidden="true">
                    <Icon name="chrome.check" size={11} stroke={2.4} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`${baseId}-panel-image`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-image`}
        tabIndex={0}
        className="zv-avatar-picker__panel"
        hidden={activeTab !== 'image'}
      >
        <div className="zv-avatar-picker__image">
          <span className="zv-avatar-picker__image-mark" aria-hidden="true">
            <Icon name="chrome.photo" size={20} />
          </span>
          <div className="zv-avatar-picker__image-copy">
            <h5 className="zv-avatar-picker__image-title">{t('avatar.tab.image')}</h5>
            <p className="zv-avatar-picker__image-description">
              {t('avatar.image.description')}
            </p>
          </div>

          <div className="zv-avatar-picker__image-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file && onUploadImageFile) {
                  void onUploadImageFile(file);
                }
              }}
            />
            <button
              type="button"
              className="zv-avatar-picker__action"
              disabled={!onUploadImageFile || imageUploadBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="chrome.upload" size={14} />
              <span>{imageUploadBusy ? t('avatar.picker.saving') : t('avatar.tab.image')}</span>
            </button>
            <button
              type="button"
              className="zv-avatar-picker__action"
              disabled={availableImages.length === 0}
              aria-expanded={availableImages.length > 0 ? showArtifactGrid : undefined}
              onClick={() => setShowArtifactGrid((prev) => !prev)}
            >
              <Icon name="chrome.sparkles" size={14} />
              <span>{t('avatar.picker.choose')}</span>
            </button>
          </div>

          {imageUploadError ? (
            <p className="zv-avatar-picker__image-hint" role="alert">
              {imageUploadError}
            </p>
          ) : null}

          {showArtifactGrid && availableImages.length > 0 ? (
            <div className="zv-avatar-picker__grid zv-avatar-picker__grid--presets" role="group" aria-label={t('avatar.picker.choose')}>
              {availableImages.map((option) => {
                const selected = imageArtifactId === option.artifactId;
                const resolved = resolveImage?.(option.artifactId) ?? option.previewUrl ?? null;
                return (
                  <button
                    key={option.artifactId}
                    type="button"
                    className={cx(
                      'zv-avatar-picker__option',
                      'zv-avatar-picker__option--preset',
                      selected && 'is-selected',
                    )}
                    aria-pressed={selected}
                    onClick={() => onChange(`image:${option.artifactId}`)}
                  >
                    <span className="zv-avatar-picker__option-art" aria-hidden="true">
                      {resolved ? (
                        <img
                          src={resolved}
                          alt={option.title}
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      ) : (
                        <Icon name="chrome.photo" size={18} />
                      )}
                    </span>
                    <span className="zv-avatar-picker__option-name">{option.title}</span>
                    {selected ? (
                      <span className="zv-avatar-picker__option-check" aria-hidden="true">
                        <Icon name="chrome.check" size={11} stroke={2.4} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {imageArtifactId ? (
            <div className="zv-avatar-picker__current-image">
              <Icon name="chrome.photo" size={14} />
              <code className="zv-avatar-picker__current-image-id">{imageArtifactId}</code>
            </div>
          ) : null}
        </div>
      </div>

      {onReset ? (
        <div className="zv-avatar-picker__footer">
          <button
            type="button"
            className="zv-avatar-picker__reset"
            onClick={() => onReset()}
            disabled={!value}
          >
            <Icon name="chrome.refresh" size={13} />
            <span>{t('action.reset')}</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
