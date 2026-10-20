/**
 * Probe Observation & Interview Contracts.
 *
 * Establishes typed observations for mechanical probe evaluation,
 * declarative wire mappings, patches, and interview question definitions.
 */

import { z } from 'zod';

/** Closed enum of probe observations. Classification is derived strictly by which mechanical test fails. */
export type ProbeObservation =
  | 'okCompatible'
  | 'unreachable'
  | 'tlsFailure'
  | 'authRejected'
  | 'forbidden'
  | 'nonJson'
  | 'noModelListing'
  | 'unexpectedEnvelope';

export interface ProbeObservationResult {
  observation: ProbeObservation;
  endpoint: string;
  statusCode: number | null;
  statusText: string | null;
  headers: Record<string, string>;
  durationMs: number;
  discoveredModels?: string[];
  rawPreview?: string;
  envelopeDetails?: Record<string, unknown>;
  error?: string;
}

export const DeclarativeWireSchemaZod = z.object({
  id: z.string().min(1),
  label: z.string().optional(),
  baseUrl: z.string().url(),
  apiKeyEnv: z.string().optional(),
  defaultModel: z.string().min(1),
  requestMapping: z.object({
    chatEndpoint: z.string().min(1),
    promptField: z.string().min(1),
    modelField: z.string().min(1),
    systemField: z.string().optional(),
    temperatureField: z.string().optional(),
    streamField: z.string().optional(),
    extraBody: z.record(z.string(), z.unknown()).optional(),
  }),
  responseMapping: z.object({
    contentField: z.string().min(1),
    idField: z.string().optional(),
    usageField: z
      .object({
        promptTokens: z.string().optional(),
        completionTokens: z.string().optional(),
        totalTokens: z.string().optional(),
      })
      .optional(),
  }),
  authHeader: z.string().optional(),
  provenance: z.string().optional(),
});

export type DeclarativeWireSchema = z.infer<typeof DeclarativeWireSchemaZod>;

export const ProviderPatchSchema = z.object({
  providerId: z.string().min(1),
  baseUrl: z.string().optional(),
  apiKey: z.string().optional(),
  apiKeyEnv: z.string().optional(),
  defaultModel: z.string().optional(),
  models: z.array(z.string()).optional(),
  authType: z.enum(['bearer', 'header', 'basic', 'none']).optional(),
  customAuthHeader: z.string().optional(),
  customModelsEndpoint: z.string().optional(),
  declarativeWireSchema: DeclarativeWireSchemaZod.optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
});

export type ProviderPatch = z.infer<typeof ProviderPatchSchema>;

export type InterviewActionType =
  | 'set_config'
  | 'set_manual_models'
  | 'custom_endpoint'
  | 'declarative_wire'
  | 'delegate_authoring'
  | 'retry'
  | 'abort';

export interface ProviderInterviewChoice {
  id: string;
  label: string;
  description?: string;
  actionType: InterviewActionType;
  requiresInput?: boolean;
  inputPrompt?: string;
  inputPlaceholder?: string;
  defaultInputValue?: string;
}

export interface ProviderInterviewQuestionDefinition {
  observation: Exclude<ProbeObservation, 'okCompatible'>;
  title: string;
  description: string;
  i18nKey: string;
  choices: ProviderInterviewChoice[];
}

export type InterviewQuestionCatalog = Record<
  Exclude<ProbeObservation, 'okCompatible'>,
  ProviderInterviewQuestionDefinition
>;

export interface ProviderInterviewDiagnosticEntry {
  timestamp: string;
  step: string;
  observation?: ProbeObservation;
  details?: Record<string, unknown>;
  message?: string;
}

export interface ProviderInterviewSession {
  id: string;
  providerId: string;
  baseUrl: string;
  /**
   * In-memory plaintext key used for probing during the session. Never
   * persisted: the state store redacts it and the durable credential lives
   * in the vault behind `secretRef`.
   */
  apiKey?: string;
  /** Vault reference for the durable credential (Phase 3). */
  secretRef?: string;
  currentObservation: ProbeObservation;
  status: 'probing' | 'interviewing' | 'compiling' | 'validating' | 'completed' | 'failed';
  appliedPatches: ProviderPatch[];
  resumeToken: string;
  createdAt: string;
  updatedAt: string;
  diagnosticLedger: ProviderInterviewDiagnosticEntry[];
  lastQuestion?: ProviderInterviewQuestionDefinition;
}
