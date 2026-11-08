/* oxlint-disable unicorn/no-array-fill-with-reference-type -- CanvasRenderingContext2D.fill is not Array.fill. */
// Canonical Zavorth Robot Vector (120x120 canvas geometry)
import {
  clampMascotValue as clamp,
  mascotBell as bell,
  type MascotPalette,
  type MascotPose,
} from "./mascot-pose.ts";

const ART_SIZE = 120;
const TAU = Math.PI * 2;
const VISOR_BG = "#090d16";
const EYE_CYAN = "#06b6d4";
const EYE_GLOW = "#22d3ee";
const EYE_PUPIL = "#ffffff";
const HAT_AMBER = "#f2a833";
const HAT_LIGHT = "#ffd659";
const HAT_OUTLINE = "rgba(184, 115, 31, 0.7)";

type Point = { x: number; y: number };
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
type Shape = { path: Path2D; bounds: Bounds };

type MascotPaths = {
  chassis: Shape;
  visor: Shape;
  leftPod: Shape;
  rightPod: Shape;
  leftAntenna: Path2D;
  rightAntenna: Path2D;
};

let cachedPaths: MascotPaths | null = null;

function mascotPaths(): MascotPaths {
  if (cachedPaths) {
    return cachedPaths;
  }

  // Rounded rectangle chassis (x: 20, y: 34, w: 80, h: 74, r: 32)
  const chassisPath = new Path2D();
  chassisPath.roundRect(20, 34, 80, 74, 32);

  // Digital visor display (x: 30, y: 52, w: 60, h: 28, r: 14)
  const visorPath = new Path2D();
  visorPath.roundRect(30, 52, 60, 28, 14);

  // Left ear / thruster pod (x: 14, y: 60, w: 8, h: 22, r: 4)
  const leftPodPath = new Path2D();
  leftPodPath.roundRect(14, 60, 8, 22, 4);

  // Right ear / thruster pod (x: 98, y: 60, w: 8, h: 22, r: 4)
  const rightPodPath = new Path2D();
  rightPodPath.roundRect(98, 60, 8, 22, 4);

  // Articulated antenna stalks
  const leftAntenna = new Path2D("M44 38 Q32 18 24 16");
  const rightAntenna = new Path2D("M76 38 Q88 18 96 16");

  cachedPaths = {
    chassis: {
      path: chassisPath,
      bounds: { minX: 20, minY: 34, maxX: 100, maxY: 108 },
    },
    visor: {
      path: visorPath,
      bounds: { minX: 30, minY: 52, maxX: 90, maxY: 80 },
    },
    leftPod: {
      path: leftPodPath,
      bounds: { minX: 14, minY: 60, maxX: 22, maxY: 82 },
    },
    rightPod: {
      path: rightPodPath,
      bounds: { minX: 98, minY: 60, maxX: 106, maxY: 82 },
    },
    leftAntenna,
    rightAntenna,
  };
  return cachedPaths;
}

