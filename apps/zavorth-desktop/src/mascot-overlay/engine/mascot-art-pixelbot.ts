/**
 * Vendored copy of mascot-art-pixelbot.ts from apps/zavorth-control-vite-shell/src/components/companion
 * (source of truth). Keep pose/motion/geometry changes in sync between both apps.
 */
﻿/**
 * Pixelbot canvas art provider (OpenClaw mascot-canvas pattern).
 *
 * Draws the official Zavorth site mascot â€” the flat-green pixel robot â€” in
 * the exact 512x512 rect geometry, animated in native space. Includes the
 * pixel-props layer: one hand-drawn prop per mood (cyberdeck, thought cloud,
 * HITL modal, browser+lens, orbital nodes, bulb, question mark, radar arcs,
 * Zzz, confetti, hazard triangle).
 */

import type { MascotMoodId, MascotPose } from './mascot-pose';

const ART_SIZE = 512;

type Rect = readonly [number, number, number, number];

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const clamp01 = (value: number): number => clamp(value, 0, 1);

// Exact rects from zavorth-website public/brand/zavorth-mascot.svg.
// The torso is one flat rect (body + lower merged), matching the site mark.
const ANTENNA_LEFT: Rect = [128, 64, 64, 128];
const ANTENNA_RIGHT: Rect = [320, 64, 64, 128];
const BODY_TORSO: Rect = [64, 192, 384, 224];
const HAND_LEFT: Rect = [0, 256, 64, 64];
const HAND_RIGHT: Rect = [448, 256, 64, 64];
const LEG_LEFT: Rect = [128, 416, 96, 64];
const LEG_RIGHT: Rect = [288, 416, 96, 64];
const EYE_LEFT: Rect = [160, 240, 32, 64];
const EYE_RIGHT: Rect = [320, 240, 32, 64];

export interface MascotPalette {
  readonly body: string;
  readonly bodyDark: string;
  readonly eye: string;
  readonly eyeGlow: string;
  readonly propAccent: string;
  readonly propWarning: string;
  readonly propLight: string;
  readonly propShadow: string;
}

export const PIXELBOT_PALETTES: Record<string, MascotPalette> = {
  zavorth: {
    body: '#3F7A42',
    bodyDark: '#2A5E2F',
    eye: '#050810',
    eyeGlow: 'rgba(0, 232, 143, 0.4)',
    propAccent: '#38bdf8',
    propWarning: '#f59e0b',
    propLight: '#facc15',
    propShadow: '#0d1a10',
  },
  cyber: {
    body: '#06b6d4',
    bodyDark: '#06b6d4',
    eye: '#082f49',
    eyeGlow: 'rgba(6, 182, 212, 0.35)',
    propAccent: '#a855f7',
    propWarning: '#f97316',
    propLight: '#38bdf8',
    propShadow: '#090d16',
  },
  violet: {
    body: '#a855f7',
    bodyDark: '#a855f7',
    eye: '#1e1b4b',
    eyeGlow: 'rgba(168, 85, 247, 0.35)',
    propAccent: '#34d399',
    propWarning: '#f59e0b',
    propLight: '#e879f9',
    propShadow: '#090d16',
  },
  shadow: {
    body: '#3a4150',
    bodyDark: '#20242e',
    eye: '#050810',
    eyeGlow: 'rgba(148, 163, 184, 0.3)',
    propAccent: '#94a3b8',
    propWarning: '#f59e0b',
    propLight: '#e2e8f0',
    propShadow: '#0b0d12',
  },
  amber: {
    body: '#f59e0b',
    bodyDark: '#f59e0b',
    eye: '#1c1917',
    eyeGlow: 'rgba(245, 158, 11, 0.35)',
    propAccent: '#06b6d4',
    propWarning: '#ef4444',
    propLight: '#fbbf24',
    propShadow: '#090d16',
  },
};

let propsVisible = true;

export function setPixelPropsVisible(visible: boolean): void {
  propsVisible = visible;
}

