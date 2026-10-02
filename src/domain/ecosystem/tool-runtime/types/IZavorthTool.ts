import { z } from 'zod';

/**
 * Echo tool categories.
 * OS = operating system control
 * IOT = IoT devices and home automation
 * WEB = HTTP requests, browser actions, and search
 * INTERNAL = internal Zavorth tools such as memory and session utilities
 */
export type ToolCategory = 'OS' | 'IOT' | 'WEB' | 'INTERNAL';

/**
 * Tool danger level.
 * safe = no destructive effects
 * moderate = may affect external state
 * dangerous = may damage the system or user data
 */
export type ToolDangerLevel = 'safe' | 'moderate' | 'dangerous';

/**
 * Standardized tool execution result.
 */
export interface ToolExecutionResult {
  success: boolean;
  message?: string;
  data?: unknown;
  error?: string;
}

/**
 * Base contract for all Zavorth Echo tools.
 * Each tool declares its Zod schema, category, danger level,
 * and whether it requires user approval before execution.
 */
export interface IZavorthTool {
  name: string;
  description: string;
  schema: z.ZodType<unknown, unknown>;
  category: ToolCategory;
  dangerLevel: ToolDangerLevel;
  requiresPermission: boolean;
  execute(params: Record<string, unknown>, context?: Record<string, unknown>): Promise<ToolExecutionResult>;
}
