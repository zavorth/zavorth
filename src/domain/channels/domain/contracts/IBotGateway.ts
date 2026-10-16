/**
 * Canonical structural contract for the primary bot surface gateway.
 *
 * The bootstrap consumes the primary surface gateway through this interface
 * alone - never through the concrete Telegram class - which is what makes
 * deleting the telegram transport folder a compile-safe operation across the
 * entire repository (the rm -rf proof). Concrete surface gateways declare
 * `implements IBotGateway` so structural compatibility is enforced by the
 * compiler, and the interface may grow organically as consumers require more
 * members: add the member, tsc points at any gateway that must follow.
 *
 * Return types are intentionally broad (`unknown`): call sites that feed
 * these values into strongly-typed parameters apply localized casts, keeping
 * this contract free of concrete runtime dependencies.
 */

import type { PermissionRequest } from '../../../../contracts/PermissionRequest.js';

/** Decision spine consumed by the bootstrap for decision-port registration. */
export interface ISurfaceDecisionSpine {
  registerDecisionPort(id: string, port: unknown): void;
  getGatewayPort(): unknown;
  findClaimingType?(intentId: string): unknown;
}

/**
 * Loose structural marker for secondary surface gateways composed by the
 * bootstrap (discord, whatsapp, slack, instagram, signal, imessage, teams,
 * email). They are consumed polymorphically through their descriptors and
 * duck-typed seams, never through concrete classes.
 */
export interface ISurfaceGateway {
  readonly id?: string;
  start?(): Promise<void> | void;
  stop?(): Promise<void> | void;
}

/** Primary bot surface gateway contract (agnostic to any platform). */
export interface IBotGateway {
  getSurfaceDecisionSpine(): ISurfaceDecisionSpine;
  getEchoApprovalController(): unknown;
  getPermissionService(): unknown;
  getParser(): unknown;
  getTaskOrchestrationController(): unknown;
  getPermissionController(): unknown;
  getWorkflowController(): unknown;
  getSurfaceTaskDispatcher(): unknown;
  getEchoOutputStage(): unknown;
  getHostIdentityService(): unknown;
  getExecutionController(): unknown;
  getOpsController(): unknown;
  getBotApi(): unknown;
  getExecutionGateway(): unknown;
  formatPermissionCreatedMessage(permission: PermissionRequest): string;
  buildPermissionKeyboard(permission: PermissionRequest): unknown;
  startZavorthControlSurface(): Promise<void> | void;
  isStarted(): boolean;
  attachSharedSurfaceCommandService(sharedSurfaceApi: unknown): void;
  attachCoreOrchestrator(coreOrchestrator: unknown): void;
  attachChannelBroadcastGateways(gateways: Record<string, unknown>): void;
  attachChannelIngressGateways(ingress: Record<string, unknown>): void;
  stop?(): Promise<void> | void;
}
