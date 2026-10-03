// Core Engine
export * from './core/SpringKinematics.js';
export * from './core/BusyGate.js';
export * from './core/StateMachine.js';
export * from './core/ProceduralAudio.js';

// Aegis Visuals & Swarm
export * from './aegis/AegisGeometry.js';
export * from './aegis/AegisOptics.js';
export * from './aegis/AegisSwarm.js';
export * from './aegis/AegisRenderer.js';
export {
  AegisOrbBot,
  ZavorthSubagent,
  ZAVORTH_ORB_SKINS,
  SUBAGENT_ROLES,
  computeSubagentSlots,
  type OrbSkin,
  type SubagentRole,
  type SlotConfig,
  Ease,
  hexRgb,
  rgba,
} from './aegis/AegisOrbBot.js';