function px(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  context.fillStyle = color;
  context.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function beveled(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topColor: string,
  bodyColor: string,
  shadowColor: string,
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  context.fillStyle = bodyColor;
  context.fillRect(rx, ry, rw, rh);
  context.fillStyle = topColor;
  context.fillRect(rx, ry, rw, 2);
  context.fillRect(rx, ry, 2, rh);
  context.fillStyle = shadowColor;
  context.fillRect(rx, ry + rh - 2, rw, 2);
  context.fillRect(rx + rw - 2, ry, 2, rh);
}

function drawPixelZ(context: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  const s = Math.round(size);
  const rx = Math.round(x);
  const ry = Math.round(y);
  context.fillStyle = color;
  context.fillRect(rx, ry, s, 3);
  const steps = 4;
  for (let i = 0; i < steps; i += 1) {
    const sx = rx + Math.round((s - 3) * (1 - i / steps));
    const sy = ry + Math.round((s - 3) * (i / steps));
    context.fillRect(sx, sy, 3, 3);
  }
  context.fillRect(rx, ry + s - 3, s, 3);
}

function drawProps(context: CanvasRenderingContext2D, moodId: MascotMoodId, pose: MascotPose, palette: MascotPalette): void {
  if (!propsVisible) return;
  const t = pose.propPhase;

  switch (moodId) {
    case 'coding': {
      const deckX = 20;
      const deckY = 326;
      const deckW = 472;
      const deckH = 74;

      px(context, deckX + 8, deckY + deckH, deckW - 16, 12, 'rgba(0, 0, 0, 0.45)');
      px(context, deckX, deckY, deckW, deckH, '#090d16');
      beveled(context, deckX + 2, deckY + 2, deckW - 4, deckH - 4, '#334155', '#0c1322', '#060a12');

      context.fillStyle = 'rgba(0, 220, 130, 0.35)';
      context.fillRect(deckX + 20, deckY + deckH - 5, deckW - 40, 6);
      px(context, deckX + 24, deckY + deckH - 4, deckW - 48, 2, palette.body);

      px(context, deckX + 8, deckY + 8, 142, deckH - 18, '#080d17');
      px(context, deckX + 322, deckY + 8, 142, deckH - 18, '#080d17');

      const termX = deckX + 154;
      const termY = deckY + 8;
      const termW = 164;
      const termH = deckH - 18;
      px(context, termX, termY, termW, termH, '#060a12');
      beveled(context, termX + 1, termY + 1, termW - 2, termH - 2, '#1e293b', '#0a0f1d', '#050811');

      px(context, termX + 6, termY + 6, termW - 12, 16, '#04070e');
      px(context, termX + 10, termY + 11, 4, 4, palette.body);
      px(context, termX + 18, termY + 11, 4, 4, '#38bdf8');
      px(context, termX + 26, termY + 11, 4, 4, '#f59e0b');
      px(context, termX + 36, termY + 11, 80, 4, '#38bdf8');
      if (Math.sin(t * 16) > 0) {
        px(context, termX + 120, termY + 11, 6, 4, '#ffffff');
      }

      for (let b = 0; b < 10; b += 1) {
        const barH = Math.abs(Math.sin(t * 14 + b * 0.9)) * 14 + 3;
        px(context, termX + 12 + b * 14, termY + termH - 6 - barH, 8, barH, palette.body);
      }

      const isLeftStriked = Math.sin(t * 18) > 0.25;
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 5; c += 1) {
          const kx = deckX + 12 + c * 27;
          const ky = deckY + 12 + r * 16;
          const isHit = isLeftStriked && r === 1 && c >= 1 && c <= 3;
          const offY = isHit ? 3 : 0;
          const topCol = isHit ? '#ffffff' : c === 0 && r === 0 ? '#38bdf8' : '#475569';
          beveled(context, kx, ky + offY, 23, 12 - offY, topCol, isHit ? palette.body : '#1e293b', isHit ? '#059669' : '#090d16');
          if (isHit) px(context, kx + 8, ky + offY + 2, 6, 3, '#ffffff');
        }
      }

      const isRightStriked = Math.cos(t * 18) > 0.25;
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 5; c += 1) {
          const kx = deckX + 326 + c * 27;
          const ky = deckY + 12 + r * 16;
          const isHit = isRightStriked && r === 1 && c >= 1 && c <= 3;
          const offY = isHit ? 3 : 0;
          const topCol = isHit ? '#ffffff' : c === 4 && r === 1 ? palette.body : '#475569';
          beveled(context, kx, ky + offY, 23, 12 - offY, topCol, isHit ? palette.body : '#1e293b', isHit ? '#059669' : '#090d16');
          if (isHit) px(context, kx + 8, ky + offY + 2, 6, 3, '#ffffff');
        }
      }
      break;
    }

    case 'thinking': {
      const floatY = Math.sin(t * 4.5) * 4;
      const cx = 350;
      const cy = 16 + floatY;

      px(context, 334, 138, 6, 6, '#090d16');
      px(context, 335, 139, 4, 4, '#ffffff');
      px(context, 350, 110, 8, 8, '#090d16');
      px(context, 351, 111, 6, 6, '#ffffff');
      px(context, 366, 84, 12, 12, '#090d16');
      px(context, 367, 85, 10, 10, '#ffffff');

      px(context, cx + 8, cy + 54, 124, 8, 'rgba(0, 0, 0, 0.35)');
      px(context, cx + 24, cy, 38, 4, '#090d16');
      px(context, cx + 70, cy - 4, 42, 4, '#090d16');
      px(context, cx + 118, cy + 8, 18, 4, '#090d16');
      px(context, cx + 8, cy + 4, 130, 50, '#090d16');
      px(context, cx, cy + 14, 142, 34, '#090d16');
      px(context, cx + 16, cy + 52, 112, 6, '#090d16');
      px(context, cx + 10, cy + 6, 126, 46, '#ffffff');
      px(context, cx + 2, cy + 16, 138, 30, '#ffffff');
      px(context, cx + 26, cy + 2, 34, 6, '#ffffff');
      px(context, cx + 72, cy - 2, 38, 8, '#ffffff');
      px(context, cx + 6, cy + 36, 130, 14, '#e2e8f0');
      px(context, cx + 18, cy + 48, 108, 6, '#cbd5e1');

      for (let i = 0; i < 3; i += 1) {
        const wave = Math.sin(t * 7 - i * 1.5);
        const jumpY = wave > 0 ? -wave * 6 : 0;
        const dotX = cx + 40 + i * 22;
        const dotY = cy + 24 + jumpY;
        px(context, dotX - 1, dotY - 1, 12, 12, '#090d16');
        px(context, dotX, dotY, 10, 10, wave > 0 ? '#059669' : '#475569');
        if (wave > 0) px(context, dotX + 2, dotY + 2, 3, 3, '#ffffff');
      }
      break;
    }

    case 'approval-pending': {
      const ax = 156;
      const ay = 330;
      const aw = 200;
      const ah = 82;
      const curY = ay + Math.sin(t * 6) * 3;

      px(context, ax + 14, ay + ah + 12, aw - 28, 8, 'rgba(0,0,0,0.35)');
      context.fillStyle = 'rgba(245, 158, 11, 0.16)';
      context.fillRect(ax - 6, curY - 6, aw + 12, ah + 12);
      px(context, ax, curY, aw, ah, '#f59e0b');
      px(context, ax + 2, curY + 2, aw - 4, ah - 4, '#090d16');
      px(context, ax + 4, curY + 4, aw - 8, ah - 8, '#0d1527');
      px(context, ax + 4, curY + 4, aw - 8, 14, '#131d36');
      px(context, ax + 10, curY + 8, 4, 4, '#ef4444');
      px(context, ax + 18, curY + 8, 4, 4, '#f59e0b');
      px(context, ax + 26, curY + 8, 4, 4, '#10b981');
      px(context, ax + 38, curY + 9, 70, 3, '#f59e0b');

      const sx = ax + 14;
      const sy = curY + 26;
      px(context, sx + 4, sy, 20, 4, '#fbbf24');
      px(context, sx + 2, sy + 4, 24, 16, '#f59e0b');
      px(context, sx + 6, sy + 20, 16, 8, '#d97706');
      px(context, sx + 10, sy + 28, 8, 6, '#b45309');
      px(context, sx + 8, sy + 6, 12, 12, '#fef08a');
      px(context, sx + 12, sy + 10, 4, 8, '#ffffff');

      const promptX = ax + 50;
      px(context, promptX, curY + 24, 134, 4, '#94a3b8');
      px(context, promptX, curY + 32, 95, 3, '#64748b');

      const btnPulse = Math.sin(t * 8) > 0;
      px(context, promptX, curY + 44, 76, 24, '#064e3b');
      px(context, promptX + 2, curY + 46, 72, 20, btnPulse ? '#10b981' : '#059669');
      px(context, promptX + 10, curY + 54, 4, 6, '#ffffff');
      px(context, promptX + 14, curY + 57, 4, 5, '#ffffff');
      px(context, promptX + 18, curY + 50, 4, 12, '#ffffff');
      px(context, promptX + 28, curY + 53, 38, 6, '#ffffff');
      px(context, promptX + 82, curY + 44, 48, 24, '#1e293b');
      px(context, promptX + 84, curY + 46, 44, 20, '#334155');
      px(context, promptX + 96, curY + 53, 22, 6, '#94a3b8');
      break;
    }

    case 'browsing': {
      const bx = 118;
      const by = 18;
      const bw = 276;

      px(context, bx, by, bw, 34, '#070b14');
      beveled(context, bx + 2, by + 2, bw - 4, 30, '#334155', '#0f172a', '#0a0f1d');
      px(context, bx + 8, by + 8, 6, 6, '#ef4444');
      px(context, bx + 18, by + 8, 6, 6, '#f59e0b');
      px(context, bx + 28, by + 8, 6, 6, '#10b981');
      px(context, bx + 68, by + 6, bw - 80, 20, '#070b14');
      px(context, bx + 70, by + 8, bw - 84, 16, '#090d16');
      px(context, bx + 76, by + 12, 6, 8, '#10b981');
      px(context, bx + 88, by + 14, 95, 4, '#38bdf8');

      const lx = 144 + (pose.eyeLookX + 0.75) * 120;
      const ly = 50;
      px(context, lx, ly, 30, 30, '#090d16');
      beveled(context, lx + 2, ly + 2, 26, 26, '#cbd5e1', '#64748b', '#1e293b');
      context.fillStyle = 'rgba(56, 189, 248, 0.4)';
      context.fillRect(lx + 6, ly + 6, 18, 18);
      px(context, lx + 8, ly + 8, 6, 4, '#ffffff');
      px(context, lx + 24, ly + 24, 14, 6, '#090d16');
      px(context, lx + 26, ly + 26, 16, 6, '#d97706');
      break;
    }

    case 'eureka': {
      const lx = 240;
      const ly = 12;
      const pulse = Math.sin(t * 12) * 3;

      px(context, lx + 8, ly + 34, 16, 4, '#64748b');
      px(context, lx + 10, ly + 38, 12, 4, '#475569');
      px(context, lx + 12, ly + 42, 8, 4, '#1e293b');
      context.fillStyle = 'rgba(250, 204, 21, 0.3)';
      context.fillRect(lx - 12, ly - 12, 56, 56);
      px(context, lx + 2, ly + 4, 28, 30, '#090d16');
      beveled(context, lx + 4, ly + 6, 24, 26, '#fef08a', '#facc15', '#ca8a04');
      px(context, lx + 10, ly + 14, 12, 4, '#ffffff');
      px(context, lx + 10, ly + 18, 4, 8, '#ffffff');
      px(context, lx + 18, ly + 18, 4, 8, '#ffffff');

      const ray = 14 + pulse;
      px(context, lx + 14, ly - ray, 4, 10, '#facc15');
      px(context, lx - ray, ly + 16, 10, 4, '#facc15');
      px(context, lx + 32 + ray - 10, ly + 16, 10, 4, '#facc15');
      break;
    }

    case 'confused': {
      const qx = 246;
      const qy = 20 + Math.sin(t * 5) * 4;

      px(context, qx + 4, qy + 4, 32, 46, 'rgba(0,0,0,0.3)');
      px(context, qx + 8, qy, 16, 6, '#090d16');
      px(context, qx + 2, qy + 6, 8, 12, '#090d16');
      px(context, qx + 22, qy + 6, 8, 14, '#090d16');
      px(context, qx + 14, qy + 18, 12, 10, '#090d16');
      px(context, qx + 14, qy + 26, 8, 10, '#090d16');
      px(context, qx + 14, qy + 40, 8, 8, '#090d16');
      px(context, qx + 10, qy + 2, 12, 4, '#38bdf8');
      px(context, qx + 4, qy + 8, 6, 8, '#38bdf8');
      px(context, qx + 22, qy + 8, 6, 10, '#38bdf8');
      px(context, qx + 16, qy + 20, 8, 6, '#38bdf8');
      px(context, qx + 16, qy + 26, 6, 8, '#38bdf8');
      px(context, qx + 16, qy + 42, 6, 6, '#38bdf8');
      break;
    }

    case 'listening': {
      const tipX = 352;
      const tipY = 64;
      for (let arc = 0; arc < 3; arc += 1) {
        const phase = (t * 1.8 + arc * 0.33) % 1;
        const radius = 16 + phase * 42;
        context.save();
        context.strokeStyle = palette.propAccent;
        context.globalAlpha = (1 - phase) * 0.75;
        context.lineWidth = 3;
        context.setLineDash([4, 4]);
        context.beginPath();
        context.arc(tipX, tipY, radius, -Math.PI * 0.45, Math.PI * 0.25);
        context.stroke();
        context.restore();
      }
      break;
    }

    case 'sleeping': {
      const zLetters = [
        { size: 18, dt: 0.0, baseX: 270, baseY: 140 },
        { size: 14, dt: 0.33, baseX: 295, baseY: 120 },
        { size: 10, dt: 0.66, baseX: 320, baseY: 100 },
      ];
      for (const z of zLetters) {
        const p = (t + z.dt) % 1;
        const y = z.baseY - p * 85;
        const x = z.baseX + Math.sin(p * Math.PI * 2) * 16;
        const alpha = clamp01(Math.sin(p * Math.PI));
        context.save();
        context.globalAlpha = alpha * 0.9;
        drawPixelZ(context, x + 2, y + 2, z.size, '#090d16');
        drawPixelZ(context, x, y, z.size, '#93c5fd');
        context.restore();
      }
      break;
    }

    case 'greeting': {
      const tipX = 478;
      const tipY = 240 + Math.sin(t * 7) * 20;
      for (let s = 0; s < 4; s += 1) {
        const p = (t * 1.5 + s * 0.25) % 1;
        const sx = tipX + Math.cos(p * Math.PI * 2 + s) * (18 + s * 8);
        const sy = tipY + Math.sin(p * Math.PI * 2 + s) * (18 + s * 6);
        context.save();
        context.globalAlpha = (1 - p) * 0.85;
        px(context, sx - 2, sy - 2, 5, 5, '#090d16');
        px(context, sx - 1, sy - 1, 3, 3, s % 2 === 0 ? '#facc15' : '#34d399');
        context.restore();
      }
      break;
    }

    case 'success': {
      const confettiColors = ['#f43f5e', '#38bdf8', '#facc15', '#34d399', '#a855f7'];
      for (let c = 0; c < 12; c += 1) {
        const p = (t * 1.5 + c * 0.08) % 1;
        const cx = 80 + ((c * 34) % 360);
        const cy = 20 + p * 420;
        px(context, cx, cy, 6, 6, '#090d16');
        px(context, cx + 1, cy + 1, 4, 4, confettiColors[c % confettiColors.length] ?? '#34d399');
      }
      break;
    }

    case 'error': {
      const hx = 232;
      const curY = 16 + Math.sin(t * 4) * 3;

      px(context, hx - 6, curY + 38, 60, 6, 'rgba(0,0,0,0.3)');
      const triBase: ReadonlyArray<readonly [number, number, number]> = [
        [8, 4, 20],
        [16, 4, 16],
        [24, 4, 12],
        [32, 4, 8],
        [40, 4, 4],
        [48, 8, 0],
      ];
      triBase.forEach(([w, h, dx], idx) => {
        const y = curY + idx * 6;
        px(context, hx + dx - 2, y - 1, w + 4, h + 2, '#090d16');
      });
      triBase.forEach(([w, h, dx], idx) => {
        const y = curY + idx * 6;
        px(context, hx + dx, y, w, h, '#f59e0b');
      });
      px(context, hx + 22, curY + 10, 4, 12, '#090d16');
      px(context, hx + 22, curY + 26, 4, 4, '#090d16');
      break;
    }

    case 'processing': {
      const cx = 256;
      const cy = 280;
      const rx = 180;
      const ry = 42;

      context.save();
      context.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      context.lineWidth = 2;
      context.setLineDash([8, 8]);
      context.beginPath();
      context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      for (let i = 0; i < 3; i += 1) {
        const angle = t * 4.5 + (i * Math.PI * 2) / 3;
        const nx = cx + Math.cos(angle) * rx;
        const ny = cy + Math.sin(angle) * ry;
        const depth = Math.sin(angle);
        const nodeSize = 12 + Math.round(depth * 3);
        px(context, nx - nodeSize / 2 + 2, ny - nodeSize / 2 + 3, nodeSize, nodeSize, 'rgba(0, 0, 0, 0.4)');
        px(context, nx - nodeSize / 2 - 1, ny - nodeSize / 2 - 1, nodeSize + 2, nodeSize + 2, '#090d16');
        beveled(
          context,
          nx - nodeSize / 2,
          ny - nodeSize / 2,
          nodeSize,
          nodeSize,
          '#e0f2fe',
          depth > 0 ? palette.propAccent : '#0284c7',
          '#0369a1',
        );
      }
      break;
    }

    default:
      break;
  }
}

