import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildBodyPath,
  buildAvatarSvg,
  NEUTRAL_GAZE,
  projectEyes,
  resolveAvatarShape,
  synthesizeAvatarDna,
  type AvatarDna,
  type AvatarGaze,
} from './avatarIdentity';

/**
 * Agent face renderer.
 *
 * The face is pure SVG: no image assets, no canvas, no injected markup. The
 * geometry comes from the identity module, which means the same agent always
 * renders the same face.
 */
export type AvatarMood =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting'
  | 'searching'
  | 'browsing'
  | 'running'
  | 'editing'
  | 'delegating'
  | 'responded'
  | 'failed'
  | 'asleep';

export interface ProceduralAvatarProps {
  /** Agent name — the seed of the identity. */
  readonly name?: string | undefined;
  /** Explicit body color. Falls back to the color derived from the seed. */
  readonly color?: string | undefined;
  /** Explicit silhouette family. Falls back to the one derived from the seed. */
  readonly shape?: string | undefined;
  /** Rendered size in pixels. */
  readonly size?: number | undefined;
  /** Make the eyes follow the pointer. */
  readonly interactive?: boolean | undefined;
  /** Track pointer across the whole window (used on Splash / Crew stage). */
  readonly trackGlobalPointer?: boolean | undefined;
  /** Motion level of the avatar. */
  readonly motion?: 'none' | 'idle' | 'stage' | undefined;
  /** Semantic mood / live activity expression. */
  readonly mood?: AvatarMood | undefined;
  /** Overlay the 3-ball hopping badge when the agent is actively working. */
  readonly showWorkingBadge?: boolean | undefined;
  /** Overlay the amber circular waiting indicator when the agent needs user input. */
  readonly showWaitingBadge?: boolean | undefined;
  /** Extra class names on the wrapper. */
  readonly className?: string | undefined;
  /** Accessible label. */
  readonly title?: string | undefined;
}

export const SidebarWorkingBallsBadge: React.FC<{ readonly className?: string }> = ({
  className = '',
}) => (
  <span
    aria-hidden="true"
    data-testid="avatar-working-balls"
    className={`zv-working-balls ${className}`.trim()}
  >
    <span className="zv-working-balls__dot zv-working-balls__dot--1" />
    <span className="zv-working-balls__dot zv-working-balls__dot--2" />
    <span className="zv-working-balls__dot zv-working-balls__dot--3" />
  </span>
);

/** Neutral gaze: eyes look straight ahead. */
const DEFAULT_GAZE: AvatarGaze = NEUTRAL_GAZE;

