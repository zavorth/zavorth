import React, { useMemo } from 'react';

export type BotFaceShape =
  | 'circle'
  | 'squircle'
  | 'pill'
  | 'triangle'
  | 'hexagon'
  | 'cloud'
  | 'drop'
  | 'cube';

export type BotFaceExpression = 'neutral' | 'smile' | 'wink' | 'glasses' | 'sleepy' | 'focused';

/**
 * 17 OpenBot / Hermes-aligned color choices:
 * Hues (Red, Orange, Yellow, Lime, Green, Cyan, Blue, Indigo, Violet, Magenta)
 * + Presets (Sky, Navy, Pink, Wine, Brown, Sand, Grey)
 */
export const BOT_AVATAR_PALETTE: readonly { readonly id: string; readonly label: string; readonly hex: string }[] = [
  { id: 'red', label: 'Red', hex: '#ef4444' },
  { id: 'orange', label: 'Orange', hex: '#f97316' },
  { id: 'yellow', label: 'Yellow', hex: '#eab308' },
  { id: 'lime', label: 'Lime', hex: '#84cc16' },
  { id: 'green', label: 'Green', hex: '#10b981' },
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4' },
  { id: 'sky', label: 'Sky', hex: '#38bdf8' },
  { id: 'blue', label: 'Blue', hex: '#3b82f6' },
  { id: 'navy', label: 'Navy', hex: '#1e3a8a' },
  { id: 'indigo', label: 'Indigo', hex: '#6366f1' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6' },
  { id: 'magenta', label: 'Magenta', hex: '#d946ef' },
  { id: 'pink', label: 'Pink', hex: '#f43f5e' },
  { id: 'wine', label: 'Wine', hex: '#881337' },
  { id: 'brown', label: 'Brown', hex: '#78350f' },
  { id: 'sand', label: 'Sand', hex: '#d6b98c' },
  { id: 'grey', label: 'Grey', hex: '#64748b' },
] as const;

export interface BotFaceProps {
  readonly size?: number | undefined;
  readonly name?: string | undefined;
  readonly shape?: BotFaceShape | string | undefined;
  readonly color?: string | undefined;
  readonly expression?: BotFaceExpression | undefined;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export const BotFace: React.FC<BotFaceProps> = ({
  size = 40,
  name = 'agent',
  shape,
  color,
  expression,
  className = '',
  title,
}) => {
  const hash = useMemo(() => hashString(name), [name]);

  const resolvedColor = useMemo(() => {
    if (color) return color;
    const item = BOT_AVATAR_PALETTE[hash % BOT_AVATAR_PALETTE.length];
    return item?.hex ?? '#3b82f6';
  }, [color, hash]);

  const resolvedShape = useMemo<BotFaceShape>(() => {
    if (shape && ['circle', 'squircle', 'pill', 'triangle', 'hexagon', 'cloud', 'drop', 'cube'].includes(shape)) {
      return shape as BotFaceShape;
    }
    const shapes: BotFaceShape[] = ['squircle', 'circle', 'pill', 'hexagon', 'triangle', 'cube', 'cloud'];
    return shapes[hash % shapes.length] ?? 'squircle';
  }, [shape, hash]);

  const resolvedExpression = useMemo<BotFaceExpression>(() => {
    if (expression) return expression;
    const expressions: BotFaceExpression[] = ['neutral', 'smile', 'wink', 'glasses', 'focused'];
    return expressions[hash % expressions.length] ?? 'neutral';
  }, [expression, hash]);

  // Determine contrasting eye color (dark vs light body)
  const eyeColor = '#0f172a';
  const eyeHighlight = '#ffffff';

  const renderShapeGeometry = () => {
    switch (resolvedShape) {
      case 'circle':
        return <circle cx="20" cy="20" r="17" fill={resolvedColor} />;
      case 'pill':
        return <rect x="3" y="8" width="34" height="24" rx="12" fill={resolvedColor} />;
      case 'triangle':
        return (
          <path
            d="M 20 4 L 36 34 L 4 34 Z"
            fill={resolvedColor}
            stroke={resolvedColor}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        );
      case 'hexagon':
        return (
          <path
            d="M 20 4 L 34 12 L 34 28 L 20 36 L 6 28 L 6 12 Z"
            fill={resolvedColor}
            stroke={resolvedColor}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        );
      case 'cube':
        return (
          <g>
            <path d="M 20 4 L 34 12 L 34 28 L 20 36 L 6 28 L 6 12 Z" fill={resolvedColor} />
            <path
              d="M 6 12 L 20 20 L 34 12 M 20 20 L 20 36"
              fill="none"
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
        );
      case 'cloud':
        return (
          <path
            d="M 12 32 A 7 7 0 0 1 10 18 A 9 9 0 0 1 29 14 A 7 7 0 0 1 31 32 Z"
            fill={resolvedColor}
          />
        );
      case 'drop':
        return (
          <path
            d="M 20 4 C 20 4 8 18 8 26 A 12 12 0 0 0 32 26 C 32 18 20 4 20 4 Z"
            fill={resolvedColor}
          />
        );
      case 'squircle':
      default:
        return <rect x="4" y="4" width="32" height="32" rx="9" fill={resolvedColor} />;
    }
  };

  const renderEyesGeometry = () => {
    switch (resolvedExpression) {
      case 'smile':
        return (
          <g>
            <circle cx="15" cy="18" r="2.5" fill={eyeColor} />
            <circle cx="16" cy="17" r="0.8" fill={eyeHighlight} />
            <circle cx="25" cy="18" r="2.5" fill={eyeColor} />
            <circle cx="26" cy="17" r="0.8" fill={eyeHighlight} />
            <path
              d="M 16 23 Q 20 27 24 23"
              fill="none"
              stroke={eyeColor}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </g>
        );
      case 'wink':
        return (
          <g>
            <circle cx="15" cy="18" r="2.5" fill={eyeColor} />
            <circle cx="16" cy="17" r="0.8" fill={eyeHighlight} />
            <path
              d="M 23 18 Q 25 15 27 18"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="20" cy="24" r="1.5" fill={eyeColor} />
          </g>
        );
      case 'glasses':
        return (
          <g>
            <rect x="11" y="15" width="7" height="6" rx="1.5" fill="none" stroke={eyeColor} strokeWidth="1.6" />
            <rect x="22" y="15" width="7" height="6" rx="1.5" fill="none" stroke={eyeColor} strokeWidth="1.6" />
            <line x1="18" y1="18" x2="22" y2="18" stroke={eyeColor} strokeWidth="1.6" />
            <circle cx="14.5" cy="18" r="1.5" fill={eyeColor} />
            <circle cx="25.5" cy="18" r="1.5" fill={eyeColor} />
            <line x1="17" y1="25" x2="23" y2="25" stroke={eyeColor} strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      case 'focused':
        return (
          <g>
            <rect x="12" y="17" width="6" height="2" rx="1" fill={eyeColor} />
            <rect x="22" y="17" width="6" height="2" rx="1" fill={eyeColor} />
            <line x1="17" y1="24" x2="23" y2="24" stroke={eyeColor} strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      case 'sleepy':
        return (
          <g>
            <path d="M 12 18 Q 15 21 18 18" fill="none" stroke={eyeColor} strokeWidth="1.6" strokeLinecap="round" />
            <path d="M 22 18 Q 25 21 28 18" fill="none" stroke={eyeColor} strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="20" cy="24" r="1.5" fill={eyeColor} opacity="0.6" />
          </g>
        );
      case 'neutral':
      default:
        return (
          <g>
            <circle cx="15" cy="18" r="2.5" fill={eyeColor} />
            <circle cx="16" cy="17" r="0.8" fill={eyeHighlight} />
            <circle cx="25" cy="18" r="2.5" fill={eyeColor} />
            <circle cx="26" cy="17" r="0.8" fill={eyeHighlight} />
            <line x1="18" y1="24" x2="22" y2="24" stroke={eyeColor} strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
    }
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      title={title || name}
      data-testid="bot-face"
    >
      <svg
        viewBox="0 0 40 40"
        width={size}
        height={size}
        className="overflow-visible drop-shadow-xs"
      >
        {renderShapeGeometry()}
        {renderEyesGeometry()}
      </svg>
    </div>
  );
};