function fillRotatedRect(
  context: CanvasRenderingContext2D,
  rect: Rect,
  fill: string | CanvasGradient,
  leanDegrees: number,
): void {
  const pivotX = rect[0] + rect[2] / 2;
  const pivotY = rect[1] + rect[3];
  context.save();
  context.translate(pivotX, pivotY);
  context.rotate((leanDegrees * Math.PI) / 180);
  context.fillStyle = fill;
  context.fillRect(-rect[2] / 2, -rect[3], rect[2], rect[3]);
  context.restore();
}

// Pixel ladder for hand raises: 16px steps in 512-space match the mark's grid
// (arms never rotate or detach — flat crisp-edge mark).
const HAND_STEP_PX = 16;
// Capped at 4 steps (64px) so the hand's top never rises past the torso top
// (y=192): raised hands sit flush against the head, never floating mid-air.
const HAND_MAX_RISE_STEPS = 4;

function fillHand(
  context: CanvasRenderingContext2D,
  rect: Rect,
  fill: string | CanvasGradient,
  raise: number,
): void {
  // Hands slide straight up along the torso edge in fixed steps (0..64px),
  // so waving/celebrating never leaves the shoulder gap that rotation caused.
  const steps = Math.round(clamp01(raise) * HAND_MAX_RISE_STEPS);
  context.fillStyle = fill;
  context.fillRect(rect[0], rect[1] - steps * HAND_STEP_PX, rect[2], rect[3]);
}

