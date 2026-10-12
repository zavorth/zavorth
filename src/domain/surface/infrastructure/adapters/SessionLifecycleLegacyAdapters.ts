/**
 * Binds the session lifecycle collaborator ports to the legacy services-root
 * concretes until their owning drains land.
 */
import { SurfaceIdentityService } from '../../../../services/SurfaceIdentityService.js';
import { TenantContextService } from '../../../../services/TenantContextService.js';
import { ExecutionLifecycleLinkService } from '../../../../services/ExecutionLifecycleLinkService.js';
import {
  buildWorkspaceContinuityContext,
  hasWorkspaceContinuitySignals,
} from '../../../../services/WorkspaceContinuityContext.js';
import type {
  ExecutionLifecycleLinkBuilder,
  SurfaceIdentityResolver,
  TenantContextResolver,
  WorkspaceContinuityComposer,
} from '../../domain/contracts/context/SessionLifecycleCollaborators.js';

export function createDefaultSurfaceIdentityResolver(): SurfaceIdentityResolver {
  return new SurfaceIdentityService();
}

export function createDefaultTenantContextResolver(): TenantContextResolver {
  return new TenantContextService();
}

export function createDefaultExecutionLifecycleLinkBuilder(): ExecutionLifecycleLinkBuilder {
  return new ExecutionLifecycleLinkService();
}

export const defaultWorkspaceContinuityComposer: WorkspaceContinuityComposer = {
  hasWorkspaceContinuitySignals,
  buildWorkspaceContinuityContext,
};
