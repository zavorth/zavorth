/**
 * Capability Intake Port Contract
 *
 * Defines the unified hexagonal entry port for all capability sources.
 * Adheres to:
 * - /arquiteto: Inversion of Control, pluggable strategies, zero vendor lock-in.
 * - /clean-code: Strict typing, zero 'any', boundary schema validation, English-first.
 * - /codigo-limpo: Explicit descriptive names, structured error codes, zero hidden mutations.
 * - /ub-mode: Model domain to make illegal states impossible.
 */

import { CONTRACTS } from '../registry.js';
import { z } from 'zod';
import type {
  CapabilityFabricCandidate,
  CapabilityFabricKind,
  CapabilityFabricReceipt,
  CapabilityFabricRiskLevel,
  CapabilityFabricSnapshot,
  CapabilityFabricSourceKind,
} from './UniversalCapabilityFabricContract.js';
import type { UniversalCapabilityFabricInput } from '../../domain/ecosystem/application/UniversalCapabilitySubsystemService.js';
import {
  SourceTransportConfigSchema,
  type SourceTransportConfig,
} from './source/SourceTransportContract.js';

export const CAPABILITY_INTAKE_PORT_CONTRACT_VERSION = CONTRACTS.CAPABILITY_INTAKE_PORT;

export const TrustPolicyKindSchema = z.enum([
  'strict',
  'trusted-publisher',
  'namespace-scoped',
  'offline-only',
]);

export type TrustPolicyKind = z.infer<typeof TrustPolicyKindSchema>;

export const RiskLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const SignatureStatusSchema = z.enum([
  'verified',
  'failed',
  'unsigned',
  'not_required',
  'no_verifier',
  'unverified',
]);

export type SignatureStatus = z.infer<typeof SignatureStatusSchema>;

export const TrustReasonCodeSchema = z.enum([
  'APPROVED',
  'STRICT_POLICY_PREVIEW_ONLY',
  'PUBLISHER_NOT_IN_ALLOWLIST',
  'SIGNATURE_VERIFICATION_FAILED',
  'NAMESPACE_UNAUTHORIZED',
  'OFFLINE_TRANSPORT_FORBIDDEN',
  'RISK_CEILING_EXCEEDED',
  'EXECUTABLE_CODE_FORBIDDEN',
  'POLICY_EVALUATOR_UNREGISTERED',
  'INTAKE_PROCESSING_ERROR',
]);

export type TrustReasonCode = z.infer<typeof TrustReasonCodeSchema>;

export const TrustPolicySchema = z.object({
  kind: TrustPolicyKindSchema,
  allowedPublishers: z.array(z.string().min(1)).optional(),
  trustedNamespaces: z.array(z.string().min(1)).optional(),
  requireSignature: z.boolean().default(false),
  publicKeyPem: z.string().optional(),
  hmacSecret: z.string().optional(),
  maxRiskLevel: RiskLevelSchema.default('medium'),
  allowExecutable: z.boolean().default(false),
});

export type TrustPolicy = z.infer<typeof TrustPolicySchema>;

export const TrustDecisionSchema = z.object({
  allowed: z.boolean(),
  code: TrustReasonCodeSchema,
  reason: z.string().min(1),
  policyKind: TrustPolicyKindSchema,
  riskLevel: RiskLevelSchema,
  signatureStatus: SignatureStatusSchema.optional(),
});

export type TrustDecision = z.infer<typeof TrustDecisionSchema>;

export const CapabilityIntakeInputSchema = z.object({
  source: z.string().min(1),
  kind: z.enum(['skill', 'plugin', 'mcp', 'acp', 'unknown', 'auto']).default('auto'),
  sourceKind: z.enum(['path', 'archive', 'https-url', 'git-url', 'inline-text', 'auto']).default('auto'),
  namespace: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-_/]+$/i, 'Namespace must contain only alphanumeric characters, dashes, underscores, and slashes.')
    .default('default'),
  trustPolicy: TrustPolicySchema,
  sourceConfig: SourceTransportConfigSchema.partial().optional(),
  apply: z.boolean().default(false),
  allowExecutable: z.boolean().default(false),
  overwrite: z.boolean().default(false),
  label: z.string().optional(),
  projectRoot: z.string().optional(),
  quarantineRoot: z.string().optional(),
});

export type CapabilityIntakeInput = z.infer<typeof CapabilityIntakeInputSchema>;

export type CapabilityMetadata = {
  readonly publisher?: string | null;
  readonly signatureStatus?: SignatureStatus;
  readonly signatureValid?: boolean;
  readonly checksum?: string | null;
  readonly packageDir?: string | null;
  readonly hasSignatureArtifacts?: boolean;
  readonly hasSignatureFile?: boolean;
  readonly signatureFile?: string | null;
};

export type CapabilityIntakeCandidate = CapabilityFabricCandidate & {
  readonly metadata?: CapabilityMetadata;
};

export type CapabilityIntakeSummary = {
  readonly totalCandidates: number;
  readonly allowedCandidates: number;
  readonly deniedCandidates: number;
  readonly materializedCount: number;
  readonly heldCount: number;
};

export type CapabilityIntakeResult = {
  readonly ok: boolean;
  readonly status: 'passed' | 'partial' | 'denied' | 'preview-only';
  readonly source: string;
  readonly namespace: string;
  readonly trustPolicy: TrustPolicy;
  readonly candidates: readonly CapabilityIntakeCandidate[];
  readonly receipts: readonly CapabilityFabricReceipt[];
  readonly summary: CapabilityIntakeSummary;
  readonly issues: readonly string[];
};

export interface ICapabilityFabricSubsystem {
  buildSnapshot(input: UniversalCapabilityFabricInput): Promise<CapabilityFabricSnapshot>;
}

export interface CapabilityIntakePort {
  intake(input: CapabilityIntakeInput): Promise<CapabilityIntakeResult>;
}

export function assertNever(value: never): never {
  throw new Error(`Unhandled exhaustive case: ${JSON.stringify(value)}`);
}
