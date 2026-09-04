import type { MascotPalette, MascotPose } from './mascot-pose.types.js';

export interface MascotCanvasOptions {
  readonly size: number;
}

/**
 * Procedural orbital-satellite companion drawn on 2D canvas.
 * Original Zavorth artwork: round body, single visor eye, orbit ring
 * with satellite dot, antenna, blush. Stateless draw from a pose.
 */
export function drawMascot(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  options: MascotCanvasOptions,
): void {
  const size = Math.max(24, Math.floor(options.size));
  const center = size / 2;
  const bodyRadius = size * 0.26 * (1 + pose.scalePulse * 0.08);
  const yOffset = pose.bounceY * size * 0.08;

  context.clearRect(0, 0, size, size);
  context.save();
  context.translate(center, center + yOffset);
  context.rotate(pose.tilt * 0.35);

  if (pose.glow > 0.01) {
    const glowRadius = bodyRadius * (2 + pose.glow);
    const glow = context.createRadialGradient(0, 0, bodyRadius * 0.5, 0, 0, glowRadius);
    glow.addColorStop(0, palette.eyeGlow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.25 + pose.glow * 0.35;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 0, glowRadius, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.strokeStyle = palette.ring;
  context.lineWidth = Math.max(1, size * 0.012);
  context.globalAlpha = 0.8;
  context.beginPath();
  context.ellipse(0, 0, bodyRadius * 1.9, bodyRadius * 0.75, -0.4, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = 1;
  const dotX = Math.cos(pose.orbitAngle) * bodyRadius * 1.9;
  const dotY = Math.sin(pose.orbitAngle) * bodyRadius * 0.75;
  context.save();
  context.translate(dotX, dotY);
  context.rotate(-0.4);
  context.fillStyle = palette.accent;
  context.beginPath();
  context.arc(0, 0, Math.max(1.5, size * 0.02), 0, Math.PI * 2);
  context.fill();
  context.restore();

  context.strokeStyle = palette.bodyDark;
  context.lineWidth = Math.max(1, size * 0.014);
  context.beginPath();
  context.moveTo(0, -bodyRadius);
  context.quadraticCurveTo(pose.antennaWag * bodyRadius * 0.6, -bodyRadius * 1.5, pose.antennaWag * bodyRadius * 0.9, -bodyRadius * 1.7);
  context.stroke();
  context.fillStyle = palette.accent;
  context.beginPath();
  context.arc(pose.antennaWag * bodyRadius * 0.9, -bodyRadius * 1.7, Math.max(1.5, size * 0.022), 0, Math.PI * 2);
  context.fill();

  const bodyGradient = context.createLinearGradient(0, -bodyRadius, 0, bodyRadius);
  bodyGradient.addColorStop(0, palette.body);
  bodyGradient.addColorStop(1, palette.bodyDark);
  context.fillStyle = bodyGradient;
  context.beginPath();
  context.arc(0, 0, bodyRadius, 0, Math.PI * 2);
  context.fill();

  const eyeW = bodyRadius * 1.1;
  const eyeH = Math.max(1, bodyRadius * 0.62 * pose.eyeOpen);
  const eyeX = pose.eyeLookX * bodyRadius * 0.18;
  const eyeY = pose.eyeLookY * bodyRadius * 0.14;
  context.fillStyle = palette.eye;
  context.beginPath();
  context.ellipse(eyeX, eyeY, eyeW / 2, eyeH / 2, 0, 0, Math.PI * 2);
  context.fill();
  if (pose.eyeOpen > 0.4) {
    context.fillStyle = palette.eyeGlow;
    context.beginPath();
    context.arc(eyeX + eyeW * 0.18, eyeY - eyeH * 0.12, Math.max(1, bodyRadius * 0.09), 0, Math.PI * 2);
    context.fill();
  }

  if (pose.blush > 0.05) {
    context.globalAlpha = pose.blush * 0.7;
    context.fillStyle = palette.blush;
    context.beginPath();
    context.ellipse(-bodyRadius * 0.55, bodyRadius * 0.35, bodyRadius * 0.22, bodyRadius * 0.13, 0, 0, Math.PI * 2);
    context.ellipse(bodyRadius * 0.55, bodyRadius * 0.35, bodyRadius * 0.22, bodyRadius * 0.13, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  if (pose.mouthOpen > 0.05) {
    context.fillStyle = palette.bodyDark;
    context.beginPath();
    context.ellipse(0, bodyRadius * 0.55, bodyRadius * 0.16, bodyRadius * 0.16 * pose.mouthOpen, 0, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}
