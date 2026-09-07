import type { MascotPalette } from './mascot-palette';
import type { MascotPose } from './mascot-pose';

export interface MascotArtProvider {
  readonly id: string;
  draw(context: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette, size: number): void;
}

const DEFAULT_ART: MascotArtProvider = {
  id: 'orbital-companion',
  draw(context, pose, palette, size) {
    const center = size / 2;
    const bodyRadius = size * 0.26 * (1 + pose.scalePulse * 0.08);
    const yOffset = pose.bounceY * size * 0.08;

    context.clearRect(0, 0, size, size);
    context.save();
    context.translate(center, center + yOffset);
    context.rotate(pose.tilt * 0.35);

    drawGlow(context, pose, palette, bodyRadius);
    drawOrbit(context, pose, palette, bodyRadius, size);
    drawAntenna(context, pose, palette, bodyRadius, size);
    drawBody(context, palette, bodyRadius);
    drawEye(context, pose, palette, bodyRadius);
    drawBlush(context, pose, palette, bodyRadius);
    drawMouth(context, pose, palette, bodyRadius);
    drawAttentionRing(context, pose, palette, bodyRadius);

    context.restore();
  },
};

function drawGlow(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
): void {
  if (pose.glow <= 0.01) {
    return;
  }
  const glowRadius = bodyRadius * (2 + pose.glow);
  const gradient = context.createRadialGradient(0, 0, bodyRadius * 0.5, 0, 0, glowRadius);
  gradient.addColorStop(0, palette.eyeGlow);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.save();
  context.globalAlpha = 0.25 + pose.glow * 0.35;
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(0, 0, glowRadius, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawOrbit(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
  size: number,
): void {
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
}

function drawAntenna(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
  size: number,
): void {
  context.strokeStyle = palette.bodyDark;
  context.lineWidth = Math.max(1, size * 0.014);
  context.beginPath();
  context.moveTo(0, -bodyRadius);
  context.quadraticCurveTo(
    pose.antennaWag * bodyRadius * 0.6,
    -bodyRadius * 1.5,
    pose.antennaWag * bodyRadius * 0.9,
    -bodyRadius * 1.7,
  );
  context.stroke();
  context.fillStyle = palette.accent;
  context.beginPath();
  context.arc(pose.antennaWag * bodyRadius * 0.9, -bodyRadius * 1.7, Math.max(1.5, size * 0.022), 0, Math.PI * 2);
  context.fill();
}

function drawBody(
  context: CanvasRenderingContext2D,
  palette: MascotPalette,
  bodyRadius: number,
): void {
  const gradient = context.createLinearGradient(0, -bodyRadius, 0, bodyRadius);
  gradient.addColorStop(0, palette.body);
  gradient.addColorStop(1, palette.bodyDark);
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(0, 0, bodyRadius, 0, Math.PI * 2);
  context.fill();
}

function drawEye(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
): void {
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
}

function drawBlush(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
): void {
  if (pose.blush <= 0.05) {
    return;
  }
  context.save();
  context.globalAlpha = pose.blush * 0.7;
  context.fillStyle = palette.blush;
  context.beginPath();
  context.ellipse(-bodyRadius * 0.55, bodyRadius * 0.35, bodyRadius * 0.22, bodyRadius * 0.13, 0, 0, Math.PI * 2);
  context.ellipse(bodyRadius * 0.55, bodyRadius * 0.35, bodyRadius * 0.22, bodyRadius * 0.13, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawMouth(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
): void {
  if (pose.mouthOpen <= 0.05) {
    return;
  }
  context.fillStyle = palette.bodyDark;
  context.beginPath();
  context.ellipse(0, bodyRadius * 0.55, bodyRadius * 0.16, bodyRadius * 0.16 * pose.mouthOpen, 0, 0, Math.PI * 2);
  context.fill();
}

function drawAttentionRing(
  context: CanvasRenderingContext2D,
  pose: MascotPose,
  palette: MascotPalette,
  bodyRadius: number,
): void {
  if (pose.attentionPulse <= 0.01) {
    return;
  }
  const ringRadius = bodyRadius * (1.15 + pose.attentionPulse * 0.4);
  context.save();
  context.globalAlpha = pose.attentionPulse;
  context.strokeStyle = palette.alertRing;
  context.lineWidth = Math.max(1, bodyRadius * 0.08);
  context.setLineDash([bodyRadius * 0.18, bodyRadius * 0.12]);
  context.lineDashOffset = -pose.attentionPulse * bodyRadius * 2;
  context.beginPath();
  context.arc(0, 0, ringRadius, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

export function registerArtProviders(): Map<string, MascotArtProvider> {
  return new Map([[DEFAULT_ART.id, DEFAULT_ART]]);
}
