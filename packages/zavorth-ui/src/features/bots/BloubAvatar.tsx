import React, { useMemo } from 'react';

export type BloubShape = 'diamond' | 'cloud' | 'squircle' | 'crystal' | 'circle' | 'hexagon';
export type BloubMood = 'idle' | 'happy' | 'curious' | 'focused' | 'wink' | 'glasses' | 'sleepy' | 'waiting';

export interface BloubAvatarProps {
  readonly size?: number | undefined;
  readonly name?: string | undefined;
  readonly shape?: BloubShape | string | undefined;
  readonly color?: string | undefined;
  readonly mood?: BloubMood | undefined;
  readonly isWorking?: boolean | undefined;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
}

export const OPENBOT_SWATCHES = [
  { id: 'orange', label: 'Atlas Orange', hex: '#f97316' },
  { id: 'purple', label: 'Pulse Purple', hex: '#8b5cf6' },
  { id: 'emerald', label: 'Forge Green', hex: '#10b981' },
  { id: 'azure', label: 'Scout Blue', hex: '#0ea5e9' },
  { id: 'rose', label: 'Coral Rose', hex: '#f43f5e' },
  { id: 'amber', label: 'Solar Amber', hex: '#f59e0b' },
  { id: 'lime', label: 'Neon Lime', hex: '#84cc16' },
  { id: 'cyan', label: 'Teal Cyan', hex: '#06b6d4' },
  { id: 'indigo', label: 'Deep Indigo', hex: '#6366f1' },
  { id: 'magenta', label: 'Vibrant Magenta', hex: '#d946ef' },
  { id: 'navy', label: 'Midnight Navy', hex: '#1e3a8a' },
  { id: 'pink', label: 'Blush Pink', hex: '#ec4899' },
  { id: 'wine', label: 'Vintage Wine', hex: '#881337' },
  { id: 'brown', label: 'Warm Brown', hex: '#78350f' },
  { id: 'sand', label: 'Desert Sand', hex: '#d6b98c' },
  { id: 'slate', label: 'Obsidian Slate', hex: '#475569' },
  { id: 'grey', label: 'Neutral Grey', hex: '#64748b' },
] as const;

export const BloubAvatar: React.FC<BloubAvatarProps> = ({
  size = 40,
  name = 'agent',
  shape = 'squircle',
  color = '#10b981',
  mood = 'idle',
  isWorking = false,
  className = '',
  title,
}) => {
  const resolvedColor = color || '#10b981';

  // Render authentic OpenBot SVG shapes
  const renderShapeBody = () => {
    switch (shape) {
      // Atlas: Rotated rounded diamond / rhombus
      case 'diamond':
        return (
          <rect
            x="7"
            y="7"
            width="26"
            height="26"
            rx="7"
            transform="rotate(45 20 20)"
            fill={resolvedColor}
          />
        );

      // Pulse: 5-lobed soft fluffy cloud
      case 'cloud':
        return (
          <path
            d="M 12 28 A 7 7 0 0 1 8 18 A 8 8 0 0 1 20 10 A 9 9 0 0 1 32 17 A 7 7 0 0 1 30 28 A 6 6 0 0 1 20 31 A 6 6 0 0 1 12 28 Z"
            fill={resolvedColor}
          />
        );

      // Scout: Crystal / vertical facet diamond
      case 'crystal':
        return (
          <path
            d="M 20 4 C 23 4 33 14 34 20 C 35 26 25 36 20 36 C 15 36 5 26 6 20 C 7 14 17 4 20 4 Z"
            fill={resolvedColor}
          />
        );

      // Hexagon with rounded corners
      case 'hexagon':
        return (
          <path
            d="M 20 5 L 33 12.5 C 34.5 13.5 34.5 15.5 33 16.5 L 20 35 C 19 36 17 36 16 35 L 7 16.5 C 5.5 15.5 5.5 13.5 7 12.5 Z"
            fill={resolvedColor}
          />
        );

      case 'circle':
        return <circle cx="20" cy="20" r="16" fill={resolvedColor} />;

      // Forge: Soft curved squircle
      case 'squircle':
      default:
        return <rect x="5" y="5" width="30" height="30" rx="9" fill={resolvedColor} />;
    }
  };

  // Eyes with specular highlights and blinking
  const renderEyes = () => {
    if (mood === 'sleepy') {
      return (
        <g stroke="#0f172a" strokeWidth="2" strokeLinecap="round" fill="none">
          <path d="M 13 20 Q 16 23 19 20" />
          <path d="M 21 20 Q 24 23 27 20" />
        </g>
      );
    }

    if (mood === 'wink') {
      return (
        <g>
          {/* Left open eye */}
          <circle cx="15.5" cy="19" r="2.8" fill="#0f172a" />
          <circle cx="16.5" cy="18" r="1.1" fill="#ffffff" />
          {/* Right winking eye */}
          <path d="M 22.5 19 Q 25 16 27.5 19" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
      );
    }

    if (mood === 'glasses') {
      return (
        <g>
          <rect x="11" y="16" width="7" height="6" rx="1.5" fill="none" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="22" y="16" width="7" height="6" rx="1.5" fill="none" stroke="#0f172a" strokeWidth="1.8" />
          <line x1="18" y1="19" x2="22" y2="19" stroke="#0f172a" strokeWidth="1.8" />
          <circle cx="14.5" cy="19" r="1.8" fill="#0f172a" />
          <circle cx="25.5" cy="19" r="1.8" fill="#0f172a" />
        </g>
      );
    }

    if (mood === 'happy') {
      return (
        <g>
          <circle cx="15" cy="18.5" r="2.8" fill="#0f172a" />
          <circle cx="16" cy="17.5" r="1.1" fill="#ffffff" />
          <circle cx="25" cy="18.5" r="2.8" fill="#0f172a" />
          <circle cx="26" cy="17.5" r="1.1" fill="#ffffff" />
          <path d="M 16.5 24 Q 20 27.5 23.5 24" stroke="#0f172a" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        </g>
      );
    }

    // Default curious / focused eyes
    return (
      <g className={isWorking ? 'animate-pulse' : 'bloub-eyes-blink'}>
        <circle cx="15" cy="19" r="2.9" fill="#0f172a" />
        <circle cx="16.2" cy="17.8" r="1.1" fill="#ffffff" />
        <circle cx="25" cy="19" r="2.9" fill="#0f172a" />
        <circle cx="26.2" cy="17.8" r="1.1" fill="#ffffff" />
      </g>
    );
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      title={title || name}
      data-testid="bloub-avatar"
    >
      <svg
        viewBox="0 0 40 40"
        width={size}
        height={size}
        className="overflow-visible drop-shadow-sm transition-transform duration-200 hover:scale-105"
      >
        {renderShapeBody()}
        {renderEyes()}
      </svg>

      <style>{`
        @keyframes bloub-blink {
          0%, 94%, 98%, 100% {
            transform: scaleY(1);
          }
          96% {
            transform: scaleY(0.1);
          }
        }
        .bloub-eyes-blink {
          transform-origin: 20px 19px;
          animation: bloub-blink 4.2s infinite ease-in-out;
        }
      `}</style>
    </div>
  );
};
