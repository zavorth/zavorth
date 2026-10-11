/**
 * Workspace domain barrel — SEALED canonical public surface (Lane 3).
 *
 * Exports exclusively the public contracts, ports and primitives for
 * external consumption: workspace bindings and session modes, the registry,
 * the containment primitive, the path enforcer, the composable blocklist
 * policy and the HITL escape contracts. Internal helpers (path
 * normalization, dangerous-root probes, rule factories) and implementation
 * details stay module-private — import them from their own modules only if
 * you are the domain's own test suite.
 */

// Public contracts: bindings, session modes, access verdicts, escape HITL.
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

// Composable blocklist policy.
export { PathBlocklist } from './PathBlocklist.js';
export type { PathBlocklistRule } from './PathBlocklist.js';

// The single containment primitive (with the default policy factory).
export { CanonicalWorkspaceContainment, standardWorkspaceBlocklist } from './CanonicalWorkspaceContainment.js';

// Strict per-session registry and binding factories.
export {
  WorkspaceRegistry,
  WorkspaceBindingError,
  boundBinding,
  ephemeralBinding,
} from './WorkspaceRegistry.js';
export type { BoundWorkspaceView, WorkspaceRegistryOptions } from './WorkspaceRegistry.js';

// Edge interceptor for filesystem-touching tools.
export { SandboxedPathEnforcer } from './SandboxedPathEnforcer.js';
export type {
  SandboxEscapeAdmitter,
  SandboxPathVerdict,
  SandboxedPathEnforcerOptions,
} from './SandboxedPathEnforcer.js';
