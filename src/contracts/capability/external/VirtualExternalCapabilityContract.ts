/**
 * Virtual External Capability Contract
 *
 * Defines contracts for mounting introspected and intake-approved external tools
 * (MCP tools, ACP actions, CLI tools) as governed runtime capabilities in Zavorth.
 *
 * Adheres to:
 * - /arquiteto: ADR-005 (Virtual tool execution via governed sandbox tiers).
 * - /clean-code: Strict typing, zero 'any', boundary schemas via Zod, English-first.
 * - /codigo-limpo: Explicit descriptive names, structured outcomes.
 */

import { CONTRACTS } from '../../registry.js';
import { z } from 'zod';
import type { CapabilityFabricKind, CapabilityFabricRiskLevel } from '../UniversalCapabilityFabricContract.js';
import type { SecurityPolicyBrokerReceipt } from '../../../domain/security/SecurityPolicyBroker.js';

export const VIRTUAL_EXTERNAL_CAPABILITY_CONTRACT_VERSION = CONTRACTS.VIRTUAL_EXTERNAL_CAPABILITY;

export const SandboxIsolationTierSchema = z.enum([
  'local-jail',
  'container',
  'microvm',
  'wasm',
]);

export type SandboxIsolationTier = z.infer<typeof SandboxIsolationTierSchema>;

export const VirtualExternalCapabilityDescriptorSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  originalName: z.string().min(1),
  namespace: z.string().min(1),
  protocol: z.enum(['mcp', 'acp', 'cli-manifest']),
  kind: z.enum(['mcp', 'acp', 'plugin', 'skill', 'unknown']),
  description: z.string().default('External tool bridged into Zavorth runtime.'),
  parameters: z.record(z.string(), z.unknown()).default({ type: 'object', properties: {} }),
  risk: z.enum(['low', 'medium', 'high', 'critical']),
  executable: z.boolean().default(false),
  isolationTier: SandboxIsolationTierSchema.default('local-jail'),
  requiresApproval: z.boolean().default(false),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type VirtualExternalCapabilityDescriptor = z.infer<typeof VirtualExternalCapabilityDescriptorSchema>;

export type VirtualToolExecutionResult = {
  readonly ok: boolean;
  readonly output: string;
  readonly error?: string;
  readonly securityReceipt?: SecurityPolicyBrokerReceipt;
  readonly isolationTierUsed: SandboxIsolationTier;
  readonly executionDurationMs: number;
};
