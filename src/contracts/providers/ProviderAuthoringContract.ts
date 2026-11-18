/**
 * Provider authoring contract.
 *
 * The agent itself authors a typed provider plugin from documentation and
 * live probe evidence. The authored artifact only registers after the strict
 * TypeScript gate and the Universal Provider Contract Harness both pass.
 * Fail-closed by construction: no green harness, no registration.
 */

import { CONTRACTS } from '../registry.js';
import { z } from 'zod';
import type { ProbeObservation } from '../../domain/providers/infrastructure/interview/ProbeObservationContract.js';

export const PROVIDER_AUTHORING_CONTRACT_VERSION = CONTRACTS.PROVIDER_AUTHORING;

/** The brief handed to the LLM inside the authoring loop. */
export const ProviderAuthoringBriefZod = z.object({
  id: z.string().min(2).max(48).regex(/^[a-z][a-z0-9-]*$/, 'id must be a lowercase slug'),
  baseUrl: z.string().url(),
  apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'apiKeyEnv must be an ENV variable name').optional(),
  docs: z.string().optional(),
  exampleResponse: z.string().optional(),
  defaultModel: z.string().min(1).optional(),
});

export type ProviderAuthoringBrief = z.infer<typeof ProviderAuthoringBriefZod>;

export type ProviderAuthoringStepOutcome =
  | { kind: 'no-fenced-block' }
  | { kind: 'gate-failed'; diagnostics: string }
  | { kind: 'harness-failed'; failedCount: number; summary: string }
  | { kind: 'harness-ok'; passedCount: number };

export type ProviderAuthoringIterationLog = {
  iteration: number;
  outcome: ProviderAuthoringStepOutcome;
};

export type ProviderAuthoringReceipt = {
  contractVersion: typeof PROVIDER_AUTHORING_CONTRACT_VERSION;
  generatedAt: string;
  providerId: string;
  baseUrl: string;
  apiKeyEnv: string | null;
  /** Vault reference of the credential the plugin authenticates with. */
  secretRef?: string;
  docsHash: string | null;
  iterations: ProviderAuthoringIterationLog[];
  finalObservation: ProbeObservation;
  pluginDir: string;
  authoredBy: 'zavorth-agent';
};