function drawSoftGlow(context: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette): void {
  if (pose.glow <= 0.01) return;
  context.save();
  context.globalAlpha = pose.glow * 0.35;
  const glow = context.createRadialGradient(256, 280, 40, 256, 280, 260 * (0.8 + pose.glow * 0.4));
  glow.addColorStop(0, palette.eyeGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = glow;
  context.fillRect(-80, -80, ART_SIZE + 160, ART_SIZE + 160);
  context.restore();
}

function drawEyes(context: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette, moodId: MascotMoodId): void {
  context.fillStyle = palette.eye;
  const combinedLookX = clamp(pose.eyeLookX + pose.gaze.x * 0.75, -1, 1);
  const combinedLookY = clamp(pose.eyeLookY + pose.gaze.y * 0.75, -1, 1);
  const gazeX = combinedLookX * 16;
  const gazeY = combinedLookY * 12;

  if (moodId === 'sleeping' || pose.eyeOpen <= 0.06) {
    for (const eye of [EYE_LEFT, EYE_RIGHT]) {
      const ex = eye[0] + gazeX;
      const ey = eye[1] + 28;
      context.fillRect(ex, ey, 4, 8);
      context.fillRect(ex + 4, ey + 4, 24, 6);
      context.fillRect(ex + 28, ey, 4, 8);
    }
    return;
  }

  const eyeH = clamp(pose.eyeOpen, 0.06, 1) * 64;
  for (const eye of [EYE_LEFT, EYE_RIGHT]) {
    const eyeTop = eye[1] + (64 - eyeH) * 0.5;
    context.fillRect(eye[0] + gazeX, eyeTop + gazeY, eye[2], eyeH);
  }
}

export function drawPixelbotMascot(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  size: number,
  moodId: MascotMoodId,
): void {
  const scale = size / ART_SIZE;
  context.save();
  context.scale(scale, scale);

  const fitScale = 0.94;
  context.translate((ART_SIZE * (1 - fitScale)) / 2, (ART_SIZE * (1 - fitScale)) / 2 + 10);
  context.scale(fitScale, fitScale);

  // Diagonal gradient identical to the desktop overlay sprite (dark top-left
  // -> lighter bottom-right), matching the official site mark coloring.
  const mascotColor = context.createLinearGradient(64, 64, 448, 512);
  mascotColor.addColorStop(0, palette.bodyDark);
  mascotColor.addColorStop(1, palette.body);

  const floatY = pose.bounceY * 20;
  const tiltDegrees = pose.tilt * 12 + pose.gaze.x * 2.5;
  const antennaWag = pose.antennaWag * 18;
  const legStride = pose.bounceY * 12;

  drawSoftGlow(context, pose, palette);

  context.save();
  context.translate(256, 480);
  context.rotate((tiltDegrees * Math.PI) / 180);
  context.translate(-256, -480);

  context.translate(0, floatY);

  fillRotatedRect(context, [128, 56, 64, 144], mascotColor, antennaWag);
  fillRotatedRect(context, [320, 56, 64, 144], mascotColor, -antennaWag);

  context.fillStyle = mascotColor;
  context.fillRect(LEG_LEFT[0] + legStride, LEG_LEFT[1], LEG_LEFT[2], LEG_LEFT[3]);
  context.fillRect(LEG_RIGHT[0] - legStride, LEG_RIGHT[1], LEG_RIGHT[2], LEG_RIGHT[3]);

  fillHand(context, HAND_LEFT, mascotColor, pose.leftArmRaise);
  fillHand(context, HAND_RIGHT, mascotColor, pose.rightArmRaise);

  context.fillStyle = mascotColor;
  context.fillRect(BODY_TORSO[0], BODY_TORSO[1], BODY_TORSO[2], BODY_TORSO[3]);

  drawEyes(context, pose, palette, moodId);
  drawProps(context, moodId, pose, palette);

  context.restore();
  context.restore();
}
