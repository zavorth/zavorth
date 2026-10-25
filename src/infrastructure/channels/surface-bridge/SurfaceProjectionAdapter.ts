/**
 * Surface Projection Adapter (concrete binding).
 *
 * Lives outside the bounded contexts so it may import the surface session
 * context services without creating a channels -> surface cross-domain edge.
 * Implements the channels-owned ISurfaceProjection port by delegating to the
 * canonical surface services and registers itself as the resolver default.
 *
 * Strictly typed (Zero any) and English-First.
 */

import type {
  ISurfaceProjection,
  SurfaceIdentityLinkInput,
  SurfacePermissionMetadataMatch,
  SurfaceUserResponseRenderInput,
  SurfaceUserResponseRenderText,
} from '../../../domain/channels/domain/ports/ISurfaceProjection.js';
import { SurfaceIdentityService } from '../../../domain/surface/infrastructure/session/context/SurfaceIdentityService.js';
import { TenantContextService } from '../../../domain/surface/infrastructure/session/context/TenantContextService.js';
import { ZavorthUserResponseRendererService } from '../../../domain/surface/application/domain/execution/compose/ZavorthUserResponseRendererService.js';

class SurfaceProjectionAdapter implements ISurfaceProjection {
  private readonly identity: SurfaceIdentityService;

  private readonly renderer: ZavorthUserResponseRendererService;

  constructor() {
    this.identity = new SurfaceIdentityService();
    this.renderer = new ZavorthUserResponseRendererService();
  }

  public linkIdentity(input: SurfaceIdentityLinkInput): void {
    this.identity.linkIdentity(input);
  }

  public buildPermissionMetadataFromTask(
    task: Parameters<typeof TenantContextService['buildPermissionMetadataFromTask']>[0],
  ): Record<string, unknown> {
    return TenantContextService.buildPermissionMetadataFromTask(task);
  }

  public buildPermissionMetadataMatchFromTask(
    task: Parameters<typeof TenantContextService['buildPermissionMetadataMatchFromTask']>[0],
  ): SurfacePermissionMetadataMatch | undefined {
    return TenantContextService.buildPermissionMetadataMatchFromTask(task);
  }

  public buildTaskMetadataFromContext(tenant: unknown): Record<string, unknown> {
    return TenantContextService.buildTaskMetadataFromContext(
      tenant as Parameters<typeof TenantContextService['buildTaskMetadataFromContext']>[0],
    ) as Record<string, unknown>;
  }

  public renderUserResponse(input: SurfaceUserResponseRenderInput): SurfaceUserResponseRenderText {
    const rendered = this.renderer.render({
      text: input.text,
      channel: input.channel,
      audience: input.audience,
      approvalId: input.approvalId,
      approvalStatus: input.approvalStatus,
      replayCommand: input.replayCommand,
      includeTechnicalFooter: input.includeTechnicalFooter,
    });
    return { text: rendered.text };
  }
}

let instance: SurfaceProjectionAdapter | null = null;

/** Bind and return the default surface projection adapter (idempotent). */
export function registerDefaultSurfaceProjection(): ISurfaceProjection {
  if (!instance) {
    instance = new SurfaceProjectionAdapter();
  }
  return instance;
}
