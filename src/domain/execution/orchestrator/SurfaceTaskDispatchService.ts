import { SurfaceIdentityService } from '../../../../src/domain/surface/infrastructure/session/context/SurfaceIdentityService.js';
import { surfaceDispatchLinkedBy, surfaceDispatchVerificationMethod } from '../../surface/application/SurfaceDispatchDefaultsService.js';
import { TenantContextService } from '../../../../src/domain/surface/infrastructure/session/context/TenantContextService.js';
import { TenantRegistryService } from '../../../application/services/TenantRegistryService.js';
import { ToolHookPipelineService } from '../../workspace/application/ToolHookPipelineService.js';
import type {
  SurfaceTaskDispatchInput,
  SurfaceTaskDispatchResult,
  ParserLike,
  TaskOrchestrationControllerLike,
} from './SurfaceRuntime.js';

type SurfaceTaskDispatchDeps = {
  parser: ParserLike;
  taskOrchestrationController: TaskOrchestrationControllerLike;
  surfaceIdentityService?: SurfaceIdentityService;
  tenantContextService?: TenantContextService;
  tenantRegistryService?: TenantRegistryService;
};

export class SurfaceTaskDispatchService {
  private readonly surfaceIdentity: SurfaceIdentityService;
  private readonly tenantContext: TenantContextService;
  private readonly tenantRegistry: TenantRegistryService;

  constructor(private readonly deps: SurfaceTaskDispatchDeps) {
    // Guard against partial projections cast as SurfaceIdentityService at
    // composition roots (e.g. telegram ISurfaceProjection): only a
    // candidate implementing the full identity contract is accepted.
    const identityCandidate = deps.surfaceIdentityService;
    this.surfaceIdentity = identityCandidate && typeof identityCandidate.resolveRuntimeUserId === 'function'
      ? identityCandidate
      : new SurfaceIdentityService();
    this.tenantContext = deps.tenantContextService || new TenantContextService();
    this.tenantRegistry = deps.tenantRegistryService || new TenantRegistryService();
  }

  public async dispatchTaskMessage(input: SurfaceTaskDispatchInput): Promise<SurfaceTaskDispatchResult> {
    const platform = input.platform;
    const chatId = String(input.chatId || '').trim();
    const text = String(input.text || '').trim();
    const sourceUserId = String(input.sourceUserId || '').trim();
    const fallbackRuntimeUserId = String(input.fallbackRuntimeUserId || '').trim();
    const runtimeUserId = this.surfaceIdentity.resolveRuntimeUserId({
      source: platform,
      sourceUserId,
      fallbackRuntimeUserId,
    });
    const tenantContext =
      input.tenant ||
      this.tenantContext.resolveFromDispatchInput({
        ...input,
        fallbackRuntimeUserId: runtimeUserId,
      });
    this.tenantRegistry.observe(tenantContext);

    this.surfaceIdentity.linkIdentity({
      source: platform,
      sourceUserId,
      runtimeUserId,
      chatId: input.chatHint || chatId,
      sessionId: input.sessionId || null,
      linkedBy: input.identity?.linkedBy || this.defaultLinkedBy(platform),
      verificationMethod: input.identity?.verificationMethod || this.defaultVerificationMethod(platform),
    });

    const pipeline = ToolHookPipelineService.getDefaultPipeline();
    const beforeDispatch = await pipeline.run({
      event: 'gateway.before_dispatch',
      context: {
        platform,
        chatId,
        text,
        runtimeUserId,
      },
    });
    if (!beforeDispatch.ok) {
      throw new Error(`Task dispatch on platform "${platform}" was blocked by gateway.before_dispatch hook.`);
    }

    const parsed = this.deps.parser.parse(text);
    const task = await this.deps.taskOrchestrationController.handleTaskMessage(input.ctx, {
      chatId,
      userId: runtimeUserId,
      text,
      parsed,
      source: input.source || platform,
      mentions: input.mentions,
      composer_payload: input.composerPayload || null,
      inlineData: input.inlineData,
      surfaceMetadata: {
        platform,
        sourceUserId,
        runtimeUserId,
        chatId,
        sessionId: input.sessionId || null,
        threadId: input.threadId || null,
        publicServerMode: input.surfacePolicy?.publicServerMode === true,
        forceApprovalForExecution: input.surfacePolicy?.forceApprovalForExecution === true,
        transport: input.surfacePolicy?.transport || null,
        tenant: tenantContext,
      },
    });

    await pipeline.run({
      event: 'gateway.after_dispatch',
      context: {
        platform,
        chatId,
        runtimeUserId,
        taskId: (task as Record<string, unknown> | null)?.id ?? null,
      },
    });

    return {
      task,
      parsed,
      runtimeUserId,
      sourceUserId,
      tenantId: tenantContext?.tenantId || null,
      tenantContext: tenantContext || null,
    };
  }

  private defaultLinkedBy(platform: string): string {
    // Channel-agnostic: the surface profile declares the dispatch identity
    // vocabulary; this orchestrator never names a channel.
    return surfaceDispatchLinkedBy(platform);
  }

  private defaultVerificationMethod(platform: string): string {
    return surfaceDispatchVerificationMethod(platform);
  }
}
