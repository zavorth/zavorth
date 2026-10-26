/**
 * Surface Projection Port.
 *
 * Minimal port owned by the channels domain: it declares exactly the surface
 * session-context capabilities the telegram transport consumes today
 * (identity linking for allowed users plus the tenant permission-metadata
 * projections attached to dispatched tasks), with shared vocabulary imported
 * from src/contracts only.
 *
 * The channels domain never imports the surface domain to satisfy this port:
 * the concrete binding is provided by the adapter registered from the
 * composition root (or the resolver default), which lives outside the
 * bounded contexts in src/infrastructure/channels/surface-bridge.
 *
 * Strictly typed (Zero any) and English-First.
 */

import type { Task } from '../../../../../src/contracts/core/TaskContract.js';
import {
  registerDefaultSurfaceProjection,
} from '../../../../../src/infrastructure/channels/surface-bridge/SurfaceProjectionAdapter.js';

/** Channel-side mirror of the surface permission-metadata match record. */
export type SurfacePermissionMetadataMatch = {
  tenant_id: string;
  tenant_policy_profile?: string;
};

/** Minimal identity-link surface input the telegram transport needs. */
export type SurfaceIdentityLinkInput = {
  source: string;
  sourceUserId: string;
  runtimeUserId: string;
  linkedBy?: string | null;
  verificationMethod?: string | null;
  chatId?: string | null;
  sessionId?: string | null;
  status?: 'active' | 'revoked';
};

/** Channel-side mirror of the surface user-response audience vocabulary. */
export type SurfaceUserResponseAudience = 'normal-user' | 'developer' | 'operator' | 'owner';

/** Minimal user-response render input the telegram transport needs. */
export type SurfaceUserResponseRenderInput = {
  text: string;
  channel: string;
  audience?: SurfaceUserResponseAudience | null;
  approvalId?: string | null;
  approvalStatus?: string | null;
  replayCommand?: string | null;
  includeTechnicalFooter?: boolean | null;
};

/** Minimal render result consumed by transports (plain text response). */
export type SurfaceUserResponseRenderText = { text: string };

/** Minimal surface projection consumed by the channel transports. */
export interface ISurfaceProjection {
  /** Persist an identity link between a transport user and the runtime principal. */
  linkIdentity(input: SurfaceIdentityLinkInput): void;
  /** Tenant permission-metadata record for a dispatched task (empty when absent). */
  buildPermissionMetadataFromTask(task: Task | null | undefined): Record<string, unknown>;
  /** Tenant metadata match record for permission gating (undefined when absent). */
  buildPermissionMetadataMatchFromTask(
    task: Task | { metadata?: Record<string, unknown> } | null | undefined,
  ): SurfacePermissionMetadataMatch | undefined;
  /** Tenant task-metadata record for dispatch preparation (empty record when absent). */
  buildTaskMetadataFromContext(tenant: unknown): Record<string, unknown>;
  /** Render a user-facing response body through the surface compose pipeline. */
  renderUserResponse(input: SurfaceUserResponseRenderInput): SurfaceUserResponseRenderText;
}

let bound: ISurfaceProjection | null = null;

/**
 * Resolve the surface projection binding for channel transports.
 * A registration made through registerSurfaceProjection (composition root or
 * a test double) always wins; when no composition root has registered a
 * binding yet, the default surface-bridge adapter is bound, keeping
 * un-bootstrapped contexts (for example unit tests that construct a
 * transport directly) on the exact same runtime behavior as production.
 */
export function resolveSurfaceProjection(): ISurfaceProjection {
  return bound ?? registerDefaultSurfaceProjection();
}

/** Register the surface projection binding (composition root wire point). */
export function registerSurfaceProjection(impl: ISurfaceProjection): void {
  bound = impl;
}
