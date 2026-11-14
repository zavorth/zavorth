import { CodexCliAdapter } from '../agents/CodexCliAdapter.js';
import { ZavorthRemoteTransportService } from '../../../application/services/ZavorthRemoteTransportService.js';
import {
  GatewaySessionStoreService,
  type GatewaySessionSpawnSnapshot,
} from '../../surface/infrastructure/session/GatewaySessionStoreService.js';
import {
  CodexRemoteProfileRegistryService,
  type CodexRemoteExecutionProfile,
  type CodexRemoteProfileRegistrySnapshot,
} from '../../workspace/application/CodexRemoteProfileRegistryService.js';
import {
  CodexRemoteReadModelService,
  type CodexRemoteReadModelSnapshot,
} from './CodexRemoteReadModelService.js';
import { CodexRemotePowerShellBrokerClientService } from './CodexRemotePowerShellBrokerClientService.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';



type CodexRemoteControlPlaneRuntime = {
  now?: () => Date;
  codexCliAdapter?: Pick<CodexCliAdapter, 'isAvailable'>;
  remoteTransportService?: Pick<ZavorthRemoteTransportService, 'buildSnapshot'>;
  sessionStoreService?: Pick<GatewaySessionStoreService, 'canSpawn' | 'createSession'>;
  profileRegistryService?: Pick<
    CodexRemoteProfileRegistryService,
    'buildSnapshot' | 'resolveExecutionProfile'
  >;
  readModelService?: Pick<CodexRemoteReadModelService, 'buildSnapshot'>;
  powerShellBrokerClient?: Pick<CodexRemotePowerShellBrokerClientService, 'probe' | 'brokerLockExists'>;
};

export type CodexRemoteControlPlaneSnapshot = {
  generatedAt: string;
  kernel: {
    label: string;
    executionMode: string;
    accountRouting: string;
    remoteTransport: string;
  };
  summary: {
    cliReady: boolean;
    activeProfileId: string;
    profiles: number;
    enabledProfiles: number;
    readyRemotePaths: number;
    partialRemotePaths: number;
    webSpawnReady: boolean;
    trackedSessions: number;
    runningSessions: number;
    pendingApprovals: number;
    visibilityMode: 'full-user-visible';
    staleRunningSessions: number;
  };
  activeProfile: CodexRemoteExecutionProfile;
  profiles: CodexRemoteProfileRegistrySnapshot;
  sessionBroker: CodexRemoteReadModelSnapshot;
  remotePaths: Array<{
    id: string;
    label: string;
    readiness: string;
    available: boolean;
    endpoint: string | null;
    operatorSummary: string;
  }>;
  actions: Array<{
    id:
      | 'select-profile'
      | 'create-profile'
      | 'update-profile'
      | 'delete-profile'
      | 'spawn-web-session'
      | 'inspect'
      | 'start-session'
      | 'resume-session'
      | 'stop-session'
      | 'open-web-session';
    label: string;
    description: string;
    requiresInput: boolean;
  }>;
  handoff: {
    recommendedSurface: 'web' | typeof CHANNEL_IDS.telegram;
    webSessionReady: boolean;
    telegramCommand: string;
    webDraft: GatewaySessionSpawnSnapshot | null;
  };
  visibility: {
    mode: 'full-user-visible';
    approvalBridge: 'visible-when-present';
    pendingApprovals: number;
    note: string;
  };
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
};

export class CodexRemoteControlPlaneService {
  private readonly now: () => Date;
  private readonly codexCli: Pick<CodexCliAdapter, 'isAvailable'>;
  private readonly remoteTransports: Pick<ZavorthRemoteTransportService, 'buildSnapshot'>;
  private readonly sessionStore: Pick<GatewaySessionStoreService, 'canSpawn' | 'createSession'>;
  private readonly profiles: Pick<CodexRemoteProfileRegistryService, 'buildSnapshot' | 'resolveExecutionProfile'>;
  private readonly readModel: Pick<CodexRemoteReadModelService, 'buildSnapshot'>;
  private readonly powerShellBroker: Pick<CodexRemotePowerShellBrokerClientService, 'probe' | 'brokerLockExists'>;

  constructor(runtime: CodexRemoteControlPlaneRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.codexCli = runtime.codexCliAdapter || new CodexCliAdapter();
    this.remoteTransports = runtime.remoteTransportService || new ZavorthRemoteTransportService();
    this.sessionStore = runtime.sessionStoreService || new GatewaySessionStoreService();
    this.profiles = runtime.profileRegistryService || new CodexRemoteProfileRegistryService();
    this.readModel = runtime.readModelService || new CodexRemoteReadModelService();
    this.powerShellBroker = runtime.powerShellBrokerClient || new CodexRemotePowerShellBrokerClientService();
  }

