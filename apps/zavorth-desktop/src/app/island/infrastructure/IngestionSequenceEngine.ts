import { clampScalar, lerpScalar, MotionCurves, normalizedSegment } from '../motion/Interpolation';

export const INGESTION_METRICS = {
  STAGE_WIDTH: 640,
  STAGE_HEIGHT: 176,
  CARD_X: 10,
  CARD_Y: 42,
  CARD_WIDTH: 620,
  CARD_HEIGHT: 124,
  CARD_CORNER_RADIUS: 20,
  REST_CENTER_X: 140,
  REST_CENTER_Y: 104,
  SENTINEL_REST_DIAMETER: 62,
  POINTER_FOLLOW_MIN_X: 60,
  POINTER_FOLLOW_MAX_X: 580,
  LABEL_ANCHOR_X: 196,
  LABEL_ANCHOR_Y: 94,
  PROGRESS_BAR_START_X: 46,
  PROGRESS_BAR_END_X: 520,
  PROGRESS_BAR_Y: 118,
  SELECTION_CENTER_X: 60,
  SELECTION_CENTER_Y: 101,
  SELECTION_DIAMETER: 62,
  LOCK_ANGLE_START: 60,
  LOCK_ANGLE_FINISH: 90,
  APERTURE_AJAR: 0.2,
  APERTURE_OPEN: 0.42,
  APERTURE_MAX: 0.5,
  TIME_DROP_MOMENTUM: 1.95,
  TIME_INGEST_START: 2.03,
  TIME_INGEST_END: 2.33,
  TIME_APERTURE_CLOSE: 2.42,
  TIME_PROCESSING_STAGE_1: 2.6,
  TIME_PROCESSING_STAGE_END: 2.88,
  TIME_CONDENSATION_END: 3.23,
  TIME_PROGRESS_BAR_ENTRY: 3.0,
  TIME_PROGRESS_ACTIVATION: 3.25,
  INTEGRATION_SUB_STEP: 1 / 240,
  ENTRY_START_OFFSET: 1.55,
} as const;

export interface IngestionFrame {
  sentinelX: number;
  sentinelY: number;
  sentinelRadius: number;
  squishFactorX: number;
  squishFactorY: number;
  rotationRadians: number;
  apertureProgress: number;
  eyeShape: 'normal' | 'look_up' | 'wink' | 'closed' | 'happy';
  cardOpacity: number;
  fileIconScale: number;
  fileIconX: number;
  fileIconY: number;
  fileIconOpacity: number;
  progressBarProgress: number;
  progressBarOpacity: number;
  auraGlowOpacity: number;
}

function calculateOrbPulse(time: number): { squishX: number; squishY: number } {
  const t0 = INGESTION_METRICS.TIME_INGEST_END;
  const elapsed = time - t0;
  if (elapsed < 0 || elapsed > 0.8) {
    return { squishX: 1, squishY: 1 };
  }
  // Damped harmonic pulse on absorption
  const decay = Math.exp(-4 * elapsed);
  const oscillation = Math.sin(elapsed * Math.PI * 8) * decay * 0.18;
  return {
    squishX: 1 + oscillation,
    squishY: 1 - oscillation,
  };
}

export function computeIngestionProgress(elapsedSeconds: number, totalDuration = 4.2): number {
  if (elapsedSeconds < INGESTION_METRICS.TIME_PROGRESS_ACTIVATION) return 0;
  return clampScalar(
    (elapsedSeconds - INGESTION_METRICS.TIME_PROGRESS_ACTIVATION) /
      (totalDuration - INGESTION_METRICS.TIME_PROGRESS_ACTIVATION),
    0,
    1,
  );
}

