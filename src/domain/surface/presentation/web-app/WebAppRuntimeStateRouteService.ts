import * as http from 'http';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { ZavorthSensitiveActionFlowDecision } from '../../../../contracts/core/ZavorthSensitiveActionFlowContract.js';
import { WebAppRuntimeProjectionSupport } from './WebAppRuntimeProjectionSupport.js';
import { WebAppRuntimeInteractionSupport } from './WebAppRuntimeInteractionSupport.js';
import { WebAppRuntimePersistenceSupport } from './WebAppRuntimePersistenceSupport.js';
import type { RuntimeRecord, WebAppRuntimeStateRouteHelpers } from './WebAppRuntimeStateRouteSupport.js';
import { WebAppRuntimeStateOpsRouteService } from './WebAppRuntimeStateOpsRouteService.js';
import { WebAppRuntimeZavorthControlRouteService } from './WebAppRuntimeZavorthControlRouteService.js';
import { WebAppRuntimeChatRouteService } from './WebAppRuntimeChatRouteService.js';
import { WebAppRuntimeApprovalRouteService } from './WebAppRuntimeApprovalRouteService.js';
import { WebAppRuntimeHealthRouteService } from './WebAppRuntimeHealthRouteService.js';
import { WebAppRuntimeExternalAgentRouteService } from './WebAppRuntimeExternalAgentRouteService.js';
import { WebAppRuntimeCapabilityRouteService } from './WebAppRuntimeCapabilityRouteService.js';
import { WebAppRuntimeKnowledgeRouteService } from './WebAppRuntimeKnowledgeRouteService.js';
import { WebAppRuntimeLearningRouteService } from './WebAppRuntimeLearningRouteService.js';
import { WebAppRuntimeSessionRouteService } from './WebAppRuntimeSessionRouteService.js';