function gradient(ctx: CanvasRenderingContext2D, shape: Shape, palette: MascotPalette) {
  const { bounds } = shape;
  const fill = ctx.createLinearGradient(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
  fill.addColorStop(0, palette.gradientTop);
  fill.addColorStop(1, palette.gradientBottom);
  return fill;
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function rotated(
  ctx: CanvasRenderingContext2D,
  degrees: number,
  pivot: Point,
  draw: () => void,
): void {
  ctx.save();
  ctx.translate(pivot.x, pivot.y);
  ctx.rotate(radians(degrees));
  ctx.translate(-pivot.x, -pivot.y);
  draw();
  ctx.restore();
}

function ellipsePath(center: Point, radiusX: number, radiusY: number): Path2D {
  const path = new Path2D();
  path.ellipse(center.x, center.y, radiusX, radiusY, 0, 0, TAU);
  return path;
}

function drawEye(ctx: CanvasRenderingContext2D, center: Point, openness: number, pose: MascotPose) {
  const shifted = {
    x: center.x + pose.gaze.x * 2.2,
    y: center.y + pose.gaze.y * 1.6,
  };

  if (pose.happyEyes < 1) {
    const rx = 5.5;
    const ry = Math.max(0.8, 6.5 * openness * (1 - 0.7 * pose.happyEyes));
    ctx.save();
    ctx.globalAlpha *= (1 - pose.happyEyes) * pose.eyeGlowOpacity;
    
    // Glowing cyan visor eye
    const eyeGrad = ctx.createLinearGradient(shifted.x - rx, shifted.y - ry, shifted.x + rx, shifted.y + ry);
    eyeGrad.addColorStop(0, EYE_CYAN);
    eyeGrad.addColorStop(1, EYE_GLOW);
    ctx.fillStyle = eyeGrad;
    ctx.fill(ellipsePath(shifted, rx, ry));

    // Specular eye highlight
    if (openness > 0.4) {
      ctx.fillStyle = EYE_PUPIL;
      ctx.globalAlpha *= 0.85;
      ctx.fill(ellipsePath({ x: shifted.x + 1.8, y: shifted.y - 1.8 }, 1.6, 1.6));
    }
    ctx.restore();
  }

  // Cheerful arc eyes
  if (pose.happyEyes > 0) {
    const arc = new Path2D();
    arc.moveTo(shifted.x - 5.5, shifted.y + 2);
    arc.quadraticCurveTo(shifted.x, shifted.y - 4.5, shifted.x + 5.5, shifted.y + 2);
    ctx.save();
    ctx.globalAlpha *= pose.happyEyes * pose.eyeGlowOpacity;
    ctx.strokeStyle = EYE_GLOW;
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.stroke(arc);
    ctx.restore();
  }
}

function drawMouth(ctx: CanvasRenderingContext2D, pose: MascotPose): void {
  ctx.fillStyle = EYE_CYAN;
  ctx.strokeStyle = EYE_CYAN;
  ctx.lineCap = "round";

  if (pose.mouthRound > 0.05) {
    const radiusX = 1 + 2.5 * pose.mouthRound;
    const radiusY = 1 + 3.2 * pose.mouthRound;
    ctx.fill(ellipsePath({ x: 60, y: 72 }, radiusX, radiusY));
    return;
  }
  if (pose.mouthOpen > 0.05) {
    const grin = new Path2D();
    grin.moveTo(54, 71);
    grin.quadraticCurveTo(60, 71 + 8 * pose.mouthOpen, 66, 71);
    grin.closePath();
    ctx.fill(grin);
    return;
  }
  if (Math.abs(pose.mouthCurve) <= 0.05) {
    return;
  }
  const curve = new Path2D();
  curve.moveTo(54, 71.5);
  curve.quadraticCurveTo(60, 71.5 + 5 * pose.mouthCurve, 66, 71.5);
  ctx.lineWidth = 1.8;
  ctx.stroke(curve);
}

function drawHardHat(ctx: CanvasRenderingContext2D, amount: number): void {
  if (amount <= 0.01) {
    return;
  }
  const dome = new Path2D("M45 28 C47 20 54 16 60 16 C66 16 73 20 75 28 L45 28 Z");
  const brim = new Path2D(
    "M43 27 L77 27 Q79 27 79 29 L79 30 Q79 32 77 32 L43 32 Q41 32 41 30 L41 29 Q41 27 43 27 Z",
  );

  ctx.save();
  ctx.globalAlpha *= amount;
  ctx.translate(60, 28 - 14 * (1 - amount));
  ctx.rotate(radians(-4));
  ctx.translate(-60, -28);
  const fill = ctx.createLinearGradient(60, 16, 60, 29);
  fill.addColorStop(0, HAT_LIGHT);
  fill.addColorStop(1, HAT_AMBER);
  ctx.fillStyle = fill;
  ctx.fill(dome);
  ctx.strokeStyle = HAT_OUTLINE;
  ctx.lineWidth = 0.8;
  ctx.stroke(dome);
  ctx.fillStyle = HAT_AMBER;
  ctx.fill(brim);
  ctx.stroke(brim);
  ctx.restore();
}

function sparklePath(center: Point, size: number): Path2D {
  const path = new Path2D();
  path.moveTo(center.x, center.y - size);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const) {
    path.quadraticCurveTo(center.x, center.y, center.x + size * dx, center.y + size * dy);
  }
  path.closePath();
  return path;
}

function drawEffect(ctx: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette): void {
  switch (pose.effect) {
    case "none":
      return;
    case "sparkles":
      for (let index = 0; index < 6; index += 1) {
        const phase = (pose.effectPhase + index * 0.37) % 1;
        const alpha = bell(phase);
        if (alpha <= 0.05) {
          continue;
        }
        const angle = Math.PI + (Math.PI * (index + 0.5)) / 6;
        const center = {
          x: 60 + Math.cos(angle) * (50 + (index % 3) * 4),
          y: 55 + Math.sin(angle) * (40 + ((index * 5) % 3) * 4),
        };
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.fillStyle = index % 2 === 0 ? EYE_GLOW : palette.antenna;
        ctx.fill(sparklePath(center, 2.5 + 2 * alpha));
        ctx.restore();
      }
      return;
    case "zzz":
      for (let index = 0; index < 3; index += 1) {
        const phase = (pose.effectPhase + index * 0.33) % 1;
        const alpha = phase < 0.2 ? phase / 0.2 : 1 - (phase - 0.2) / 0.8;
        if (alpha <= 0.05) {
          continue;
        }
        const position: Point = {
          x: 86 + 14 * phase + 2 * Math.sin(phase * 4 * Math.PI),
          y: 24 - 20 * phase,
        };
        const size = 6 + 4 * phase;
        const path = new Path2D();
        const width = size * 0.62;
        const height = size * 0.78;
        path.moveTo(position.x - width / 2, position.y - height / 2);
        path.lineTo(position.x + width / 2, position.y - height / 2);
        path.lineTo(position.x - width / 2, position.y + height / 2);
        path.lineTo(position.x + width / 2, position.y + height / 2);
        ctx.save();
        ctx.globalAlpha *= alpha * 0.9;
        ctx.strokeStyle = EYE_GLOW;
        ctx.lineWidth = Math.max(1.2, size * 0.16);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke(path);
        ctx.restore();
      }
      return;
    case "sparks":
      for (let index = 0; index < 5; index += 1) {
        const rawPhase = pose.effectPhase - index * 0.025;
        if (rawPhase < 0 || rawPhase >= 0.45) {
          continue;
        }
        const alpha = rawPhase < 0.08 ? rawPhase / 0.08 : 1 - (rawPhase - 0.08) / 0.37;
        const angle = radians(-160 + index * 35);
        const radius = 5 + (12 * rawPhase) / 0.45;
        const particleSize = 2.2 + (index % 3) * 0.8;
        const center = {
          x: clamp(106 + Math.cos(angle) * radius, particleSize, ART_SIZE - particleSize),
          y: clamp(66 + Math.sin(angle) * radius, particleSize, ART_SIZE - particleSize),
        };
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.fillStyle = index % 2 === 0 ? EYE_GLOW : HAT_AMBER;
        ctx.fill(sparklePath(center, particleSize));
        ctx.restore();
      }
      return;
    case "sweat": {
      const alpha = bell(pose.effectPhase);
      if (alpha <= 0.02) {
        return;
      }
      const center = { x: 38, y: 38 + 7 * pose.effectPhase };
      const drop = new Path2D();
      drop.moveTo(center.x, center.y - 3);
      drop.bezierCurveTo(center.x - 4, center.y + 1, center.x - 2, center.y + 3, center.x, center.y + 3);
      drop.bezierCurveTo(center.x + 2, center.y + 3, center.x + 4, center.y + 1, center.x, center.y - 3);
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.fillStyle = EYE_GLOW;
      ctx.fill(drop);
      ctx.restore();
    }
  }
}

/** Draw one pose of the canonical Zavorth antenna robot mascot. */
export function drawMascot(
  pose: MascotPose,
  palette: MascotPalette,
  ctx: CanvasRenderingContext2D,
  size: number,
): void {
  const paths = mascotPaths();
  ctx.save();
  ctx.scale(size / ART_SIZE, size / ART_SIZE);

  if (pose.bodyStretch !== 1) {
    const stretchX = clamp(1 + (1 - pose.bodyStretch) * 0.5, 0.97, 1.03);
    ctx.translate(60, 110);
    ctx.scale(stretchX, pose.bodyStretch);
    ctx.translate(-60, -110);
  }
  if (pose.bodyTilt !== 0) {
    ctx.translate(60, 60);
    ctx.rotate(radians(pose.bodyTilt));
    ctx.translate(-60, -60);
  }

  // 1. Hover thruster glow at bottom base
  ctx.save();
  ctx.fillStyle = "rgba(34, 211, 238, 0.6)";
  ctx.shadowColor = "#22d3ee";
  ctx.shadowBlur = 10;
  ctx.fill(ellipsePath({ x: 60, y: 112 }, 16, 3.5));
  ctx.restore();

  // 2. Articulated side ear pods / thruster modules
  const leftDegrees = pose.leftPodDegrees || 0;
  const rightDegrees = pose.rightPodDegrees || 0;
  rotated(ctx, leftDegrees, { x: 18, y: 71 }, () => {
    ctx.fillStyle = palette.ear;
    ctx.fill(paths.leftPod.path);
  });
  rotated(ctx, rightDegrees, { x: 102, y: 71 }, () => {
    ctx.fillStyle = palette.ear;
    ctx.fill(paths.rightPod.path);
  });

  // 3. Main emerald chassis head
  ctx.fillStyle = gradient(ctx, paths.chassis, palette);
  ctx.fill(paths.chassis.path);

  // 4. Digital visor screen
  ctx.fillStyle = VISOR_BG;
  ctx.fill(paths.visor.path);

  // 5. Dual antenna stalks with glowing cyan orb tips
  const wiggle = pose.antennaDegrees * (1 - pose.antennaDroop);
  ctx.strokeStyle = palette.antenna;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";

  // Left Antenna
  rotated(ctx, -pose.antennaDroop * 35, { x: 44, y: 38 }, () => {
    rotated(ctx, wiggle, { x: 34, y: 27 }, () => {
      ctx.stroke(paths.leftAntenna);
      // Glowing orb tip
      ctx.save();
      ctx.fillStyle = palette.orb;
      ctx.shadowColor = palette.orb;
      ctx.shadowBlur = 8;
      ctx.fill(ellipsePath({ x: 23, y: 15 }, 5, 5));
      ctx.restore();
    });
  });

  // Right Antenna
  rotated(ctx, pose.antennaDroop * 35, { x: 76, y: 38 }, () => {
    rotated(ctx, wiggle, { x: 86, y: 27 }, () => {
      ctx.stroke(paths.rightAntenna);
      // Glowing orb tip
      ctx.save();
      ctx.fillStyle = palette.orb;
      ctx.shadowColor = palette.orb;
      ctx.shadowBlur = 8;
      ctx.fill(ellipsePath({ x: 97, y: 15 }, 5, 5));
      ctx.restore();
    });
  });

  // 6. Accessories, Eyes, Mouth & Particle Effects
  drawHardHat(ctx, pose.hardHat);
  drawEye(ctx, { x: 46, y: 66 }, pose.leftEyeOpenness, pose);
  drawEye(ctx, { x: 74, y: 66 }, pose.rightEyeOpenness, pose);
  drawMouth(ctx, pose);
  drawEffect(ctx, pose, palette);

  ctx.restore();
}
