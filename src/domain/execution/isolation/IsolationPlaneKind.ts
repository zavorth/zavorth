import { z } from 'zod';

/**
 * Canonical isolation plane kinds (Phase P1.d).
 *
 * ONE closed vocabulary for execution isolation across the whole runtime —
 * the scattered legacy unions (docker/sandbox/process/wsl...) converge on
 * these six semantic modes. Technologies become pluggable adapters of a
 * kind; the kind stays stable while the ecosystem underneath evolves.
 * This refines the canonical plan's P1.d line per the governing
 * engineering order (2026-10-18): the six kinds below are the decree.
 */
export const ISOLATION_PLANE_KINDS = [
  /** Local-first: run directly on the host, no additional sandbox. */
  'process-direct',
  /** Local process with path/env restrictions (jailed but no OS boundary). */
  'process-jailed',
  /** OCI container runtime (Docker-compatible). */
  'container-docker',
  /** Windows Subsystem for Linux. */
  'wsl-subsystem',
  /** Hardware-level micro VM (Firecracker-class). */
  'microvm',
  /** WASM/WASI sandboxed environment. */
  'wasm-sandbox',
] as const;

export type IsolationPlaneKind = (typeof ISOLATION_PLANE_KINDS)[number];

export const isolationPlaneKindSchema = z.enum(ISOLATION_PLANE_KINDS);

/** Structural type guard backed by the canonical schema. */
export function isIsolationPlaneKind(value: unknown): value is IsolationPlaneKind {
  return isolationPlaneKindSchema.safeParse(value).success;
}

/**
 * Isolation kinds declared by external-agent gateway profiles
 * (ZavorthExternalAgentIsolationKind, mirrored here to keep the contract
 * decoupled from the services layer).
 */
export type IsolationProfileKind = 'local-supervised' | 'wsl' | 'docker';

/**
 * Maps a gateway profile's declared isolation onto the canonical plane
 * kind. 'local-supervised' is the house's supervised local mode — the
 * canonical equivalent is 'process-direct' (local-first, no additional
 * sandbox). Unknown declarations yield null: the caller decides, the
 * mapper never guesses.
 */
export function mapProfileIsolationToPlaneKind(profileKind: unknown): IsolationPlaneKind | null {
  const value = String(profileKind ?? '').trim().toLowerCase();
  switch (value) {
    case 'local-supervised':
      return 'process-direct';
    case 'wsl':
      return 'wsl-subsystem';
    case 'docker':
      return 'container-docker';
    default:
      return null;
  }
}
