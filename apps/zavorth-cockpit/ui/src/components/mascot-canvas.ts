/* oxlint-disable unicorn/no-array-fill-with-reference-type -- CanvasRenderingContext2D.fill is not Array.fill. */
// Canonical Zavorth Green Mascot (120x120 canvas geometry)
import {
  clampMascotValue as clamp,
  mascotBell as bell,
  type MascotPalette,
  type MascotPose,
} from "./mascot-pose.ts";

const ART_SIZE = 120;
const TAU = Math.PI * 2;
const EYE_PUPIL = "#ffffff";
const HAT_AMBER = "#f2a833";
const HAT_LIGHT = "#ffd659";
const HAT_OUTLINE = "rgba(184, 115, 31, 0.7)";

type Point = { x: number; y: number };
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
type Shape = { path: Path2D; bounds: Bounds };

type MascotPaths = {
  body: Shape;
  visor: Shape;
  leftArm: Shape;
  rightArm: Shape;
  leftFoot: Shape;
  rightFoot: Shape;
  leftAntenna: Path2D;
  rightAntenna: Path2D;
};

let cachedPaths: MascotPaths | null = null;

function mascotPaths(): MascotPaths {
  if (cachedPaths) {
    return cachedPaths;
  }

  // Rounded green creature body (x: 26, y: 36, w: 68, h: 58, r: 24)
  const bodyPath = new Path2D();
  bodyPath.roundRect(26, 36, 68, 58, 24);

  // Digital visor / face display (x: 34, y: 48, w: 52, h: 28, r: 12)
  const visorPath = new Path2D();
  visorPath.roundRect(34, 48, 52, 28, 12);

  // Articulated Left Arm (shoulder pivot around x: 26, y: 58)
  const leftArmPath = new Path2D();
  leftArmPath.roundRect(14, 52, 12, 26, 6);

  // Articulated Right Arm (shoulder pivot around x: 94, y: 58)
  const rightArmPath = new Path2D();
  rightArmPath.roundRect(94, 52, 12, 26, 6);

  // Left Foot (x: 36, y: 90, w: 20, h: 10, r: 5)
  const leftFootPath = new Path2D();
  leftFootPath.roundRect(36, 90, 20, 10, 5);

  // Right Foot (x: 64, y: 90, w: 20, h: 10, r: 5)
  const rightFootPath = new Path2D();
  rightFootPath.roundRect(64, 90, 20, 10, 5);

  // Antenna stalks (emerging from upper head curve)
  const leftAntenna = new Path2D("M44 38 Q34 20 28 14");
  const rightAntenna = new Path2D("M76 38 Q86 20 92 14");

  cachedPaths = {
    body: {
      path: bodyPath,
      bounds: { minX: 26, minY: 36, maxX: 94, maxY: 94 },
    },
    visor: {
      path: visorPath,
      bounds: { minX: 34, minY: 48, maxX: 86, maxY: 76 },
    },
    leftArm: {
      path: leftArmPath,
      bounds: { minX: 14, minY: 52, maxX: 26, maxY: 78 },
    },
    rightArm: {
      path: rightArmPath,
      bounds: { minX: 94, minY: 52, maxX: 106, maxY: 78 },
    },
    leftFoot: {
      path: leftFootPath,
      bounds: { minX: 36, minY: 90, maxX: 56, maxY: 100 },
    },
    rightFoot: {
      path: rightFootPath,
      bounds: { minX: 64, minY: 90, maxX: 84, maxY: 100 },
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

function drawEye(
  ctx: CanvasRenderingContext2D,
  center: Point,
  openness: number,
  pose: MascotPose,
  palette: MascotPalette,
) {
  const shifted = {
    x: center.x + pose.gaze.x * 2.2,
    y: center.y + pose.gaze.y * 1.6,
  };

  if (pose.happyEyes < 1) {
    const rx = 5.5;
    const ry = Math.max(0.8, 6.5 * openness * (1 - 0.7 * pose.happyEyes));
    ctx.save();
    ctx.globalAlpha *= (1 - pose.happyEyes) * pose.eyeGlowOpacity;

    const eyeGrad = ctx.createLinearGradient(
      shifted.x - rx,
      shifted.y - ry,
      shifted.x + rx,
      shifted.y + ry,
    );
    eyeGrad.addColorStop(0, palette.eye);
    eyeGrad.addColorStop(1, palette.eyeGlow);
    ctx.fillStyle = eyeGrad;
    ctx.fill(ellipsePath(shifted, rx, ry));

    if (openness > 0.4) {
      ctx.fillStyle = EYE_PUPIL;
      ctx.globalAlpha *= 0.85;
      ctx.fill(ellipsePath({ x: shifted.x + 1.8, y: shifted.y - 1.8 }, 1.6, 1.6));
    }
    ctx.restore();
  }

  if (pose.happyEyes > 0) {
    const arc = new Path2D();
    arc.moveTo(shifted.x - 5.5, shifted.y + 2);
    arc.quadraticCurveTo(shifted.x, shifted.y - 4.5, shifted.x + 5.5, shifted.y + 2);
    ctx.save();
    ctx.globalAlpha *= pose.happyEyes * pose.eyeGlowOpacity;
    ctx.strokeStyle = palette.eyeGlow;
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    ctx.stroke(arc);
    ctx.restore();
  }
}

function drawMouth(ctx: CanvasRenderingContext2D, pose: MascotPose, palette: MascotPalette): void {
  ctx.fillStyle = palette.eye;
  ctx.strokeStyle = palette.eye;
  ctx.lineCap = "round";

  if (pose.mouthRound > 0.05) {
    const radiusX = 1 + 2.5 * pose.mouthRound;
    const radiusY = 1 + 3.2 * pose.mouthRound;
    ctx.fill(ellipsePath({ x: 60, y: 68 }, radiusX, radiusY));
    return;
  }
  if (pose.mouthOpen > 0.05) {
    const grin = new Path2D();
    grin.moveTo(55, 67);
    grin.quadraticCurveTo(60, 67 + 7 * pose.mouthOpen, 65, 67);
    grin.closePath();
    ctx.fill(grin);
    return;
  }
  if (Math.abs(pose.mouthCurve) <= 0.05) {
    return;
  }
  const curve = new Path2D();
  curve.moveTo(55, 67.5);
  curve.quadraticCurveTo(60, 67.5 + 5 * pose.mouthCurve, 65, 67.5);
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
        ctx.fillStyle = index % 2 === 0 ? palette.eyeGlow : palette.antenna;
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
        ctx.strokeStyle = palette.eyeGlow;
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
        ctx.fillStyle = index % 2 === 0 ? palette.eyeGlow : HAT_AMBER;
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
      ctx.fillStyle = palette.eyeGlow;
      ctx.fill(drop);
      ctx.restore();
    }
  }
}

/** Draw one pose of the canonical Zavorth green mascot with antennas and arms. */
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
    ctx.translate(60, 100);
    ctx.scale(stretchX, pose.bodyStretch);
    ctx.translate(-60, -100);
  }
  if (pose.bodyTilt !== 0) {
    ctx.translate(60, 60);
    ctx.rotate(radians(pose.bodyTilt));
    ctx.translate(-60, -60);
  }

  // 1. Two feet at the bottom
  ctx.fillStyle = palette.foot;
  ctx.fill(paths.leftFoot.path);
  ctx.fill(paths.rightFoot.path);

  // 2. Articulated arms (left and right)
  const leftDegrees = pose.leftArmDegrees || pose.leftPodDegrees || 0;
  const rightDegrees = pose.rightArmDegrees || pose.rightPodDegrees || 0;

  rotated(ctx, leftDegrees, { x: 26, y: 58 }, () => {
    ctx.fillStyle = palette.arm;
    ctx.fill(paths.leftArm.path);
  });
  rotated(ctx, rightDegrees, { x: 94, y: 58 }, () => {
    ctx.fillStyle = palette.arm;
    ctx.fill(paths.rightArm.path);
  });

  // 3. Green creature main body
  ctx.fillStyle = gradient(ctx, paths.body, palette);
  ctx.fill(paths.body.path);

  // 4. Dark emerald digital visor display
  ctx.fillStyle = palette.visor;
  ctx.fill(paths.visor.path);

  // 5. Dual antenna stalks with glowing orbs
  const wiggle = pose.antennaDegrees * (1 - pose.antennaDroop);
  ctx.strokeStyle = palette.antenna;
  ctx.lineWidth = 3.6;
  ctx.lineCap = "round";

  // Left Antenna
  rotated(ctx, -pose.antennaDroop * 35, { x: 44, y: 38 }, () => {
    rotated(ctx, wiggle, { x: 34, y: 26 }, () => {
      ctx.stroke(paths.leftAntenna);
      ctx.save();
      ctx.fillStyle = palette.orb;
      ctx.shadowColor = palette.orb;
      ctx.shadowBlur = 8;
      ctx.fill(ellipsePath({ x: 27, y: 13 }, 4.5, 4.5));
      ctx.restore();
    });
  });

  // Right Antenna
  rotated(ctx, pose.antennaDroop * 35, { x: 76, y: 38 }, () => {
    rotated(ctx, wiggle, { x: 86, y: 26 }, () => {
      ctx.stroke(paths.rightAntenna);
      ctx.save();
      ctx.fillStyle = palette.orb;
      ctx.shadowColor = palette.orb;
      ctx.shadowBlur = 8;
      ctx.fill(ellipsePath({ x: 93, y: 13 }, 4.5, 4.5));
      ctx.restore();
    });
  });

  // 6. Accessories, Eyes, Mouth & Particle Effects
  drawHardHat(ctx, pose.hardHat);
  drawEye(ctx, { x: 48, y: 62 }, pose.leftEyeOpenness, pose, palette);
  drawEye(ctx, { x: 72, y: 62 }, pose.rightEyeOpenness, pose, palette);
  drawMouth(ctx, pose, palette);
  drawEffect(ctx, pose, palette);

  ctx.restore();
}
