import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
  SnapshotHandle,
} from '../models/index.js';

/**
 * IContainerEngine — the single, narrow interface every container backend
 * must implement. Docker, Podman, Firecracker, LocalJail, Wasm, RemoteSSH,
 * Kubernetes — all speak this same language. The CRM core never imports a
 * concrete engine.
 */
export interface IContainerEngine {
  readonly name: string;
  readonly capabilities: EngineCapabilities;

  /** Capability detection: is this engine actually usable on this host? */
  isAvailable(): Promise<boolean>;

  /** Create a container from spec. Never falls back silently on failure. */
  create(spec: ContainerSpec): Promise<ContainerHandle>;

  /** One-shot command execution inside a running container. */
  exec(handle: ContainerHandle, request: ExecRequest): Promise<ExecResult>;

  /** Optional: attach a duplex stream to a running container (stdin/stdout/stderr). */
  attach?(handle: ContainerHandle): Promise<AsyncIterable<string>>;

  /** Optional: checkpoint a running container. */
  snapshot?(handle: ContainerHandle): Promise<SnapshotHandle>;

  /** Optional: restore a container from a snapshot. */
  restore?(snapshot: SnapshotHandle): Promise<ContainerHandle>;

  /** Stop and remove a container. Idempotent. */
  remove(handle: ContainerHandle): Promise<void>;

  /**
   * Remove a locally cached image when the engine supports image lifecycle
   * operations. The operation is idempotent: an absent image is already in the
   * requested state.
   */
  removeImage?(image: string): Promise<void>;
}
