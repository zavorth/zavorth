import { z } from 'zod';

/** Supported sandbox languages. */
export const sandboxLanguageSchema = z.enum(['javascript', 'python', 'shell', 'wasm']);
export type SandboxLanguage = 'javascript' | 'python' | 'shell' | 'wasm';

/** Sandbox security/isolation levels. */
export const sandboxSecurityLevelSchema = z.enum(['local-jail', 'wasm', 'container', 'microvm']);
export type SandboxSecurityLevel = 'local-jail' | 'wasm' | 'container' | 'microvm';

/** Sandbox network policies. */
export const sandboxNetworkPolicySchema = z.enum(['none', 'internal', 'full']);
export type SandboxNetworkPolicy = 'none' | 'internal' | 'full';

/** Sandbox execution request. */
export const sandboxRequestSchema = z.object({
  code: z.string(),
  language: sandboxLanguageSchema,
  timeoutMs: z.number().int().positive().optional(),
  env: z.record(z.string(), z.string()).optional(),
  networkPolicy: sandboxNetworkPolicySchema.optional(),
  securityLevel: sandboxSecurityLevelSchema.optional(),
});

export type SandboxRequest = {
  code: string;
  language: SandboxLanguage;
  timeoutMs?: number;
  env?: Record<string, string>;
  networkPolicy?: SandboxNetworkPolicy;
  securityLevel?: SandboxSecurityLevel;
};

/** Sandbox execution result. */
export const sandboxResultSchema = z.object({
  stdout: z.string(),
  stderr: z.string(),
  exitCode: z.number().nullable(),
  executionTimeMs: z.number().int().nonnegative(),
  securityLevel: sandboxSecurityLevelSchema,
  runtime: z.string(),
});

export type SandboxResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  securityLevel: SandboxSecurityLevel;
  runtime: string;
};

/** Sandbox status. */
export const sandboxStatusSchema = z.object({
  enabled: z.boolean(),
  language: sandboxLanguageSchema,
  image: z.string(),
  dockerReachable: z.boolean(),
  daemonReachable: z.boolean(),
  imagePresent: z.boolean(),
  autoPullEnabled: z.boolean(),
  sandboxRuntime: z.string(),
  canRun: z.boolean(),
  detail: z.string(),
});

export type SandboxStatus = {
  enabled: boolean;
  language: SandboxLanguage;
  image: string;
  dockerReachable: boolean;
  daemonReachable: boolean;
  imagePresent: boolean;
  autoPullEnabled: boolean;
  sandboxRuntime: string;
  canRun: boolean;
  detail: string;
};

/** Desktop session options. */
export const desktopSessionOptionsSchema = z.object({
  agentId: z.string().min(1),
  image: z.string().optional(),
  command: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  ttlMs: z.number().int().positive().optional(),
  vncPassword: z.string().optional(),
  vncTls: z.boolean().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type DesktopSessionOptions = {
  agentId: string;
  image?: string;
  command?: string[];
  env?: Record<string, string>;
  ttlMs?: number;
  vncPassword?: string;
  vncTls?: boolean;
  width: number;
  height: number;
};

/** Desktop session handle. */
export const desktopSessionHandleSchema = z.object({
  sessionId: z.string().min(1),
  agentId: z.string().min(1),
  containerId: z.string().min(1),
  engine: z.string().min(1),
  vncUrl: z.string().url(),
  display: z.number().int().nonnegative(),
  ttlMs: z.number().int().positive(),
  expiresAt: z.string().datetime(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type DesktopSessionHandle = {
  sessionId: string;
  agentId: string;
  containerId: string;
  engine: string;
  vncUrl: string;
  display: number;
  ttlMs: number;
  expiresAt: string;
  width: number;
  height: number;
};