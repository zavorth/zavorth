/**
 * ContainerSpec — value object describing everything needed to create an
 * isolated execution environment through any ContainerEngine.
 *
 * Pure domain model: zero infrastructure imports. Any engine (Docker,
 * Podman, Firecracker, LocalJail, Wasm, RemoteSSH, etc.) must be able to
 * honour this contract.
 */
export type NetworkType = 'none' | 'bridge' | 'host' | 'vnc' | 'custom';

export type RestartPolicy = 'no' | 'on-failure' | 'always' | 'unless-stopped';

export interface VolumeSpec {
  readonly type: 'bind' | 'tmpfs' | 'named' | 'secret';
  readonly source: string;
  readonly target: string;
  readonly readOnly?: boolean;
}

export interface PortMapping {
  readonly containerPort: number;
  readonly hostPort?: number;
  readonly host?: string; // '127.0.0.1' by default — never 0.0.0.0
}

export interface HealthCheckSpec {
  readonly cmd: readonly string[];
  readonly intervalMs?: number;
  readonly timeoutMs?: number;
  readonly retries?: number;
}

export interface ResourceLimits {
  readonly cpus?: number;
  readonly memory?: string; // e.g. '4g', '512m'
  readonly pids?: number;
}

export interface GPUSpec {
  readonly vendor: 'nvidia' | 'amd' | 'intel' | 'auto';
  readonly count: number | 'all';
}

export interface SecuritySpec {
  readonly capabilities?: readonly string[];
  readonly seccomp?: string;
  readonly apparmor?: string;
  readonly selinux?: string;
  readonly readOnlyRootfs?: boolean;
  readonly noNewPrivileges?: boolean;
  readonly capDropAll?: boolean;
}

export interface ContainerSpec {
  readonly image: string;
  readonly command?: readonly string[];
  readonly args?: readonly string[];
  readonly env?: Record<string, string>;
  readonly workingDir?: string;
  readonly user?: string; // '1000:1000' or 'root'
  readonly network?: {
    readonly type: NetworkType;
    readonly customName?: string;
    readonly ports?: readonly PortMapping[];
  };
  readonly volumes?: readonly VolumeSpec[];
  readonly resources?: ResourceLimits;
  readonly gpu?: GPUSpec;
  readonly security?: SecuritySpec;
  readonly init?: boolean;
  readonly tty?: boolean;
  readonly stdin?: boolean;
  readonly labels?: Record<string, string>;
  readonly annotations?: Record<string, string>;
  readonly ttlMs?: number; // auto-destroy after this
  readonly healthCheck?: HealthCheckSpec;
  readonly restartPolicy?: RestartPolicy;
  readonly timeoutMsFromSpec?: number; // custom timeout from spec
}
