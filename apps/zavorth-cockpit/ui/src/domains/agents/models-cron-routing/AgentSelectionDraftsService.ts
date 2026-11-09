import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../app/context.ts";
import {
  type AgentFilesState,
  type RetainedAgentFileDrafts,
} from "../files/AgentFilesContracts.ts";
import { retainAgentFileDrafts } from "../files/AgentFilesService.ts";
import {
  type AgentIdentityDraft,
  type AgentIdentityOutcome,
} from "../identity/AgentIdentityContracts.ts";
import { resetIdentityDraft } from "../identity/AgentIdentityActionsService.ts";
import type { AgentSelectionPointer } from "./AgentRouteContracts.ts";

export interface RetainedIdentitySave {
  client: GatewayBrowserClient;
  snapshot: ApplicationGatewaySnapshot | null;
  promise: Promise<void>;
}

interface RetainedIdentityWorkspaceSession {
  scope: {
    gateway: ApplicationContext["gateway"];
    connectionRevision: number;
    gatewayUrl: string;
  };
  profileId: string | null;
  identities: Map<string, { profileId: string | null; draft: AgentIdentityDraft }>;
  saves: Map<string, RetainedIdentitySave>;
}

const contextIdentityRegistry = new WeakMap<ApplicationContext, RetainedIdentityWorkspaceSession>();

export interface AgentSelectionDraftHost extends AgentFilesState {
  agentsSelectedId: string | null;
  agentFileActive: string | null;
  identityDraft: AgentIdentityDraft;
  identitySaving: boolean;
  identityOutcome: Promise<AgentIdentityOutcome> | null;
}

export class SovereignAgentSelectionDraftsEngine {
  private readonly cachedFileWorkspaces = new Map<string, RetainedAgentFileDrafts>();
  private activeWorkspaceSession: RetainedIdentityWorkspaceSession | null = null;
  private currentAccountProfileId: string | null = null;

  public constructor(
    private readonly hostState: AgentSelectionDraftHost,
    private readonly onResetSelection: () => void,
  ) {}

  public bindContext(context: ApplicationContext): Map<string, RetainedIdentitySave> {
    const activeGateway = context.gateway;
    const connectionFingerprint = {
      gateway: activeGateway,
      connectionRevision: activeGateway.connectionRevision ?? 0,
      gatewayUrl: activeGateway.connection?.gatewayUrl ?? "",
    };

    let session = contextIdentityRegistry.get(context);
    const sessionOutOfDate =
      !session ||
      session.scope.gateway !== connectionFingerprint.gateway ||
      session.scope.connectionRevision !== connectionFingerprint.connectionRevision ||
      session.scope.gatewayUrl !== connectionFingerprint.gatewayUrl;

    if (sessionOutOfDate) {
      session = {
        scope: connectionFingerprint,
        profileId: null,
        identities: new Map(),
        saves: new Map(),
      };
      contextIdentityRegistry.set(context, session);
    }

    if (this.activeWorkspaceSession && this.activeWorkspaceSession !== session) {
      resetIdentityDraft(this.hostState);
    }

    this.activeWorkspaceSession = session;
    this.currentAccountProfileId = session.profileId;
    return session.saves;
  }

  public retainCurrentIdentity(): void {
    const activeAgent = this.hostState.agentsSelectedId;
    const hasUnsavedEdits = Object.values(this.hostState.identityDraft).some((val) => val !== null);

    if (this.activeWorkspaceSession && activeAgent && hasUnsavedEdits) {
      this.activeWorkspaceSession.identities.set(activeAgent, {
        profileId: this.currentAccountProfileId,
        draft: this.hostState.identityDraft,
      });
    }
  }

  public observeGateway(
    snapshotInfo: Pick<ApplicationGatewaySnapshot, "phase" | "selfUser">,
  ): void {
    if (snapshotInfo.phase !== "connected") {
      return;
    }

    const latestProfileId = snapshotInfo.selfUser?.id ?? null;
    if (latestProfileId !== this.currentAccountProfileId) {
      this.activeWorkspaceSession?.identities.clear();
      this.activeWorkspaceSession?.saves.clear();
      resetIdentityDraft(this.hostState);
      this.currentAccountProfileId = latestProfileId;
      if (this.activeWorkspaceSession) {
        this.activeWorkspaceSession.profileId = latestProfileId;
      }
    }
  }

  private restorePreservedIdentity(selectedId: string | null, targetProfileId: string | null): boolean {
    if (!selectedId) {
      return false;
    }

    const preservedDraft = this.activeWorkspaceSession?.identities.get(selectedId);
    if (!preservedDraft) {
      return false;
    }

    if (preservedDraft.profileId !== targetProfileId) {
      if (targetProfileId !== null) {
        this.activeWorkspaceSession?.identities.delete(selectedId);
      }
      return false;
    }

    this.activeWorkspaceSession?.identities.delete(selectedId);
    this.hostState.identityDraft = preservedDraft.draft;
    return true;
  }

  public select(pointer: AgentSelectionPointer): boolean {
    const { selectedId, profileId } = pointer;

    if (selectedId === this.hostState.agentsSelectedId) {
      return this.restorePreservedIdentity(selectedId, profileId);
    }

    if (this.hostState.agentsSelectedId) {
      const persistedFiles = retainAgentFileDrafts(this.hostState);
      if (persistedFiles) {
        this.cachedFileWorkspaces.set(this.hostState.agentsSelectedId, persistedFiles);
      }
      this.retainCurrentIdentity();
    }

    this.hostState.agentsSelectedId = selectedId;
    this.onResetSelection();

    const identityRestored = this.restorePreservedIdentity(selectedId, profileId);
    const restoredFiles = selectedId ? this.cachedFileWorkspaces.get(selectedId) : undefined;

    if (restoredFiles && selectedId) {
      this.cachedFileWorkspaces.delete(selectedId);
      this.hostState.agentFileEditors = restoredFiles.editors;
      this.hostState.agentFileActive = restoredFiles.active;
      this.hostState.agentFileConflict = restoredFiles.conflict;
    }

    return identityRestored;
  }

  public clear(): void {
    this.cachedFileWorkspaces.clear();
    this.activeWorkspaceSession?.identities.clear();
    this.activeWorkspaceSession?.saves.clear();
  }
}

export function createAgentSelectionDrafts(
  host: AgentSelectionDraftHost,
  resetSelection: () => void,
): SovereignAgentSelectionDraftsEngine {
  return new SovereignAgentSelectionDraftsEngine(host, resetSelection);
}
