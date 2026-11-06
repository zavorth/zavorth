import React from 'react';

export type MascotMood = 'idle' | 'thinking' | 'governing' | 'alert';

export interface ZavorthMascotProps {
  readonly mood?: MascotMood;
  readonly size?: number;
  readonly className?: string;
}

export const ZavorthMascot: React.FC<ZavorthMascotProps> = ({
  mood = 'idle',
  size = 48,
  className = '',
}) => {
  const getEyeExpression = () => {
    switch (mood) {
      case 'thinking':
        return (
          <>
            <circle cx="16" cy="18" r="2.5" fill="#090a0f" />
            <circle cx="26" cy="18" r="2" fill="#090a0f" />
            <path d="M14 13 L19 14" stroke="#090a0f" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M28 14 L23 14" stroke="#090a0f" strokeWidth="1.5" strokeLinecap="round" />
          </>
        );
      case 'governing':
        return (
          <>
            <circle cx="16" cy="18" r="2.2" fill="#090a0f" />
            <circle cx="26" cy="18" r="2.2" fill="#090a0f" />
            <path d="M18 24 Q21 26 24 24" stroke="#090a0f" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </>
        );
      case 'alert':
        return (
          <>
            <circle cx="16" cy="18" r="3" fill="#f43f5e" />
            <circle cx="26" cy="18" r="3" fill="#f43f5e" />
          </>
        );
      default:
        return (
          <>
            <circle cx="16" cy="18" r="2.2" fill="#090a0f" />
            <circle cx="26" cy="18" r="2.2" fill="#090a0f" />
            <circle cx="17" cy="17" r="0.8" fill="#ffffff" />
            <circle cx="27" cy="17" r="0.8" fill="#ffffff" />
            <path d="M19 23 Q21 24.5 23 23" stroke="#090a0f" strokeWidth="1.2" fill="none" strokeLinecap="round" />
          </>
        );
    }
  };

  const isThinking = mood === 'thinking';

  return (
    <div
      style={{ width: `${size}px`, height: `${size}px` }}
      className={`relative inline-flex items-center justify-center ${className}`}
      aria-label={`Zavorth Mascot (${mood})`}
    >
      <svg
        viewBox="0 0 42 42"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`w-full h-full transition-transform duration-300 ${isThinking ? 'animate-pulse' : ''}`}
      >
        {/* Antenna stalk */}
        <line x1="21" y1="9" x2="21" y2="4" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
        {/* Antenna bulb */}
        <circle cx="21" cy="3.5" r="3" fill="#34d399" className={mood === 'governing' ? 'animate-ping' : ''} />
        <circle cx="21" cy="3.5" r="2" fill="#10b981" />

        {/* Head/Body Capsule */}
        <rect x="9" y="9" width="24" height="22" rx="7" fill="#10b981" />

        {/* Left Arm (raised waving or resting) */}
        <path
          d={mood === 'governing' ? 'M8 17 C4 14, 3 10, 5 7' : 'M9 18 C5 19, 4 23, 6 26'}
          stroke="#10b981"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Right Arm */}
        <path
          d="M33 18 C37 19, 38 23, 36 26"
          stroke="#10b981"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Feet / Legs */}
        <rect x="13" y="30" width="4" height="5" rx="2" fill="#059669" />
        <rect x="25" y="30" width="4" height="5" rx="2" fill="#059669" />

        {/* Face Visor / Display area */}
        <rect x="12" y="13" width="18" height="12" rx="4" fill="#34d399" />

        {/* Eyes & Mouth expressions */}
        {getEyeExpression()}
      </svg>
    </div>
  );
};
