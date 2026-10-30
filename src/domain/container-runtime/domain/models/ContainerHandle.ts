/**
 * ContainerHandle — opaque reference to a live container, returned by any
 * ContainerEngine after create(). Consumers never touch engine internals;
 * they operate exclusively through this handle.
 */
export type ContainerStatus =
  | 'creating'
  | 'running'
  | 'stopped'
  | 'error'
  | 'exited';

export interface PortMapping {
  readonly hostPort: number;
  readonly containerPort: number;
}

export interface ContainerHandle {
  readonly id: string;
  readonly engine: string; // engine name that owns this handle
  readonly status: ContainerStatus;
  readonly ports: readonly PortMapping[];
  readonly urls: readonly string[]; // http://, vnc://, ws:// discovered at runtime
  readonly createdAt: Date;
  readonly expiresAt?: Date; // ttl-based auto-destruction
}
