/**
 * Workspace domain barrel — canonical bindings, session modes and the single
 * containment primitive (Fase W1).
 */

export type {
  BoundWorkspace,
  EphemeralWorkspace,
  WorkspaceAccessRequest,
  WorkspaceAccessVerdict,
  WorkspaceBinding,
  WorkspaceEscapePayload,
  WorkspaceEscapeReason,
  WorkspaceMode,
  WorkspaceOperation,
} from './types.js';
export {
  PathBlocklist,
  blockedBasenamePrefixRule,
  blockedBasenameRule,
  blockedExtensionRule,
  blockedSegmentRule,
  sensitiveCredentialsBlocklist,
  vcsMetadataBlocklist,
} from './PathBlocklist.js';
export type { PathBlocklistRule } from './PathBlocklist.js';
export {
  CanonicalWorkspaceContainment,
  isDangerousRoot,
  isInsideRoot,
  normalizeForComparison,
  normalizePath,
  standardWorkspaceBlocklist,
} from './CanonicalWorkspaceContainment.js';
export { WorkspaceRegistry, WorkspaceBindingError, boundBinding, ephemeralBinding } from './WorkspaceRegistry.js';
export type { BoundWorkspaceView, WorkspaceRegistryOptions } from './WorkspaceRegistry.js';
export { SandboxedPathEnforcer } from './SandboxedPathEnforcer.js';
export type {
  SandboxEscapeAdmitter,
  SandboxPathVerdict,
  SandboxedPathEnforcerOptions,
} from './SandboxedPathEnforcer.js';
