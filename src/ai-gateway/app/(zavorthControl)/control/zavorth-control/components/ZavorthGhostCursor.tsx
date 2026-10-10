import React, { useState, useEffect, useRef } from 'react';

export type GhostCursorAction = 'idle' | 'pointing' | 'clicking' | 'inspecting' | 'generating';

export interface ZavorthGhostCursorState {
  readonly visible: boolean;
  readonly x: number;
  readonly y: number;
  readonly targetX?: number;
  readonly targetY?: number;
  readonly operatorLabel?: string;
  readonly operatorRole?: string;
  readonly action?: GhostCursorAction;
  readonly targetElementId?: string;
}

export interface ZavorthGhostCursorProps {
  readonly state?: ZavorthGhostCursorState;
  readonly className?: string;
}

const DEFAULT_OPERATOR = 'Zavorth Copilot';
const DEFAULT_ROLE = 'Design Engineer';

/**
 * ZavorthGhostCursor
 *
 * Living presence indicator engineered for natural, organic motion physics.
 * Features:
 * - Spring-interpolated (lerp) tracking towards destination coordinates.
 * - Subtle organic breathing micro-oscillations at idle to convey human-like presence.
 * - Dynamic velocity tilt that leans into the direction of movement.
 * - Operator identity badge with contextual action state.
 * - Visual click ripple wave on interaction.
 */
export function ZavorthGhostCursor({ state, className = '' }: ZavorthGhostCursorProps) {
  const visible = state?.visible ?? false;
  const targetX = state?.targetX ?? state?.x ?? 0;
  const targetY = state?.targetY ?? state?.y ?? 0;
  const operatorLabel = state?.operatorLabel || DEFAULT_OPERATOR;
  const operatorRole = state?.operatorRole || DEFAULT_ROLE;
  const action = state?.action || 'idle';

  const [currentPos, setCurrentPos] = useState<{ x: number; y: number }>({
    x: targetX,
    y: targetY,
  });
  const [velocityTilt, setVelocityTilt] = useState<number>(0);
  const [isClicking, setIsClicking] = useState<boolean>(action === 'clicking');

  const animationFrameRef = useRef<number | null>(null);
  const posRef = useRef<{ x: number; y: number }>({ x: targetX, y: targetY });
  const targetRef = useRef<{ x: number; y: number }>({ x: targetX, y: targetY });
  const timeRef = useRef<number>(0);

  useEffect(() => {
    targetRef.current = { x: targetX, y: targetY };
  }, [targetX, targetY]);

  useEffect(() => {
    setIsClicking(action === 'clicking');
  }, [action]);

  useEffect(() => {
    if (!visible) return;

    let isActive = true;

    const updatePhysics = () => {
      if (!isActive) return;

      timeRef.current += 0.04;
      const t = timeRef.current;

      const current = posRef.current;
      const target = targetRef.current;

      // Natural spring interpolation (lerp factor: 0.14)
      const dx = target.x - current.x;
      const dy = target.y - current.y;

      const isStationary = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5;

      // Organic human idle micro-breathing when resting on target
      const jitterX = isStationary ? Math.sin(t * 1.6) * 1.2 : 0;
      const jitterY = isStationary ? Math.cos(t * 1.2) * 1.0 : 0;

      const nextX = current.x + dx * 0.14 + jitterX;
      const nextY = current.y + dy * 0.14 + jitterY;

      // Calculate dynamic velocity tilt (degrees)
      const vx = nextX - current.x;
      const tilt = Math.max(-14, Math.min(14, vx * 1.5));

      posRef.current = { x: nextX, y: nextY };
      setCurrentPos({ x: nextX, y: nextY });
      setVelocityTilt(tilt);

      animationFrameRef.current = requestAnimationFrame(updatePhysics);
    };

    animationFrameRef.current = requestAnimationFrame(updatePhysics);

    return () => {
      isActive = false;
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  const getActionLabel = (): string | null => {
    switch (action) {
      case 'inspecting':
        return state?.targetElementId ? `Inspecting #${state.targetElementId}` : 'Inspecting element';
      case 'clicking':
        return 'Selecting variant';
      case 'generating':
        return 'Synthesizing layout...';
      case 'pointing':
        return 'Reviewing structure';
      default:
        return null;
    }
  };

  const actionText = getActionLabel();

  return (
    <div
      className={`zv-ghost-cursor ${isClicking ? 'zv-ghost-cursor--clicking' : ''} ${className}`}
      style={{
        transform: `translate3d(${currentPos.x}px, ${currentPos.y}px, 0)`,
      }}
      data-testid="zv-ghost-cursor"
      data-action={action}
      aria-hidden="true"
    >
      {/* Pointer Graphic */}
      <div
        className="zv-ghost-cursor__pointer-wrap"
        style={{ transform: `rotate(${velocityTilt}deg)` }}
      >
        <svg
          className="zv-ghost-cursor__svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Subtle drop shadow filter applied via CSS */}
          <path
            d="M5.5 3.5L18.5 11.5L12 13.5L9.5 20L5.5 3.5Z"
            fill="#3b82f6"
            stroke="#ffffff"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>

        {/* Click ripple radiating ring */}
        {isClicking && <span className="zv-ghost-cursor__ripple" />}
      </div>

      {/* Operator Presence Badge */}
      <div className="zv-ghost-cursor__badge">
        <span className="zv-ghost-cursor__status-dot" />
        <div className="zv-ghost-cursor__info">
          <span className="zv-ghost-cursor__operator-name">{operatorLabel}</span>
          {actionText ? (
            <span className="zv-ghost-cursor__action-text">{actionText}</span>
          ) : (
            <span className="zv-ghost-cursor__role-text">{operatorRole}</span>
          )}
        </div>
      </div>
    </div>
  );
}