export type { WebAppRuntimeStateRouteHelpers } from './WebAppRuntimeStateRouteSupport.js';
export {
  asRecord,
  normalizeExternalAgentAdapter,
  normalizeExternalAgentPromptMode,
  normalizeExternalAgentIsolation,
  normalizeExternalAgentNetwork,
  isExternalAgentApiApprovalRequested,
  isExternalAgentApiApprovalAccepted,
} from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeStateRouteService {
  private readonly __runtimeStateRoutesBrand = true;
  public readonly projectionSupport = new WebAppRuntimeProjectionSupport(this);
  public readonly interactionSupport = new WebAppRuntimeInteractionSupport(this);
  public readonly persistenceSupport = new WebAppRuntimePersistenceSupport(this);
  private readonly stateOpsRoutes = new WebAppRuntimeStateOpsRouteService(this);
  private readonly zavorthControlRoutes = new WebAppRuntimeZavorthControlRouteService(this);
  private readonly chatRoutes = new WebAppRuntimeChatRouteService(this);
  private readonly approvalRoutes = new WebAppRuntimeApprovalRouteService(this);
  private readonly healthRoutes = new WebAppRuntimeHealthRouteService(this);
  private readonly externalAgentRoutes = new WebAppRuntimeExternalAgentRouteService(this);
  private readonly capabilityRoutes = new WebAppRuntimeCapabilityRouteService(this);
  private readonly knowledgeRoutes = new WebAppRuntimeKnowledgeRouteService(this);
  private readonly learningRoutes = new WebAppRuntimeLearningRouteService(this);
  private readonly sessionRoutes = new WebAppRuntimeSessionRouteService(this);

  /**
   * Groups are dispatched in the original first-appearance order of their branches.
   * Every group except the session group matches exact pathname literals, so those
   * branches are mutually exclusive and their relative order cannot change which
   * branch a request resolves to. The session group must stay last: it owns the
   * dynamic canonical-session-plane and gateway-history matchers, which the original
   * branch chain evaluated only after every exact-path branch had its chance.
   */
  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
    helpers: WebAppRuntimeStateRouteHelpers,
  ): Promise<boolean> {
    if (await this.stateOpsRoutes.handleRequest(req, res, url, pathname, deps, helpers)) {
      return true;
    }

    if (await this.zavorthControlRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.chatRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.approvalRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.healthRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.externalAgentRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.capabilityRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.knowledgeRoutes.handleRequest(req, res, url, pathname, deps)) {
      return true;
    }

    if (await this.learningRoutes.handleRequest(req, res, url, pathname, deps, helpers)) {
      return true;
    }

    if (await this.sessionRoutes.handleRequest(req, res, url, pathname, deps, helpers)) {
      return true;
    }

    return false;
  }

  public buildAgentRunQuery(url: URL): RuntimeRecord {
    return this.projectionSupport.buildAgentRunQuery(url);
  }

  public buildAgentRunSnapshotOptions(activeSessionId: string | null, query: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.buildAgentRunSnapshotOptions(activeSessionId, query);
  }

  public readAgentRunStatuses(url: URL): string | string[] | undefined {
    return this.projectionSupport.readAgentRunStatuses(url);
  }

  public buildUnavailableAgentGatewaySnapshot(generatedAt: string, input: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.buildUnavailableAgentGatewaySnapshot(generatedAt, input);
  }

  public attachLlmRuntimeTelemetry(snapshot: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachLlmRuntimeTelemetry(snapshot);
  }

  public async buildProviderCockpitProjection(url: URL): Promise<RuntimeRecord> {
    return this.projectionSupport.buildProviderCockpitProjection(url);
  }

  public async buildProviderModelCatalogProjection(url: URL): Promise<RuntimeRecord> {
    return this.projectionSupport.buildProviderModelCatalogProjection(url);
  }

  public async buildProviderActivationProjection(url: URL): Promise<RuntimeRecord> {
    return this.projectionSupport.buildProviderActivationProjection(url);
  }

  public async buildZavorthControlContractAdapterProjection(
    url: URL,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<RuntimeRecord | null> {
    return this.projectionSupport.buildZavorthControlContractAdapterProjection(url, deps);
  }

  public async buildProviderSelectionProjection(url: URL): Promise<RuntimeRecord> {
    return this.projectionSupport.buildProviderSelectionProjection(url);
  }

  public async buildProviderPreferenceProjection(): Promise<RuntimeRecord> {
    return this.projectionSupport.buildProviderPreferenceProjection();
  }

  public buildVisualReceiptsProjection(url: URL): RuntimeRecord {
    return this.projectionSupport.buildVisualReceiptsProjection(url);
  }

  public buildSensitiveActionFlowUxProjection(url: URL): RuntimeRecord {
    return this.projectionSupport.buildSensitiveActionFlowUxProjection(url);
  }

  public buildActiveMissionUxProjection(input: {
    runtimeSnapshot: RuntimeRecord;
    sensitiveActionFlowUx: RuntimeRecord;
    visualReceipts: RuntimeRecord;
    providerSelectionUx: RuntimeRecord;
    providerPreference: RuntimeRecord;
  }): RuntimeRecord {
    return this.projectionSupport.buildActiveMissionUxProjection(input);
  }

  public buildApprovalActionCardsUxProjection(input: {
    runtimeSnapshot: RuntimeRecord;
    sensitiveActionFlowUx: RuntimeRecord;
    visualReceipts: RuntimeRecord;
    activeMissionUx: RuntimeRecord;
  }): RuntimeRecord {
    return this.projectionSupport.buildApprovalActionCardsUxProjection(input);
  }

  public attachProviderCockpit(snapshot: RuntimeRecord, providerCockpit: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachProviderCockpit(snapshot, providerCockpit);
  }

  public attachProviderSelection(snapshot: RuntimeRecord, providerSelectionUx: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachProviderSelection(snapshot, providerSelectionUx);
  }

  public attachProviderPreference(snapshot: RuntimeRecord, providerPreference: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachProviderPreference(snapshot, providerPreference);
  }

  public attachVisualReceipts(snapshot: RuntimeRecord, visualReceipts: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachVisualReceipts(snapshot, visualReceipts);
  }

  public attachSensitiveActionFlowUx(snapshot: RuntimeRecord, sensitiveActionFlowUx: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachSensitiveActionFlowUx(snapshot, sensitiveActionFlowUx);
  }

  public attachActiveMissionUx(snapshot: RuntimeRecord, activeMissionUx: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachActiveMissionUx(snapshot, activeMissionUx);
  }

  public attachApprovalActionCardsUx(snapshot: RuntimeRecord, approvalActionCardsUx: RuntimeRecord): RuntimeRecord {
    return this.projectionSupport.attachApprovalActionCardsUx(snapshot, approvalActionCardsUx);
  }

  public attachZavorthControlContractAdapter(
    snapshot: RuntimeRecord,
    contractAdapter: RuntimeRecord | null,
  ): RuntimeRecord {
    return this.projectionSupport.attachZavorthControlContractAdapter(snapshot, contractAdapter);
  }

  public async handleZavorthControlActionRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<void> {
    return this.interactionSupport.handleZavorthControlActionRequest(req, res, deps);
  }

  public async handleZavorthControlChatRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<void> {
    return this.interactionSupport.handleZavorthControlChatRequest(req, res, deps);
  }

  public async handleZavorthControlSideChatRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<void> {
    return this.interactionSupport.handleZavorthControlSideChatRequest(req, res, deps);
  }

  public async handleZavorthControlSteerChatRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<void> {
    return this.interactionSupport.handleZavorthControlSteerChatRequest(req, res, deps);
  }

  public isProviderLiveProbeRequested(url: URL): boolean {
    return this.persistenceSupport.isProviderLiveProbeRequested(url);
  }

  public readBooleanParam(url: URL, name: string): boolean {
    return this.persistenceSupport.readBooleanParam(url, name);
  }

  public resolveMetadataRecord(primary: unknown, fallback: unknown): RuntimeRecord | null {
    return this.persistenceSupport.resolveMetadataRecord(primary, fallback);
  }

  public resolveExperienceProfileMetadata(primary: unknown, fallback: unknown): RuntimeRecord | string | null {
    return this.persistenceSupport.resolveExperienceProfileMetadata(primary, fallback);
  }

  public isRecord(value: unknown): value is RuntimeRecord {
    return this.persistenceSupport.isRecord(value);
  }

  public buildSessionToolsGatewaySnapshot(canonicalState: RuntimeRecord): RuntimeRecord {
    return this.persistenceSupport.buildSessionToolsGatewaySnapshot(canonicalState);
  }

  public buildCurrentModelProfile(snapshot: RuntimeRecord): RuntimeRecord {
    return this.persistenceSupport.buildCurrentModelProfile(snapshot);
  }

  public isKnownModelProfile(profile: RuntimeRecord | null | undefined): boolean {
    return this.persistenceSupport.isKnownModelProfile(profile);
  }

  public normalizeProviderName(provider: string): string {
    return this.persistenceSupport.normalizeProviderName(provider);
  }

  public formatProviderLabel(provider: string): string {
    return this.persistenceSupport.formatProviderLabel(provider);
  }

  public resolveConfiguredModel(provider: string): string {
    return this.persistenceSupport.resolveConfiguredModel(provider);
  }

  public async handleStateRequest(
    res: http.ServerResponse,
    url: URL,
    deps: WebAppRuntimeRouteDeps,
    helpers: WebAppRuntimeStateRouteHelpers,
  ): Promise<void> {
    return this.persistenceSupport.handleStateRequest(res, url, deps, helpers);
  }

  public buildCanonicalStateResponse(canonicalState: RuntimeRecord, extra: RuntimeRecord = {}): RuntimeRecord {
    return this.persistenceSupport.buildCanonicalStateResponse(canonicalState, extra);
  }

  public readSensitiveActionDecision(value: string | null): ZavorthSensitiveActionFlowDecision {
    return this.persistenceSupport.readSensitiveActionDecision(value);
  }

  public readZavorthControlMemoryFacts(url: URL): RuntimeRecord {
    return this.persistenceSupport.readZavorthControlMemoryFacts(url);
  }

  public applyZavorthControlMemoryAction(url: URL, body: RuntimeRecord): RuntimeRecord {
    return this.persistenceSupport.applyZavorthControlMemoryAction(url, body);
  }

  public readZavorthControlMemoryStore(): { facts: RuntimeRecord[] } {
    return this.persistenceSupport.readZavorthControlMemoryStore();
  }

  public writeZavorthControlMemoryStore(state: { facts: RuntimeRecord[] }): void {
    return this.persistenceSupport.writeZavorthControlMemoryStore(state);
  }

  public zavorthControlMemoryStorePath(): string {
    return this.persistenceSupport.zavorthControlMemoryStorePath();
  }
}