export function ProceduralAvatar({
  name = 'Zavorth',
  color,
  shape,
  size = 48,
  interactive = false,
  trackGlobalPointer = false,
  motion = 'none',
  mood = 'idle',
  showWorkingBadge = false,
  showWaitingBadge = false,
  className = '',
  title,
}: ProceduralAvatarProps): React.ReactElement {
  const _gradientId = useId().replace(/:/g, '');
  void _gradientId;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [gaze, setGaze] = useState<AvatarGaze>(DEFAULT_GAZE);
  const [offscreen, setOffscreen] = useState(false);
  const [hoverWink, setHoverWink] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setOffscreen(!entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!trackGlobalPointer || typeof window === 'undefined') return;
    const handleWindowPointerMove = (event: PointerEvent): void => {
      const host = hostRef.current;
      if (!host) return;
      const bounds = host.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;
      const cx = bounds.left + bounds.width / 2;
      const cy = bounds.top + bounds.height / 2;
      const dx = (event.clientX - cx) / 180;
      const dy = (event.clientY - cy) / 140;
      setGaze({
        yaw: Math.max(-1, Math.min(1, dx)) * 16,
        pitch: Math.max(-1, Math.min(1, dy)) * 12,
      });
    };
    const handleWindowPointerLeave = (): void => setGaze(DEFAULT_GAZE);
    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerleave', handleWindowPointerLeave);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerleave', handleWindowPointerLeave);
    };
  }, [trackGlobalPointer]);

  const dna = useMemo(
    () => synthesizeAvatarDna(name, { color, shape: resolveAvatarShape(shape) }),
    [name, color, shape],
  );

  const bodyPath = useMemo(() => buildBodyPath(dna), [dna]);
  const eyes = useMemo(() => projectEyes(dna, gaze), [dna, gaze]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!interactive) return;
    const host = hostRef.current;
    if (!host) return;
    const bounds = host.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const normalizedX = (event.clientX - bounds.left) / bounds.width - 0.5;
    const normalizedY = (event.clientY - bounds.top) / bounds.height - 0.5;
    setGaze({
      yaw: Math.max(-1, Math.min(1, normalizedX * 2)) * 14,
      pitch: Math.max(-1, Math.min(1, normalizedY * 2)) * 11,
    });
  };

  const handlePointerEnter = (): void => {
    if (mood === 'asleep') return;
    setHoverWink(true);
    setTimeout(() => setHoverWink(false), 600);
  };

  const handlePointerLeave = (): void => {
    if (!interactive) return;
    setGaze(DEFAULT_GAZE);
  };

  const isBusyMood =
    mood === 'thinking' ||
    mood === 'working' ||
    mood === 'searching' ||
    mood === 'browsing' ||
    mood === 'running' ||
    mood === 'editing';

  const motionClasses = [
    'zv-avatar relative',
    className,
    motion === 'idle' ? 'zv-avatar--idle' : '',
    motion === 'stage' ? 'zv-avatar--stage' : '',
    mood !== 'idle' ? `zv-avatar--mood-${mood}` : '',
    hoverWink ? 'zv-avatar--hover-wink' : '',
    interactive ? 'zv-avatar--interactive' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={hostRef}
      className={motionClasses}
      style={{ width: size, height: size }}
      title={title ?? dna.name}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      data-agent-fingerprint={dna.fingerprint}
      data-avatar-mood={mood}
      data-offscreen={offscreen ? 'true' : undefined}
    >
      <svg viewBox="0 0 100 100" className="zv-avatar__canvas" role="presentation" focusable="false">
        <g transform={`rotate(${dna.tilt.toFixed(2)} 50 50)`}>
          <path d={bodyPath} fill={dna.color} className="zv-avatar__body" />

          <g
            transform={`rotate(${eyes.roll.toFixed(2)} ${eyes.centerX.toFixed(2)} ${eyes.centerY.toFixed(2)})`}
            className="zv-avatar__gaze"
          >
            <g className="zv-avatar__eyes">
              <rect
                x={(eyes.leftX - eyes.leftWidth / 2).toFixed(2)}
                y={(eyes.centerY - eyes.height / 2).toFixed(2)}
                width={eyes.leftWidth.toFixed(2)}
                height={eyes.height.toFixed(2)}
                rx={(eyes.leftWidth / 2).toFixed(2)}
                fill="#ffffff"
                className="zv-avatar__eye zv-avatar__eye--left"
              />
              <rect
                x={(eyes.rightX - eyes.rightWidth / 2).toFixed(2)}
                y={(eyes.centerY - eyes.height / 2).toFixed(2)}
                width={eyes.rightWidth.toFixed(2)}
                height={eyes.height.toFixed(2)}
                rx={(eyes.rightWidth / 2).toFixed(2)}
                fill="#ffffff"
                className="zv-avatar__eye zv-avatar__eye--right"
              />
            </g>
          </g>
        </g>
      </svg>
      {showWorkingBadge ? (
        <SidebarWorkingBallsBadge className="pointer-events-none absolute -bottom-0.5 -right-1" />
      ) : showWaitingBadge ? (
        <span
          aria-hidden="true"
          data-testid="avatar-waiting-badge"
          className="zv-avatar-wait-badge pointer-events-none absolute -bottom-0.5 -right-0.5"
        >
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.6 4.4a1.5 1.5 0 1 1 2.1 1.4c-.5.2-.7.6-.7 1.1" />
            <circle cx="6" cy="9.2" r="0.5" fill="currentColor" stroke="none" />
          </svg>
        </span>
      ) : null}
    </div>
  );
}

/**
 * Renders the avatar as a standalone SVG string.
 *
 * Useful for copy/export actions that need the raw markup without React.
 */
export function renderAvatarSvg(dna: AvatarDna): string {
  return buildAvatarSvg(dna);
}