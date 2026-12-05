/*
 * The original Zavorth designs.
 *
 * Eight faces, drawn rather than borrowed: no icon set, no stock art, no
 * emoji. Every one of them is a composition — a horizon, a prism, a crest,
 * a sprout — painted with the product's own tokens, so the gallery reads the
 * same in light and in dark.
 *
 * The identifiers are lower case and hyphenated because the onboarding
 * contract accepts exactly that shape for `preset:<id>`.
 */

import { createElement, type ReactElement, type ReactNode } from 'react';
import { cx } from '../../utils/cx';

/** One designed face. */
export interface AvatarPreset {
  /** The identifier the compact value carries. Lower case, hyphenated. */
  readonly id: string;
  /**
   * The product name of the design.
   *
   * A preset name is a product name, not a sentence: it stays the same in
   * every language, the way a font name does.
   */
  readonly name: string;
  /** Draws the design. The uid keeps the gradient references unique. */
  readonly render: (uid: string) => ReactElement;
}

/**
 * The frame every design shares: a full-bleed field and a place for the
 * drawing itself.
 */
function Frame({
  uid,
  id,
  children,
}: {
  uid: string;
  id: string;
  children: ReactNode;
}): ReactElement {
  return createElement(
    'svg',
    {
      viewBox: '0 0 64 64',
      preserveAspectRatio: 'xMidYMid slice',
      className: cx('zv-avatar-preset', `zv-avatar-preset--${id}`),
      'aria-hidden': true,
      focusable: false,
    },
    <defs>
      <linearGradient id={`${uid}-field`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" className="zv-avatar-preset__field-from" />
        <stop offset="100%" className="zv-avatar-preset__field-to" />
      </linearGradient>
    </defs>,
    <rect width="64" height="64" fill={`url(#${uid}-field)`} />,
    children,
  );
}

/** The block pattern of the cipher design. */
const CIPHER_GRID: readonly (readonly ('on' | 'off')[])[] = [
  ['on', 'on', 'on'],
  ['off', 'on', 'off'],
  ['on', 'on', 'on'],
];

/** The petals of the bloom, in degrees around the heart. */
const BLOOM_PETALS: readonly number[] = [0, 72, 144, 216, 288];

/**
 * Aurora — the northern lights over a ridge.
 */
const aurora: AvatarPreset = {
  id: 'aurora',
  name: 'Aurora',
  render: (uid) => (
    <Frame uid={uid} id="aurora">
      <g className="zv-avatar-preset__stars">
        <circle cx="11" cy="13" r="1.2" />
        <circle cx="25" cy="8" r="0.9" />
        <circle cx="45" cy="15" r="1.1" />
        <circle cx="56" cy="10" r="0.8" />
        <circle cx="36" cy="21" r="0.7" />
      </g>
      <path
        className="zv-avatar-preset__band zv-avatar-preset__band--a"
        d="M-6 42 C 12 26, 26 46, 44 30 S 66 20, 70 24"
      />
      <path
        className="zv-avatar-preset__band zv-avatar-preset__band--b"
        d="M-6 33 C 14 19, 30 38, 48 24 S 66 14, 70 18"
      />
      <path
        className="zv-avatar-preset__band zv-avatar-preset__band--c"
        d="M-6 48 C 16 38, 28 52, 46 40 S 66 34, 70 38"
      />
      <path
        className="zv-avatar-preset__ridge"
        d="M0 64 L0 53 L11 45 L23 53 L35 43 L49 55 L59 49 L64 53 L64 64 Z"
      />
    </Frame>
  ),
};

/**
 * Beacon — a lantern on a tower, answering the dark.
 */
const beacon: AvatarPreset = {
  id: 'beacon',
  name: 'Beacon',
  render: (uid) => (
    <Frame uid={uid} id="beacon">
      <circle className="zv-avatar-preset__halo" cx="32" cy="20" r="14" />
      <path className="zv-avatar-preset__ray" d="M16 11 L24 17" />
      <path className="zv-avatar-preset__ray" d="M48 11 L40 17" />
      <path className="zv-avatar-preset__ray" d="M32 2 L32 8" />
      <path className="zv-avatar-preset__lantern" d="M32 10 L40 20 L32 30 L24 20 Z" />
      <path className="zv-avatar-preset__tower" d="M25 32 L28 52 L36 52 L39 32 Z" />
      <path className="zv-avatar-preset__base" d="M19 60 L45 60 L41 52 L23 52 Z" />
    </Frame>
  ),
};

/**
 * Cipher — a glyph matrix that reads as a letterform.
 */
const cipher: AvatarPreset = {
  id: 'cipher',
  name: 'Cipher',
  render: (uid) => (
    <Frame uid={uid} id="cipher">
      {CIPHER_GRID.map((row, y) =>
        row.map((cell, x) => (
          <rect
            key={`${x}-${y}`}
            className={cx(
              'zv-avatar-preset__cell',
              cell === 'on'
                ? 'zv-avatar-preset__cell--on'
                : 'zv-avatar-preset__cell--off',
            )}
            x={7 + x * 18}
            y={7 + y * 18}
            width="14"
            height="14"
            rx="4"
          />
        )),
      )}
    </Frame>
  ),
};

/**
 * Flora — a bloom with a lit heart.
 */
const flora: AvatarPreset = {
  id: 'flora',
  name: 'Flora',
  render: (uid) => (
    <Frame uid={uid} id="flora">
      <defs>
        <radialGradient id={`${uid}-bloom`} cx="0.5" cy="0.5" r="0.62">
          <stop offset="0%" className="zv-avatar-preset__bloom-from" />
          <stop offset="100%" className="zv-avatar-preset__bloom-to" />
        </radialGradient>
      </defs>
      {BLOOM_PETALS.map((angle) => (
        <ellipse
          key={angle}
          className="zv-avatar-preset__petal"
          cx="32"
          cy="19"
          rx="5.5"
          ry="12"
          fill={`url(#${uid}-bloom)`}
          transform={`rotate(${angle} 32 32)`}
        />
      ))}
      <circle className="zv-avatar-preset__heart" cx="32" cy="32" r="6.5" />
    </Frame>
  ),
};

/**
 * Nexus — a mesh with one hub.
 */
const nexus: AvatarPreset = {
  id: 'nexus',
  name: 'Nexus',
  render: (uid) => (
    <Frame uid={uid} id="nexus">
      <g className="zv-avatar-preset__links">
        <path d="M13 17 L31 9" />
        <path d="M31 9 L51 15" />
        <path d="M13 17 L19 43" />
        <path d="M19 43 L43 47" />
        <path d="M43 47 L51 15" />
        <path d="M13 17 L32 29" />
        <path d="M51 15 L32 29" />
        <path d="M19 43 L32 29" />
        <path d="M43 47 L32 29" />
      </g>
      <g className="zv-avatar-preset__nodes">
        <circle cx="13" cy="17" r="2.6" />
        <circle cx="31" cy="9" r="2.6" />
        <circle cx="51" cy="15" r="2.6" />
        <circle cx="19" cy="43" r="2.6" />
        <circle cx="43" cy="47" r="2.6" />
      </g>
      <circle className="zv-avatar-preset__hub-ring" cx="32" cy="29" r="9" />
      <circle className="zv-avatar-preset__hub" cx="32" cy="29" r="4.6" />
    </Frame>
  ),
};

/**
 * Prism — one beam in, a spectrum out.
 */
const prism: AvatarPreset = {
  id: 'prism',
  name: 'Prism',
  render: (uid) => (
    <Frame uid={uid} id="prism">
      <path className="zv-avatar-preset__beam" d="M0 30 L22.5 30" />
      <path className="zv-avatar-preset__beam" d="M22.5 30 L41.5 30" />
      <path
        className="zv-avatar-preset__spectrum zv-avatar-preset__spectrum--a"
        d="M41.5 30 L64 17"
      />
      <path
        className="zv-avatar-preset__spectrum zv-avatar-preset__spectrum--b"
        d="M41.5 30 L64 30"
      />
      <path
        className="zv-avatar-preset__spectrum zv-avatar-preset__spectrum--c"
        d="M41.5 30 L64 43"
      />
      <path className="zv-avatar-preset__prism-shape" d="M32 12 L52 50 L12 50 Z" />
    </Frame>
  ),
};

/**
 * Sentinel — a crest with a seam down the middle.
 */
const sentinel: AvatarPreset = {
  id: 'sentinel',
  name: 'Sentinel',
  render: (uid) => (
    <Frame uid={uid} id="sentinel">
      <path
        className="zv-avatar-preset__crest"
        d="M32 6 L54 14 V32 C54 45 44 55 32 60 C20 55 10 45 10 32 V14 Z"
      />
      <path className="zv-avatar-preset__seam" d="M32 17 L32 48" />
      <path className="zv-avatar-preset__chevron" d="M23 34 L32 25 L41 34" />
    </Frame>
  ),
};

/**
 * Verdant — the sprout, the oldest mark of a thing that grows.
 */
const verdant: AvatarPreset = {
  id: 'verdant',
  name: 'Verdant',
  render: (uid) => (
    <Frame uid={uid} id="verdant">
      <circle className="zv-avatar-preset__bud-glow" cx="32" cy="24" r="9" />
      <path className="zv-avatar-preset__stem" d="M32 58 C 32 46, 30 38, 32 28" />
      <path
        className="zv-avatar-preset__leaf zv-avatar-preset__leaf--a"
        d="M32 44 C 22 44, 15 38, 15 29 C 26 28, 32 35, 32 44 Z"
      />
      <path
        className="zv-avatar-preset__leaf zv-avatar-preset__leaf--b"
        d="M32 35 C 42 35, 49 29, 49 20 C 39 19, 32 25, 32 35 Z"
      />
      <circle className="zv-avatar-preset__bud" cx="32" cy="24" r="4" />
    </Frame>
  ),
};

/** Every design, in the order the gallery shows them. */
export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  aurora,
  beacon,
  cipher,
  flora,
  nexus,
  prism,
  sentinel,
  verdant,
];

/** The identifiers of every design, for validation and for tests. */
export const AVATAR_PRESET_IDS: readonly string[] = AVATAR_PRESETS.map((preset) => preset.id);

/** Finds a design by identifier. Returns `null` for an unknown identifier. */
export function findAvatarPreset(id: string): AvatarPreset | null {
  return AVATAR_PRESETS.find((preset) => preset.id === id) ?? null;
}
