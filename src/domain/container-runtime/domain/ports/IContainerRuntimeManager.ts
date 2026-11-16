import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../models/index.js';

export interface EngineStatus {
  readonly name: string;
  readonly available: boolean;
  readonly capabilities: EngineCapabilities;
}

export interface EnginePreferences {
  readonly preferDesktop?: boolean;
  readonly preferRootless?: boolean;
  readonly preferNoDaemon?: boolean;
  readonly exclude?: readonly string[]; // engine names to never consider
}

export interface ManagerHealth {
  readonly healthy: boolean;
  readonly engines: readonly EngineStatus[];
  readonly activeContainers: number;
  readonly message?: string;
}

/**
 * IContainerRuntimeManager — the CRM orchestration API. One interface for
 * every consumer (sparks, browser, terminal, MCP, desktop). The manager
 * picks the best engine, applies fallback chains, and monitors health.
 */
export interface ContainerImageOperationResult {
  readonly ok: boolean;
  readonly detail: string;
  readonly engines: readonly string[];
}

export interface IContainerRuntimeManager {
  create(spec: ContainerSpec, preferences?: EnginePreferences): Promise<ContainerHandle>;
  exec(handle: ContainerHandle, request: ExecRequest): Promise<ExecResult>;
  remove(handle: ContainerHandle): Promise<void>;
  /**
   * Removes an image from every available engine that owns local images.
   * An image that is already absent is treated as successfully removed.
   */
  removeImage(image: string): Promise<ContainerImageOperationResult>;
  listEngines(): Promise<readonly EngineStatus[]>;
  listContainers(): Promise<readonly ContainerHandle[]>;
  health(): Promise<ManagerHealth>;
  shutdown(): Promise<void>;

  /**
   * Lista engines registrados de forma síncrona (sem verificar disponibilidade).
   * Útil para contextos síncronos como health check e introspecção.
   */
  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[];
}
