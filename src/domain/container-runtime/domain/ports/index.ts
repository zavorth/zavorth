export type { IContainerEngine } from './IContainerEngine.js';
export type { IEngineRegistry } from './IEngineRegistry.js';
export type {
  IContainerRuntimeManager,
  ContainerImageOperationResult,
  EngineStatus,
  EnginePreferences,
  ManagerHealth,
} from './IContainerRuntimeManager.js';
export type { IEngineSelector } from './IEngineSelector.js';
export type { IHealthMonitor, HealthCheckResult } from './IHealthMonitor.js';
export type { IVncCredentialGenerator } from './IVncCredentialGenerator.js';
export type { VncCredentials, VncCredentialOptions } from './IVncCredentialGenerator.js';

// Re-export model types
export type { ContainerSpec, ContainerHandle, ContainerStatus, EngineCapabilities, ExecRequest, ExecResult, SnapshotHandle, NetworkType, RestartPolicy, VolumeSpec, PortMapping, HealthCheckSpec, ResourceLimits, GPUSpec, SecuritySpec } from '../models/index.js';
