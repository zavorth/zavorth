/**
 * Source Transport & Resolution Pipeline Contracts
 *
 * Defines maximum-agnostic ports and configurations for capability source transports,
 * archive extractors, cryptographic signature verifiers, HTTP clients, Git executors,
 * and resolution policies.
 *
 * Follows /arquiteto:
 * - Inversion of Control & Zero Vendor Lock-in: No hardcoded domains, schemes, or tools.
 * - Pluggable Ports: Everything is an interface backed by dynamic registries.
 * - Config-Driven: Behavior configured via declarative schemas (Zod).
 */

import { z } from 'zod';
import type { CapabilityFabricRiskLevel } from '../UniversalCapabilityFabricContract.js';

export const TransportKindEnum = z.enum(['local-fs', 'git', 'http', 'custom']);
export type TransportKindEnum = z.infer<typeof TransportKindEnum>;

export const SourceTransportConfigSchema = z.object({
  allowedHosts: z.array(z.string()).default([]), // Empty array = allow all when empty or deny all if strict policy enforces it
  blockedHosts: z.array(z.string()).default([]),
  maxBytes: z.number().positive().default(10_000_000), // 10MB default
  timeoutMs: z.number().positive().default(30_000),
  gitBinaryPath: z.string().default('git'),
  requireTls: z.boolean().default(true),
});

export type SourceTransportConfig = z.infer<typeof SourceTransportConfigSchema>;

export type TransportFetchOptions = {
  readonly destinationDir: string;
  readonly config?: Partial<SourceTransportConfig>;
  readonly customHeaders?: Readonly<Record<string, string>>;
};

export type TransportFetchResult = {
  readonly ok: boolean;
  readonly transportId: string;
  readonly resolvedPath: string;
  readonly contentHash?: string;
  readonly metadata?: {
    readonly publisher?: string;
    readonly commitHash?: string;
    readonly branch?: string;
    readonly isLocal?: boolean;
    readonly packageDir?: string;
    readonly hasSignatureFile?: boolean;
    readonly signatureFile?: string | null;
    readonly declaredChecksum?: string | null;
  };
  readonly error?: string;
};

export interface SourceTransportPort {
  readonly id: string;
  readonly supportedSchemes: readonly string[];
  canHandle(uri: string, config: SourceTransportConfig): boolean;
  fetch(uri: string, options: TransportFetchOptions): Promise<TransportFetchResult>;
}

export interface ArchiveExtractorPort {
  readonly id: string;
  readonly supportedExtensions: readonly string[];
  canExtract(filePath: string): boolean;
  extract(archivePath: string, destinationDir: string): Promise<void>;
}

export interface ArchiveEnginePort {
  extractTar(archivePath: string, destinationDir: string): Promise<void>;
  extractZip(archivePath: string, destinationDir: string): Promise<void>;
}

export interface HttpClientResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface HttpClientPort {
  fetch(
    url: string,
    options: {
      signal?: AbortSignal;
      headers?: Readonly<Record<string, string>>;
    }
  ): Promise<HttpClientResponse>;
}

export interface GitExecutorPort {
  clone(options: {
    gitBin: string;
    uri: string;
    targetDir: string;
    timeoutMs: number;
  }): Promise<void>;
}

export type SignatureVerificationOptions = {
  readonly requireSignature?: boolean;
  readonly publicKeyPem?: string;
  readonly hmacSecret?: string;
};

export type SignatureVerificationResult = {
  readonly ok: boolean;
  readonly status: 'verified' | 'unsigned' | 'mismatch' | 'invalid_key' | 'error';
  readonly publisher?: string;
  readonly checksum?: string;
  readonly findings: readonly string[];
};

export interface SignatureVerifierPort {
  readonly id: string;
  verify(packageDir: string, options?: SignatureVerificationOptions): Promise<SignatureVerificationResult>;
}

export interface ResolutionPolicyPort {
  readonly id: string;
  prioritize(transports: readonly SourceTransportPort[], uri: string): SourceTransportPort[];
}

export const RISK_HIERARCHY = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
} as const satisfies Record<CapabilityFabricRiskLevel, number>;