export function computeIngestionFrame(
  timelineSeconds: number,
  pointerTargetX = INGESTION_METRICS.REST_CENTER_X,
): IngestionFrame {
  const sentinelBaseRadius = INGESTION_METRICS.SENTINEL_REST_DIAMETER / 2;
  const constrainedPointerX = clampScalar(
    pointerTargetX,
    INGESTION_METRICS.POINTER_FOLLOW_MIN_X,
    INGESTION_METRICS.POINTER_FOLLOW_MAX_X,
  );

  let sentinelX: number = INGESTION_METRICS.REST_CENTER_X;
  let sentinelY: number = INGESTION_METRICS.REST_CENTER_Y;
  let radius: number = sentinelBaseRadius;
  let squishX: number = 1;
  let squishY: number = 1;
  const rotation: number = 0;
  let aperture: number = 0;
  let eyeShape: IngestionFrame['eyeShape'] = 'normal';
  const cardOpacity: number = 1;
  let fileScale: number = 1;
  const fileX: number = INGESTION_METRICS.REST_CENTER_X;
  let fileY: number = 18;
  let fileOpacity: number = 0;
  let progressBarProgress: number = 0;
  let progressBarOpacity: number = 0;
  let auraGlow: number = 0.2;

  if (timelineSeconds < INGESTION_METRICS.ENTRY_START_OFFSET) {
    // Stage 1: Pointer tracking prior to file capture
    sentinelX = lerpScalar(sentinelX, constrainedPointerX, 0.4);
    eyeShape = 'look_up';
    aperture = INGESTION_METRICS.APERTURE_AJAR;
    fileOpacity = 0;
  } else if (timelineSeconds < INGESTION_METRICS.TIME_DROP_MOMENTUM) {
    // Stage 2: File descent towards sentinel field
    const dropProg = normalizedSegment(
      timelineSeconds,
      INGESTION_METRICS.ENTRY_START_OFFSET,
      INGESTION_METRICS.TIME_DROP_MOMENTUM,
    );
    fileOpacity = MotionCurves.easeOutCubic(dropProg);
    fileY = lerpScalar(0, INGESTION_METRICS.REST_CENTER_Y - 32, MotionCurves.easeInCubic(dropProg));
    sentinelX = lerpScalar(constrainedPointerX, INGESTION_METRICS.REST_CENTER_X, dropProg);
    aperture = lerpScalar(
      INGESTION_METRICS.APERTURE_AJAR,
      INGESTION_METRICS.APERTURE_MAX,
      MotionCurves.easeOutCubic(dropProg),
    );
    eyeShape = 'look_up';
  } else if (timelineSeconds < INGESTION_METRICS.TIME_INGEST_END) {
    // Stage 3: Particle absorption and aura expansion
    const ingestProg = normalizedSegment(
      timelineSeconds,
      INGESTION_METRICS.TIME_DROP_MOMENTUM,
      INGESTION_METRICS.TIME_INGEST_END,
    );
    fileOpacity = 1 - MotionCurves.easeInCubic(ingestProg);
    fileScale = 1 - 0.7 * ingestProg;
    fileY = lerpScalar(
      INGESTION_METRICS.REST_CENTER_Y - 32,
      INGESTION_METRICS.REST_CENTER_Y,
      MotionCurves.easeInCubic(ingestProg),
    );
    const pulse = calculateOrbPulse(timelineSeconds);
    squishX = pulse.squishX;
    squishY = pulse.squishY;
    aperture = lerpScalar(INGESTION_METRICS.APERTURE_MAX, 0, ingestProg);
    auraGlow = 0.8;
  } else if (timelineSeconds < INGESTION_METRICS.TIME_CONDENSATION_END) {
    // Stage 4: Condensation towards telemetry bar
    const condenseProg = normalizedSegment(
      timelineSeconds,
      INGESTION_METRICS.TIME_INGEST_END,
      INGESTION_METRICS.TIME_CONDENSATION_END,
    );
    fileOpacity = 0;
    const pulse = calculateOrbPulse(timelineSeconds);
    squishX = pulse.squishX;
    squishY = pulse.squishY;
    radius = lerpScalar(sentinelBaseRadius, 10, MotionCurves.easeInOutCubic(condenseProg));
    sentinelX = lerpScalar(
      INGESTION_METRICS.REST_CENTER_X,
      INGESTION_METRICS.PROGRESS_BAR_START_X,
      MotionCurves.easeInOutCubic(condenseProg),
    );
    sentinelY = lerpScalar(
      INGESTION_METRICS.REST_CENTER_Y,
      INGESTION_METRICS.PROGRESS_BAR_Y,
      MotionCurves.easeInOutCubic(condenseProg),
    );
    eyeShape = 'happy';
  } else {
    // Stage 5: Telemetry streaming
    radius = 10;
    sentinelY = INGESTION_METRICS.PROGRESS_BAR_Y;
    const progress = computeIngestionProgress(timelineSeconds);
    sentinelX = lerpScalar(
      INGESTION_METRICS.PROGRESS_BAR_START_X,
      INGESTION_METRICS.PROGRESS_BAR_END_X,
      progress,
    );
    progressBarProgress = progress;
    progressBarOpacity = 1;
    auraGlow = 0.5;
  }

  return {
    sentinelX,
    sentinelY,
    sentinelRadius: radius,
    squishFactorX: squishX,
    squishFactorY: squishY,
    rotationRadians: rotation,
    apertureProgress: aperture,
    eyeShape,
    cardOpacity,
    fileIconScale: fileScale,
    fileIconX: fileX,
    fileIconY: fileY,
    fileIconOpacity: fileOpacity,
    progressBarProgress,
    progressBarOpacity,
    auraGlowOpacity: auraGlow,
  };
}
