/**
 * Host Pre-flight Sanity Check Contract
 *
 * Defines the health verification contract for host runtime environment,
 * covering host disk space, open ports, Docker daemon status, and Node/Bun runtime integrity.
 */

export type PreflightStatus = 'healthy' | 'degraded' | 'critical';
export type PreflightSeverity = 'info' | 'warning' | 'critical';

export interface PreflightDiskCheck {
  readonly totalBytes: number;
  readonly availableBytes: number;
  readonly percentFree: number;
  readonly status: PreflightStatus;
  readonly path: string;
}

export interface PreflightPortCheck {
  readonly port: number;
  readonly protocol: 'tcp';
  readonly available: boolean;
  readonly purpose: string;
}

export interface PreflightDockerCheck {
  readonly installed: boolean;
  readonly running: boolean;
  readonly version?: string;
  readonly status: 'active' | 'inactive' | 'not-installed';
}

export interface PreflightRuntimeCheck {
  readonly engine: 'node' | 'bun';
  readonly nodeVersion: string;
  readonly bunVersion?: string;
  readonly platform: string;
  readonly arch: string;
  readonly heapTotalMb: number;
  readonly heapUsedMb: number;
  readonly status: 'healthy' | 'warning';
}

export interface PreflightCheckItem {
  readonly id: string;
  readonly category: 'disk' | 'ports' | 'docker' | 'runtime';
  readonly label: string;
  readonly passed: boolean;
  readonly severity: PreflightSeverity;
  readonly details: string;
}

export interface HostPreflightSanitySnapshot {
  readonly status: PreflightStatus;
  readonly checkedAt: string;
  readonly disk: PreflightDiskCheck;
  readonly ports: readonly PreflightPortCheck[];
  readonly docker: PreflightDockerCheck;
  readonly runtime: PreflightRuntimeCheck;
  readonly checks: readonly PreflightCheckItem[];
}

export interface IHostPreflightSanityCheckPort {
  checkSanity(): Promise<HostPreflightSanitySnapshot>;
  checkSanitySync(): HostPreflightSanitySnapshot;
}
