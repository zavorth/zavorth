import React, { useCallback, useEffect, useRef } from 'react';
import { MascotAnimator } from './engine/mascot-motion';
import { drawPixelbotMascot, PIXELBOT_PALETTES } from './engine/mascot-art-pixelbot';
import { renderMascot, type MascotArtProvider } from './engine/mascot-renderer';
import { staticMascotPose, type MascotMoodId } from './engine/mascot-pose';
import type { MascotPetState, MascotSkin } from './mascotPetConfig';

export interface MascotSpriteProps {
  state: MascotPetState;
  skin?: MascotSkin;
  reducedMotion?: boolean;
  pokeNonce?: number;
  size?: number;
  cursorRef?: { current: { x: number; y: number } | null };
}

const STATE_MOOD: Record<MascotPetState, MascotMoodId> = {
  idle: 'idle',
  thinking: 'thinking',
  working: 'coding',
  finished: 'success',
  celebrating: 'eureka',
  sleeping: 'sleeping',
};

const SKIN_PALETTE: Record<MascotSkin, string> = {
  default: 'zavorth',
  shadow: 'shadow',
  golden: 'amber',
  cyberpunk: 'cyber',
};

const PIXELBOT_ART: MascotArtProvider = {
  id: 'pixelbot-desktop',
  draw: (context, pose, palette, size, moodId) => {
    drawPixelbotMascot(context, pose, palette, size, moodId);
  },
};

// Gaze vector from the global screen cursor (fed by the main process) toward the
// pet's on-screen center; same magnitude/axes the autonomous wander uses.
function gazeFromCursor(
  canvas: HTMLCanvasElement,
  cursor: { x: number; y: number } | null | undefined,
): { x: number; y: number } | undefined {
  if (!cursor) return undefined;
  const rect = canvas.getBoundingClientRect();
  const centerX = window.screenX + rect.left + rect.width / 2;
  const centerY = window.screenY + rect.top + rect.height / 2;
  const dx = cursor.x - centerX;
  const dy = cursor.y - centerY;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return { x: 0, y: 0 };
  const magnitude = Math.min(1, dist / 260);
  return { x: (dx / dist) * magnitude, y: (dy / dist) * magnitude * 0.6 };
}

export function MascotSprite({
  state,
  skin = 'default',
  reducedMotion = false,
  pokeNonce = 0,
  size = 110,
  cursorRef,
}: MascotSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animatorRef = useRef<MascotAnimator | null>(null);
  if (!animatorRef.current) {
    animatorRef.current = new MascotAnimator();
  }

  const mood = STATE_MOOD[state];
  const palette = PIXELBOT_PALETTES[SKIN_PALETTE[skin]] ?? PIXELBOT_PALETTES.zavorth;

  const moodRef = useRef<MascotMoodId>('idle');
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const animator = animatorRef.current;
    if (!canvas || !animator) return;
    renderMascot({
      canvas,
      pose: reducedMotion
        ? staticMascotPose(moodRef.current)
        : animator.poseAt(performance.now() / 1000, gazeFromCursor(canvas, cursorRef?.current)),
      palette: paletteRef.current,
      size,
      art: PIXELBOT_ART,
      moodId: moodRef.current,
    });
  }, [reducedMotion, size, cursorRef]);

  useEffect(() => {
    moodRef.current = mood;
    animatorRef.current?.setMood(mood, performance.now() / 1000);
  }, [mood]);

  useEffect(() => {
    if (reducedMotion) {
      paint();
      return undefined;
    }
    let frame = 0;
    let active = true;
    const step = () => {
      if (!active) return;
      paint();
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, [reducedMotion, paint]);

  useEffect(() => {
    if (reducedMotion) paint();
  }, [skin, reducedMotion, paint]);

  useEffect(() => {
    if (!pokeNonce || reducedMotion) return;
    animatorRef.current?.startGesture('hop', performance.now() / 1000);
  }, [pokeNonce, reducedMotion]);

  return (
    <div
      className="mascot-sprite-container"
      style={{ width: size + 10, height: size + 10 }}
      role="img"
      aria-label="Zavorth Mascot"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        width={size}
        height={size}
        style={{ width: size, height: size, display: 'block', imageRendering: 'pixelated' }}
      />
    </div>
  );
}
