import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslator } from '../../i18n';
import { Icon } from '../../icons';
import { ProceduralAvatar } from './ProceduralAvatar';
import {
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  buildBodyPath,
  proposeAvatarName,
  resolveAvatarShape,
  synthesizeAvatarDna,
  type AvatarShapeId,
} from './avatarIdentity';
import './avatar.css';

/** Number of radial samples used by the archetype previews. */
const PREVIEW_SAMPLES = 36;

/**
 * Agent identity forge.
 *
 * Four things and nothing else: the agent's name, the face it gets, the
 * colours it can wear and the silhouettes it can take. Everything the
 * operator needs to forge an agent is on this panel; everything else is
 * noise.
 *
 * The component is fully controlled: `color` and `shape` are `undefined`
 * when the identity is derived from the name, and an explicit value when the
 * operator pinned it. One decision lives in one place — the owner of the
 * agent.
 */
export interface AvatarForgeProps {
  /** Current agent name — also the seed of the identity. */
  readonly name: string;
  /** Current body color. `undefined` derives the color from the name. */
  readonly color?: string | undefined;
  /** Current silhouette family. `undefined` derives the silhouette from the name. */
  readonly shape?: string | undefined;
  /** Called whenever the name changes. */
  readonly onNameChange: (name: string) => void;
  /** Called with the pinned color, or `undefined` to derive it from the name. */
  readonly onColorChange: (color: string | undefined) => void;
  /** Called with the pinned silhouette, or `undefined` to derive it from the name. */
  readonly onShapeChange: (shape: AvatarShapeId | undefined) => void;
  /** Extra class names on the wrapper. */
  readonly className?: string | undefined;
}

export function AvatarForge({
  name,
  color,
  shape,
  onNameChange,
  onColorChange,
  onShapeChange,
  className = '',
}: AvatarForgeProps): React.ReactElement {
  const t = useTranslator();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const proposalNonce = useRef(0);

  const pinnedShape = resolveAvatarShape(shape);
  const dna = useMemo(
    () => synthesizeAvatarDna(name, { color, shape: pinnedShape }),
    [name, color, pinnedShape],
  );

  const handleNameChange = useCallback(
    (value: string) => {
      // A new name is a new identity: the pinned color and silhouette go back
      // to the values derived from the name.
      onNameChange(value);
      onColorChange(undefined);
      onShapeChange(undefined);
    },
    [onNameChange, onColorChange, onShapeChange],
  );

  const handleRandomize = useCallback(() => {
    proposalNonce.current += 1;
    handleNameChange(proposeAvatarName(proposalNonce.current));
  }, [handleNameChange]);

  const handleStageClick = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.classList.remove('zv-avatar--pop');
    void stage.offsetWidth;
    stage.classList.add('zv-avatar--pop');
  }, []);

  /**
   * Selecting the value that is already active releases it.
   *
   * Pinning is a choice and unpinning is the same choice reversed — the
   * operator never has to hunt for a "reset" control.
   */
  const handleColorSelect = useCallback(
    (hex: string) => {
      onColorChange(color?.toLowerCase() === hex.toLowerCase() ? undefined : hex);
    },
    [color, onColorChange],
  );

  const handleShapeSelect = useCallback(
    (archetype: AvatarShapeId) => {
      onShapeChange(pinnedShape === archetype ? undefined : archetype);
    },
    [pinnedShape, onShapeChange],
  );

  return (
    <div className={`zv-forge ${className}`.trim()}>
      {/* The face the agent will wear. */}
      <div className="zv-forge__stage">
        <div
          ref={stageRef}
          className="zv-forge__plate"
          onClick={handleStageClick}
          data-testid="forge-stage"
        >
          <ProceduralAvatar
            name={dna.name}
            color={dna.color}
            shape={dna.primaryShape}
            size={124}
            interactive
            motion="stage"
          />
        </div>
      </div>

      {/* Name — the seed of everything else. */}
      <div className="zv-forge__field">
        <label htmlFor="forge-name" className="zv-forge__label">
          {t('bots.avatar.nameLabel')}
        </label>
        <div className="zv-forge__input-row">
          <input
            id="forge-name"
            type="text"
            value={name}
            onChange={(event) => handleNameChange(event.target.value)}
            placeholder={t('bots.avatar.namePlaceholder')}
            className="zv-forge__input"
            autoFocus
          />
          <button
            type="button"
            onClick={handleRandomize}
            title={t('bots.avatar.randomize')}
            className="zv-forge__btn-icon"
          >
            <Icon name="chrome.dice" size={14} />
          </button>
        </div>
      </div>

      {/* Colors the agent can wear. */}
      <div className="zv-forge__field">
        <div className="zv-forge__field-head">
          <span className="zv-forge__label">{t('bots.avatar.colorLabel')}</span>
          <span className="zv-forge__value">
            {color === undefined ? t('bots.avatar.derived') : dna.color.toUpperCase()}
          </span>
        </div>
        <div className="zv-forge__swatch-row" role="group" aria-label={t('bots.avatar.colorLabel')}>
          {AVATAR_PALETTE.map((swatch) => {
            const isSelected = color?.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.id}
                type="button"
                onClick={() => handleColorSelect(swatch.hex)}
                title={
                  isSelected
                    ? t('bots.avatar.unpin')
                    : t(`bots.avatar.color.${swatch.id}`)
                }
                aria-pressed={isSelected}
                className={`zv-forge__swatch ${isSelected ? 'zv-forge__swatch--active' : ''}`}
                style={{ backgroundColor: swatch.hex }}
              />
            );
          })}
        </div>
      </div>

      {/* Silhouettes the agent can take. */}
      <div className="zv-forge__field">
        <div className="zv-forge__field-head">
          <span className="zv-forge__label">{t('bots.avatar.shapeLabel')}</span>
          <span className="zv-forge__value">
            {pinnedShape === undefined
              ? t('bots.avatar.derived')
              : t(`bots.avatar.shape.${pinnedShape}`)}
          </span>
        </div>
        <div className="zv-forge__shape-row" role="group" aria-label={t('bots.avatar.shapeLabel')}>
          {AVATAR_SHAPE_IDS.map((archetype) => {
            const isSelected = pinnedShape === archetype;
            const previewDna = synthesizeAvatarDna('preview', {
              color: dna.color,
              shape: archetype,
            });
            const previewPath = buildBodyPath(previewDna, PREVIEW_SAMPLES);
            return (
              <button
                key={archetype}
                type="button"
                onClick={() => handleShapeSelect(archetype)}
                title={
                  isSelected ? t('bots.avatar.unpin') : t(`bots.avatar.shape.${archetype}`)
                }
                aria-pressed={isSelected}
                className={`zv-forge__shape-btn ${isSelected ? 'zv-forge__shape-btn--active' : ''}`}
              >
                <svg viewBox="0 0 100 100" className="zv-forge__shape-preview">
                  <path d={previewPath} fill="currentColor" />
                </svg>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