  public async buildSnapshot(input: {
    runtimeUserId?: string | null;
    selectedSessionId?: string | null;
  } = {}): Promise<CodexRemoteControlPlaneSnapshot> {
    const profileSnapshot = this.profiles.buildSnapshot();
    const activeProfile = this.profiles.resolveExecutionProfile(profileSnapshot.activeProfileId);
    const registryHealthStatus = String(profileSnapshot.health?.status || 'unknown').trim() || 'unknown';
    const registryRecommendedAction = String(profileSnapshot.readiness?.recommendedAction || '').trim();
    const cliReady = process.platform === 'win32'
      ? (await this.powerShellBroker.probe({
          codexCliPath: activeProfile.codexCliPath,
          codexHome: activeProfile.codexHome,
          workspaceRoot: activeProfile.workspaceRoot,
        })).available
      : await this.codexCli.isAvailable();
    const remoteTransportSnapshot = this.remoteTransports.buildSnapshot();
    const webSpawnReady = this.sessionStore.canSpawn('web');
    const runtimeUserId = String(input.runtimeUserId || '').trim() || 'web';
    const webDraft = webSpawnReady ? this.sessionStore.createSession({ userId: runtimeUserId, platform: 'web' }) : null;
    const remotePaths = remoteTransportSnapshot.entries.map((entry) => ({
      id: entry.id,
      label: entry.label,
      readiness: entry.readiness,
      available: entry.available,
      endpoint: entry.endpoint,
      operatorSummary: entry.operatorSummary,
    }));
    const readyRemotePaths = remotePaths.filter((entry) => entry.readiness === 'ready').length;
    const partialRemotePaths = remotePaths.filter((entry) => entry.readiness === 'partial').length;
    const enabledProfiles = profileSnapshot.profiles.filter((profile) => profile.enabled).length;
    const sessionBroker = await this.readModel.buildSnapshot({
      selectedSessionId: input.selectedSessionId,
    });

    return {
      generatedAt: this.now().toISOString(),
      kernel: {
        label: 'Codex Remote',
        executionMode: process.platform === 'win32' ? 'powershell-broker' : 'codex-cli-broker',
        accountRouting: 'profile-routed',
        remoteTransport: process.platform === 'win32' ? 'powershell-file-broker' : 'zavorth-remote-plane',
      },
      summary: {
        cliReady,
        activeProfileId: activeProfile.id,
        profiles: profileSnapshot.profiles.length,
        enabledProfiles,
        readyRemotePaths,
        partialRemotePaths,
        webSpawnReady,
        trackedSessions: sessionBroker.summary.totalSessions,
        runningSessions: sessionBroker.summary.runningSessions,
        pendingApprovals: sessionBroker.summary.pendingApprovals,
        visibilityMode: 'full-user-visible',
        staleRunningSessions: sessionBroker.summary.staleRunningSessions,
      },
      activeProfile,
      profiles: profileSnapshot,
      sessionBroker,
      remotePaths,
      actions: [
{
            id: 'inspect',
            label: 'Inspect Codex Remote',
            description: 'Updates readiness, profiles, sessions, and remote Codex CLI paths.',
            requiresInput: false,
          },
{
            id: 'select-profile',
            label: 'Select profile',
            description: 'Changes the active Codex Remote profile for upcoming handoffs and executions.',
            requiresInput: true,
          },
{
            id: 'create-profile',
            label: 'Create profile',
            description: 'Creates an additional Codex Remote profile for another account, workspace, or CODEX_HOME.',
            requiresInput: true,
          },
{
            id: 'update-profile',
            label: 'Update profile',
            description: 'Updates the operational metadata of an existing Codex Remote profile.',
            requiresInput: true,
          },
{
            id: 'delete-profile',
            label: 'Remove profile',
            description: 'Removes a stored Codex Remote profile without affecting the host default profile.',
            requiresInput: true,
          },
{
            id: 'start-session',
            label: 'Start session',
            description: 'Creates a trackable Codex Remote session and starts the Codex CLI in background.',
            requiresInput: true,
          },
        {
          id: 'resume-session',
          label: 'resume session',
          description: 'Resumes a session registered by the Codex Remote broker.',
          requiresInput: true,
        },
        {
          id: 'stop-session',
          label: 'Stop session',
          description: 'Interrupts a session currently running.',
          requiresInput: true,
        },
{
            id: 'spawn-web-session',
            label: 'Open web session',
            description: 'Prepares remote Codex handoff in a new Zavorth web session.',
            requiresInput: false,
          },
{
            id: 'open-web-session',
            label: 'Attach web session',
            description: 'Opens a web handoff for an existing Codex Remote session.',
            requiresInput: true,
          },
      ],
      handoff: {
        recommendedSurface: webSpawnReady ? 'web' : CHANNEL_IDS.telegram,
        webSessionReady: webSpawnReady,
        telegramCommand: '/codexremote help',
        webDraft,
      },
      visibility: {
        mode: 'full-user-visible',
        approvalBridge: 'visible-when-present',
        pendingApprovals: sessionBroker.summary.pendingApprovals,
        note: sessionBroker.visibility.note,
      },
narrative: {
        headline: `Codex Remote with ${profileSnapshot.profiles.length} profile(s), ${remotePaths.length} transport(s) and ${sessionBroker.summary.totalSessions} session(s).`,
        operatorSummary: [
          cliReady ? 'Codex CLI responding.' : 'Codex CLI still unavailable.',
          `Active profile: ${activeProfile.label}.`,
          `Registry health: ${registryHealthStatus}.`,
          `${readyRemotePaths} remote transport(s) ready.`,
          `${sessionBroker.summary.runningSessions} session(s) running.`,
          `${sessionBroker.summary.pendingApprovals} pending approval(s).`,
          sessionBroker.visibility.note,
        ].join(' '),
        nextAction: sessionBroker.summary.totalSessions > 0
          ? 'review the most recent session and open web handoff if need to switch context.'
          : registryRecommendedAction === 'create-profile'
            ? 'Create an additional Codex Remote profile before the first cross-account handoff.'
            : webSpawnReady ? 'Create the first Codex Remote session or open a web handoff session.'
              : 'review remote transport and host readiness before handoff.',
      },
    };
  }
}
