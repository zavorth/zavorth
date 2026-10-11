/**
 * Agent-control domain barrel — native control and audit tools (sealed
 * public surface). Exports the IZavorthTool trio with their Zod schemas and
 * the convenience assembly for runner injection.
 */

export {
  ProcessControlTool,
  processControlSchema,
  extractSessionId,
} from './tools/ProcessControlTool.js';
export { TerminalSessionTool, terminalSessionSchema } from './tools/TerminalSessionTool.js';
export { ActionAuditTool, actionAuditSchema } from './tools/ActionAuditTool.js';
export { createNativeControlTools } from './tools/NativeControlTools.js';
export type {
  NativeControlTools,
  NativeControlToolsOptions,
} from './tools/NativeControlTools.js';
