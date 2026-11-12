import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslator } from '../../i18n';
import { ProceduralAvatar } from './ProceduralAvatar';
import {
  AVATAR_PALETTE,
  AVATAR_SHAPE_IDS,
  buildAvatarSvg,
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
 * Triggers a browser download for a generated asset.
 */
function downloadAsset(fileName: string, mimeType: string, contents: string): void {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Agent identity forge.
 *
 * Single column, mirroring the HTML generator: a live stage, a name input
 * that morphs the avatar instantly, a color row with "Auto" and swatches,
 * and a shape row with "Auto" and the nine archetypes. No description
 * generator, no two-column grid — just the identity.
 *
 * The component is fully controlled: `color` and `shape` are `undefined`
 * when the identity is derived from the name, and an explicit value when the
 * user pinned it. One decision lives in one place — the owner of the agent.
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
  const [copied, setCopied] = useState(false);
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

  const handleCopy = useCallback(() => {
    const payload = JSON.stringify(
      {
        name: dna.name,
        color: dna.color,
        shape: dna.primaryShape,
        fingerprint: dna.fingerprint,
      },
      null,
      2,
    );
    void navigator.clipboard?.writeText(payload).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [dna]);

  const handleExportSvg = useCallback(() => {
    const safeName = (dna.name || 'zavorth-agent').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadAsset(`${safeName}-avatar.svg`, 'image/svg+xml', buildAvatarSvg(dna));
  }, [dna]);

  const handleStageClick = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.classList.remove('zv-avatar--pop');
    void stage.offsetWidth;
    stage.classList.add('zv-avatar--pop');
  }, []);

  const primaryShare = Math.round((1 - dna.shapeBlend) * 100);
  const primaryName = t(`bots.avatar.shape.${dna.primaryShape}`);
  const secondaryName = t(`bots.avatar.shape.${dna.secondaryShape}`);
  const isSingleArchetype = dna.secondaryShape === dna.primaryShape;

  return (
    <div className={`zv-forge ${className}`.trim()}>
      {/* Hero stage */}
      <div className="zv-forge__stage">
        <div
          ref={stageRef}
          className="zv-forge__stage-inner"
          onClick={handleStageClick}
          data-testid="forge-stage"
        >
          <ProceduralAvatar
            name={dna.name}
            color={dna.color}
            shape={dna.primaryShape}
            size={120}
            interactive
            motion="stage"
          />
        </div>

        {/* Telemetry */}
        <div className="zv-forge__telemetry">
          <span className="font-mono">{dna.fingerprint}</span>
          {dna.secondaryShape !== dna.primaryShape && (
            <>
              <span className="zv-forge__telemetry-sep" aria-hidden="true" />
              <span>{primaryShare}% {primaryName}</span>
            </>
          )}
        </div>
      </div>

      {/* Name input — morphs live */}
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
            🎲
          </button>
        </div>
      </div>

      {/* Color row — Auto + swatches */}
      <div className="zv-forge__field">
        <div className="flex items-center justify-between mb-1.5">
          <label className="zv-forge__label">{t('bots.avatar.colorLabel')}</label>
          <span className="zv-forge__current-hex">{dna.color.toUpperCase()}</span>
        </div>
        <div className="zv-forge__swatch-row" role="group" aria-label={t('bots.avatar.colorLabel')}>
          <button
            type="button"
            onClick={() => onColorChange(undefined)}
            title={t('bots.avatar.colorAuto', { color: dna.proceduralColor })}
            className={`zv-forge__swatch zv-forge__swatch--auto ${color === undefined ? 'zv-forge__swatch--active' : ''}`}
          >
            <span className="zv-forge__swatch-dot" style={{ backgroundColor: dna.proceduralColor }} />
            <span className="zv-forge__swatch-auto-label">{t('bots.avatar.colorAutoShort')}</span>
          </button>
          {AVATAR_PALETTE.map((swatch) => {
            const isSelected = color !== undefined && color.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.id}
                type="button"
                onClick={() => onColorChange(swatch.hex)}
                title={t(`bots.avatar.color.${swatch.id}`)}
                className={`zv-forge__swatch ${isSelected ? 'zv-forge__swatch--active' : ''}`}
                style={{ backgroundColor: swatch.hex }}
              >
                {isSelected && (
                  <svg className="zv-forge__swatch-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Shape row — Auto + archetypes */}
      <div className="zv-forge__field">
        <div className="flex items-center justify-between mb-1.5">
          <label className="zv-forge__label">{t('bots.avatar.shapeLabel')}</label>
          <span className="zv-forge__current-shape">
            {pinnedShape
              ? t(`bots.avatar.shape.${pinnedShape}`)
              : isSingleArchetype
                ? `${primaryShare}% ${primaryName}`
                : t('bots.avatar.shapeAuto', {
                    primary: primaryName,
                    secondary: secondaryName,
                    blend: primaryShare,
                    blendSecondary: 100 - primaryShare,
                  })}
          </span>
        </div>
        <div className="zv-forge__shape-row" role="group" aria-label={t('bots.avatar.shapeLabel')}>
          <button
            type="button"
            onClick={() => onShapeChange(undefined)}
            title={t('bots.avatar.shapeAutoTitle')}
            className={`zv-forge__shape-btn zv-forge__shape-btn--auto ${
              pinnedShape === undefined ? 'zv-forge__shape-btn--active' : ''
            }`}
          >
            <span className="zv-forge__shape-btn-auto">{t('bots.avatar.shapeAutoShort')}</span>
          </button>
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
                onClick={() => onShapeChange(archetype)}
                title={t(`bots.avatar.shape.${archetype}`)}
                className={`zv-forge__shape-btn ${isSelected ? 'zv-forge__shape-btn--active' : ''}`}
              >
                <svg viewBox="0 0 100 100" className="zv-forge__shape-preview">
                  <path d={previewPath} fill={dna.color} />
                  <g transform="translate(6, 4) rotate(-18 50 50)">
                    <rect x="44" y="40" width="6" height="20" rx="3" fill="#ffffff" />
                    <rect x="54" y="40" width="6" height="20" rx="3" fill="#ffffff" />
                  </g>
                </svg>
              </button>
            );
          })}
        </div>
      </div>

      {/* Actions: copy / export */}
      <div className="zv-forge__actions">
        <button
          type="button"
          onClick={handleCopy}
          title={copied ? t('bots.avatar.copied') : t('bots.avatar.copyIdentity')}
          className="zv-forge__btn zv-forge__btn--secondary"
        >
          {copied ? (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{t('bots.avatar.copied')}</span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>{t('bots.avatar.copyIdentity')}</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleExportSvg}
          title={t('bots.avatar.exportSvg')}
          className="zv-forge__btn zv-forge__btn--primary"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{t('bots.avatar.exportSvg')}</span>
        </button>
      </div>
    </div>
  );
}
