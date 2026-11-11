import React, { useId } from 'react';

export type BloubShape =
  | 'diamond'
  | 'cloud'
  | 'squircle'
  | 'crystal'
  | 'circle'
  | 'hexagon'
  | 'blob'
  | 'pill'
  | 'drop';

export type BloubMood =
  | 'idle'
  | 'happy'
  | 'curious'
  | 'focused'
  | 'wink'
  | 'glasses'
  | 'sleepy'
  | 'waiting';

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
  const gradientId = useId().replace(/:/g, '_');
  const resolvedColor = color || '#10b981';

  // Authentic procedural SVG silhouettes with proportional safe margins
  const renderShapeBody = () => {
    switch (shape) {
      // Atlas: Perfectly rounded rotated diamond / rhombus with generous safe margins
      case 'diamond':
        return (
          <rect
            x="8.5"
            y="8.5"
            width="23"
            height="23"
            rx="6.5"
            transform="rotate(45 20 20)"
            fill={resolvedColor}
          />
        );

      // Pulse: Soft 5-lobed organic cloud
      case 'cloud':
        return (
          <path
            d="M 13 28 C 9 28 6 25 6 21 C 6 17 9 14.5 13 14.5 C 14.2 10.5 17.5 8 21.5 8 C 26 8 29.5 11 30.5 15 C 33.5 15.5 35.5 18 35.5 21 C 35.5 24.5 33 28 29 28 Z"
            fill={resolvedColor}
          />
        );

      // Scout: Vertical faceted crystal gem
      case 'crystal':
        return (
          <path
            d="M 20 4.5 C 22.5 4.5 31.5 13.5 32.5 19.5 C 33.5 25.5 24.5 35 20 35 C 15.5 35 6.5 25.5 7.5 19.5 C 8.5 13.5 17.5 4.5 20 4.5 Z"
            fill={resolvedColor}
          />
        );

      // Hexagon with rounded vertex bevels
      case 'hexagon':
        return (
          <path
            d="M 20 5 L 32 12 C 33.5 13 33.5 15 32 16 L 20 34 C 19 35 17 35 16 34 L 8 16 C 6.5 15 6.5 13 8 12 Z"
            fill={resolvedColor}
          />
        );

      // Hermes Capsule Pill
      case 'pill':
        return <rect x="3" y="10" width="34" height="20" rx="10" fill={resolvedColor} />;

      // Water droplet silhouette
      case 'drop':
        return (
          <path
            d="M 20 4.5 C 20 4.5 8 19 8 26 A 12 11.5 0 0 0 32 26 C 32 19 20 4.5 20 4.5 Z"
            fill={resolvedColor}
          />
        );

      // Organic fluid blob
      case 'blob':
        return (
          <path
            d="M 20 5 C 27 4.5 35 11 34.5 19 C 34 27 27 35 19 34.5 C 11 34 5 28 5.5 19 C 6 11 13 5.5 20 5 Z"
            fill={resolvedColor}
          />
        );

      case 'circle':
        return <circle cx="20" cy="20" r="15" fill={resolvedColor} />;

      // Forge: Soft curved squircle
      case 'squircle':
      default:
        return <rect x="5.5" y="5.5" width="29" height="29" rx="8.5" fill={resolvedColor} />;
    }
  };

  // Expressive eyes with specular light reflections
  const renderFace = () => {
    if (mood === 'sleepy') {
      return (
        <g stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M 12.5 20 Q 15.5 23 18.5 20" />
          <path d="M 21.5 20 Q 24.5 23 27.5 20" />
        </g>
      );
    }

    if (mood === 'wink') {
      return (
        <g>
          {/* Left open eye */}
          <circle cx="15" cy="18.5" r="3" fill="#0f172a" />
          <circle cx="16.2" cy="17.3" r="1.15" fill="#ffffff" />
          <circle cx="14.2" cy="19.3" r="0.55" fill="#ffffff" />
          {/* Right winking eye */}
          <path d="M 22 18.5 Q 25 15.5 28 18.5" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          {/* Smile */}
          <path d="M 18 23.5 Q 20 25.8 22 23.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.8" />
        </g>
      );
    }

    if (mood === 'glasses') {
      return (
        <g>
          <rect x="11" y="15.5" width="7" height="6" rx="1.8" fill="none" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="22" y="15.5" width="7" height="6" rx="1.8" fill="none" stroke="#0f172a" strokeWidth="1.8" />
          <line x1="18" y1="18.5" x2="22" y2="18.5" stroke="#0f172a" strokeWidth="1.8" />
          <circle cx="14.5" cy="18.5" r="1.8" fill="#0f172a" />
          <circle cx="25.5" cy="18.5" r="1.8" fill="#0f172a" />
          <circle cx="15.2" cy="17.8" r="0.6" fill="#ffffff" />
          <circle cx="26.2" cy="17.8" r="0.6" fill="#ffffff" />
        </g>
      );
    }

    if (mood === 'happy') {
      return (
        <g>
          <g className="bloub-eyes-blink">
            <circle cx="14.5" cy="18" r="3" fill="#0f172a" />
            <circle cx="15.8" cy="16.8" r="1.2" fill="#ffffff" />
            <circle cx="13.8" cy="18.8" r="0.6" fill="#ffffff" />
            <circle cx="25.5" cy="18" r="3" fill="#0f172a" />
            <circle cx="26.8" cy="16.8" r="1.2" fill="#ffffff" />
            <circle cx="24.8" cy="18.8" r="0.6" fill="#ffffff" />
          </g>
          {/* Happy open smile */}
          <path d="M 16.5 23 Q 20 27 23.5 23" stroke="#0f172a" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          {/* Rosy blush cheeks */}
          <ellipse cx="10" cy="21.5" rx="2.5" ry="1.5" fill="#ff4d79" opacity="0.35" />
          <ellipse cx="30" cy="21.5" rx="2.5" ry="1.5" fill="#ff4d79" opacity="0.35" />
        </g>
      );
    }

    if (mood === 'focused') {
      return (
        <g>
          <g className="bloub-eyes-blink">
            {/* Focused attentive pupils */}
            <circle cx="14.5" cy="18.5" r="2.8" fill="#0f172a" />
            <circle cx="15.6" cy="17.5" r="1.1" fill="#ffffff" />
            <circle cx="25.5" cy="18.5" r="2.8" fill="#0f172a" />
            <circle cx="26.6" cy="17.5" r="1.1" fill="#ffffff" />
          </g>
          {/* Determinate brow focus lines */}
          <path d="M 12 14.5 L 17 15.5" stroke="#0f172a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M 28 14.5 L 23 15.5" stroke="#0f172a" strokeWidth="1.4" strokeLinecap="round" />
          {/* Focused mouth */}
          <line x1="18" y1="23.5" x2="22" y2="23.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
        </g>
      );
    }

    // Default: living curious / attentive eyes with double glint, cute blush & gentle smile
    return (
      <g>
        <g className={isWorking ? 'bloub-eyes-working' : 'bloub-eyes-blink'}>
          <circle cx="14.5" cy="18.5" r="3" fill="#0f172a" />
          <circle cx="15.8" cy="17.3" r="1.2" fill="#ffffff" />
          <circle cx="13.8" cy="19.3" r="0.6" fill="#ffffff" />

          <circle cx="25.5" cy="18.5" r="3" fill="#0f172a" />
          <circle cx="26.8" cy="17.3" r="1.2" fill="#ffffff" />
          <circle cx="24.8" cy="19.3" r="0.6" fill="#ffffff" />
        </g>

        {/* Cute subtle smile */}
        <path d="M 18 23.5 Q 20 25.8 22 23.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.75" />

        {/* Soft blush cheeks */}
        <ellipse cx="9.5" cy="21.5" rx="2.2" ry="1.3" fill="#ff4d79" opacity="0.3" />
        <ellipse cx="30.5" cy="21.5" rx="2.2" ry="1.3" fill="#ff4d79" opacity="0.3" />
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
        className="overflow-visible drop-shadow-sm transition-transform duration-300 bloub-breathe hover:scale-105"
      >
        <defs>
          {/* Subtle plush lighting gradient for depth */}
          <linearGradient id={`bloub-depth-${gradientId}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
            <stop offset="60%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.14" />
          </linearGradient>
        </defs>

        {/* Silhouette body */}
        <g>
          {renderShapeBody()}
          {/* Depth overlay */}
          <g fill={`url(#bloub-depth-${gradientId})`}>
            {renderShapeBody()}
          </g>
        </g>

        {/* Expressive face */}
        {renderFace()}

        {/* Orbit dots when working */}
        {isWorking && (
          <g className="animate-spin origin-center">
            <circle cx="20" cy="2" r="1.5" fill={resolvedColor} opacity="0.8" />
            <circle cx="38" cy="20" r="1.2" fill={resolvedColor} opacity="0.6" />
            <circle cx="20" cy="38" r="1.5" fill={resolvedColor} opacity="0.8" />
            <circle cx="2" cy="20" r="1.2" fill={resolvedColor} opacity="0.6" />
          </g>
        )}
      </svg>

      <style>{`
        @keyframes bloub-breathe {
          0%, 100% {
            transform: translateY(0) scale(1, 1);
          }
          50% {
            transform: translateY(-1.2px) scale(1.015, 0.985);
          }
        }
        @keyframes bloub-blink {
          0%, 93%, 97%, 100% {
            transform: scaleY(1);
          }
          95% {
            transform: scaleY(0.08);
          }
        }
        .bloub-breathe {
          animation: bloub-breathe 4s infinite ease-in-out;
          transform-origin: center bottom;
        }
        .bloub-eyes-blink {
          transform-origin: 20px 18.5px;
          animation: bloub-blink 3.8s infinite ease-in-out;
        }
        .bloub-eyes-working {
          animation: pulse 1.2s infinite ease-in-out;
        }
      `}</style>
    </div>
  );
};
