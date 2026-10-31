import { z } from 'zod';

/** Options for opening a desktop session. */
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

/** Type inferred from desktopSessionOptionsSchema. */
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

/** Handle returned when a desktop session is opened. */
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

/** Type inferred from desktopSessionHandleSchema. */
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