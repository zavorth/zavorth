import './infrastructure/swarm-overlay.css';

export type {
  SwarmAgentDescriptor,
  SwarmMotionConfig,
  SwarmPoint,
  SwarmProgressSnapshot,
  SwarmRect,
  SwarmTaskCategory,
} from './domain/SwarmMotionTypes';
export {
  computeKineticTilt,
  computeOrganicControlPoint,
  easeOutCubic,
  easeOutQuart,
  evaluateQuadraticBezier,
} from './domain/SwarmBezierPhysics';
export { classifyElementRole } from './domain/SwarmSemanticClassifier';
export { SwarmOverlayEngine, type SwarmTask } from './infrastructure/SwarmOverlayEngine';
export {
  buildIframeSwarmSnippet,
  buildIframeLiveStreamHostHtml,
} from './infrastructure/buildIframeSwarmScript';
export { SwarmLiveCaret, type SwarmLiveCaretProps } from './presentation/SwarmLiveCaret';
export {
  useSwarmPreviewOverlay,
  type UseSwarmPreviewOverlayOptions,
} from './presentation/useSwarmPreviewOverlay';
