/*
 * The assistant's face.
 *
 * One component, every surface. It reads the compact value — emoji, preset
 * or image artifact — and renders what that value honestly says. When the
 * value cannot be read, it renders the assistant's initials rather than a
 * broken picture or a placeholder that lies.
 */

import React, { useId, useMemo } from 'react';
import { cx } from '../../utils/cx';
import { findAvatarPreset } from './avatarPresets';
import {
  assistantAvatarInitials,
  avatarToneIndex,
  parseAssistantAvatarValue,
} from './avatarValue';

/** The sizes the product renders an assistant avatar at. */
export type AssistantAvatarSize = 24 | 32 | 40 | 64;

/** How many curated backgrounds an emoji or a monogram can land on. */
export const AVATAR_TONE_COUNT = 8;

export interface AssistantAvatarProps {
  /** The compact value: `emoji:<char>`, `preset:<id>` or `image:<artifactId>`. */
  readonly value?: string | null | undefined;
  /** The assistant's name — the alt text, and the source of the initials. */
  readonly name: string;
  /** Rendered size in pixels. Defaults to 32. */
  readonly size?: AssistantAvatarSize | undefined;
  /** Extra class names on the wrapper. */
  readonly className?: string | undefined;
  /** Accessible name and native tooltip. Falls back to the assistant's name. */
  readonly title?: string | undefined;
  /**
   * Resolves an image artifact to a URL.
   *
   * The package never reaches for the artifact store itself: the host owns
   * where its artifacts live. When no resolver is given — or when it cannot
   * find the artifact — the avatar falls back to the initials.
   */
  readonly resolveImage?: ((artifactId: string) => string | null | undefined) | undefined;
}

/**
 * Renders the assistant's avatar.
 *
 * The wrapper never carries a role of its own: the element inside does, so
 * that an image avatar is announced as an image and a drawn avatar is
 * announced as a picture with a name.
 */
export function AssistantAvatar({
  value,
  name,
  size = 32,
  className = '',
  title,
  resolveImage,
}: AssistantAvatarProps): React.ReactElement {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const parsed = useMemo(() => parseAssistantAvatarValue(value), [value]);
  const initials = useMemo(() => assistantAvatarInitials(name), [name]);

  const trimmedName = name.trim();
  const trimmedTitle = title?.trim() ?? '';
  const tooltip = trimmedTitle || trimmedName || undefined;

  const rootClass = cx(
    'zv-assistant-avatar',
    `zv-assistant-avatar--${size}`,
    className,
  );

  // An image artifact: the host resolves it, and the picture speaks for itself.
  if (parsed?.kind === 'image') {
    const source = resolveImage?.(parsed.payload) ?? null;
    if (source) {
      return (
        <span className={rootClass} title={tooltip}>
          <img className="zv-assistant-avatar__image" src={source} alt={trimmedTitle || trimmedName} />
        </span>
      );
    }
  }

  // An emoji on one of the curated backgrounds.
  if (parsed?.kind === 'emoji') {
    const tone = avatarToneIndex(parsed.payload, AVATAR_TONE_COUNT);
    const label = trimmedTitle || trimmedName || parsed.payload;
    return (
      <span className={cx(rootClass, `zv-avatar-tone--${tone}`)} title={tooltip}>
        <span
          role="img"
          aria-label={label}
          className="zv-assistant-avatar__emoji"
        >
          {parsed.payload}
        </span>
      </span>
    );
  }

  // A bundled design.
  if (parsed?.kind === 'preset') {
    const preset = findAvatarPreset(parsed.payload);
    if (preset) {
      const label = trimmedTitle || trimmedName || preset.name;
      return (
        <span className={rootClass} title={tooltip}>
          <span role="img" aria-label={label} className="zv-assistant-avatar__preset">
            {preset.render(uid)}
          </span>
        </span>
      );
    }
  }

  // Everything else: the initials.
  const tone = avatarToneIndex(trimmedName || 'zavorth', AVATAR_TONE_COUNT);
  const label = trimmedTitle || trimmedName || initials;
  return (
    <span className={cx(rootClass, `zv-avatar-tone--${tone}`)} title={tooltip}>
      <span
        role={label ? 'img' : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
        className="zv-assistant-avatar__initials"
      >
        {initials}
      </span>
    </span>
  );
}
