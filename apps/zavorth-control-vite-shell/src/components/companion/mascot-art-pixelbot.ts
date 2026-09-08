/**
 * Pixelbot canvas art provider (OpenClaw mascot-canvas pattern).
 *
 * Draws the official Zavorth site mascot — the green pixel robot with two
 * antennas, two hands, two legs, and two eyes — using the exact 512x512
 * rect geometry from zavorth-website's BrandMark, animated in that native
 * space so proportions stay 1:1 with the static artwork.
 *
 * Channels: float, tilt, antenna lean, hand raise (pivot at shoulder),
 * leg stride, eye blink/gaze, glow, attention ring.
 */

import type { MascotPalette } from './mascot-palette.ts';
import type { MascotPose } from './mascot-pose.ts';

const ART_SIZE = 512;

type Rect = readonly [number, number, number, number];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// Exact rects from zavorth-website public/brand/zavorth-mascot.svg.
const ANTENNA_LEFT: Rect = [128, 64, 64, 128];
const ANTENNA_RIGHT: Rect = [320, 64, 64, 128];
const NECK: Rect = [192, 192, 128, 64];
const BODY_MAIN: Rect = [64, 192, 384, 128];
const HAND_LEFT: Rect = [0, 256, 64, 64];
const HAND_RIGHT: Rect = [448, 256, 64, 64];
const BODY_LOWER: Rect = [64, 320, 384, 96];
const LEG_LEFT: Rect = [128, 416, 96, 64];
const LEG_RIGHT: Rect = [288, 416, 96, 64];
const EYE_LEFT: Rect = [160, 240, 32, 64];
const EYE_RIGHT: Rect = [320, 240, 32, 64];

function fillRect(context: CanvasRenderingContext2D, rect: Rect, fill: string | CanvasGradient): void {
  context.fillStyle = fill;
  context.fillRect(rect[0], rect[1], rect[2], rect[3]);
}

/** Rotates a rect around the midpoint of its bottom edge, then fills it. */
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

/** Rotates a square hand around the shoulder point where it meets the body. */
function fillHand(
  context: CanvasRenderingContext2D,
  rect: Rect,
  fill: string | CanvasGradient,
  raiseDegrees: number,
): void {
  const isLeft = rect[0] < 256;
  const shoulderX = isLeft ? rect[0] + rect[2] : rect[0];
  const shoulderY = rect[1] + rect[3] / 2;
  context.save();
  context.translate(shoulderX, shoulderY);
  context.rotate((raiseDegrees * Math.PI) / 180 * (isLeft ? -1 : 1));
  context.fillStyle = fill;
  context.fillRect(isLeft ? 0 : -rect[2], -rect[3] / 2, rect[2], rect[3]);
  context.restore();
}

function drawGlow(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
): void {
  if (pose.glow <= 0.01) return;
  context.save();
  context.globalAlpha = pose.glow * 0.4;
  const glow = context.createRadialGradient(256, 280, 40, 256, 280, 260 * (0.75 + pose.glow * 0.5));
  glow.addColorStop(0, palette.eyeGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = glow;
  context.fillRect(-80, -80, ART_SIZE + 160, ART_SIZE + 160);
  context.restore();
}

function drawAttentionRing(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
): void {
  if (pose.attentionPulse <= 0.01) return;
  context.save();
  context.globalAlpha = pose.attentionPulse;
  context.strokeStyle = palette.alertRing;
  context.lineWidth = 10;
  context.setLineDash([26, 18]);
  context.lineDashOffset = -pose.attentionPulse * 110;
  context.beginPath();
  context.arc(256, 286, 236 * (0.86 + pose.attentionPulse * 0.14), 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawEyes(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
): void {
  const gazeX = pose.eyeLookX * 9;
  const gazeY = pose.eyeLookY * 7;
  const eyeH = clamp(pose.eyeOpen, 0.06, 1) * 64;
  for (const eye of [EYE_LEFT, EYE_RIGHT]) {
    const eyeTop = eye[1] + (64 - eyeH) * 0.55;
    context.fillStyle = palette.eye;
    context.fillRect(eye[0] + gazeX, eyeTop + gazeY, eye[2], eyeH);
    if (pose.eyeOpen > 0.4) {
      context.fillStyle = palette.eyeGlow;
      context.fillRect(eye[0] + gazeX + eye[2] - 10, eyeTop + gazeY + 8, 8, 8);
    }
  }
}

export function drawPixelbotMascot(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  size: number,
): void {
  const scale = size / ART_SIZE;
  context.clearRect(0, 0, size, size);
  context.save();
  context.scale(scale, scale);

  const gradient = context.createLinearGradient(64, 64, 448, 448);
  gradient.addColorStop(0, palette.body);
  gradient.addColorStop(1, palette.bodyDark);

  const floatY = pose.bounceY * 26;
  const tiltDegrees = pose.tilt * 5;
  const antennaWag = pose.antennaWag * 10;
  const legStride = pose.bounceY * 12;
  const leftHandDegrees = pose.leftArmRaise * 95;
  const rightHandDegrees = pose.rightArmRaise * 95;

  drawGlow(context, pose, palette);
  drawAttentionRing(context, pose, palette);

  context.save();
  context.translate(256, 448);
  context.rotate((tiltDegrees * Math.PI) / 180);
  context.translate(-256, -448);

  fillRect(context, BODY_MAIN, gradient);
  fillRect(context, NECK, gradient);
  fillRect(context, BODY_LOWER, gradient);

  fillRotatedRect(context, ANTENNA_LEFT, gradient, antennaWag);
  fillRotatedRect(context, ANTENNA_RIGHT, gradient, -antennaWag);

  fillHand(context, HAND_LEFT, gradient, leftHandDegrees);
  fillHand(context, HAND_RIGHT, gradient, rightHandDegrees);

  context.fillRect(LEG_LEFT[0] + legStride, LEG_LEFT[1] + Math.abs(legStride) * 0.4, LEG_LEFT[2], LEG_LEFT[3]);
  context.fillRect(LEG_RIGHT[0] - legStride, LEG_RIGHT[1] + Math.abs(legStride) * 0.4, LEG_RIGHT[2], LEG_RIGHT[3]);

  context.translate(0, floatY);
  drawEyes(context, pose, palette);

  context.restore();
  context.restore();
}
