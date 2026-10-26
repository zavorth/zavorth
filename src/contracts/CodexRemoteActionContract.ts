import type { PermissionRequest } from './core/PermissionRequest.js';
import type { GatewaySessionSpawnSnapshot } from '../domain/surface/infrastructure/session/GatewaySessionStoreService.js';
import type {
  CodexRemoteControlPlaneSnapshot,
} from '../domain/execution/application/CodexRemoteControlPlaneService.js';
import type {
  CodexRemoteExecutionProfile,
} from '../domain/workspace/application/CodexRemoteProfileRegistryService.js';
import type {
  CodexRemoteBrokerSessionDetail,
} from '../domain/sessions/application/CodexRemoteSessionBrokerService.js';

export type CodexRemoteActionId =
  | 'inspect'
  | 'select-profile'
  | 'create-profile'
  | 'update-profile'
  | 'delete-profile'
  | 'spawn-web-session'
  | 'start-session'
  | 'resume-session'
  | 'stop-session'
  | 'open-web-session'
  | 'approve-permission'
  | 'reject-permission';

export type CodexRemoteActionExecution = {
  action: {
    status: 'completed' | 'pending-approval' | 'rejected';
    actionId: CodexRemoteActionId;
    label: string;
    note: string;
    targetPanel: 'codex-remote';
    selectedProfileId?: string | null;
    openSessionId?: string | null;
    handoffCommand?: string | null;
    codexSessionId?: string | null;
    permissionId?: string | null;
  };
  codexRemote: CodexRemoteControlPlaneSnapshot;
  profile: CodexRemoteExecutionProfile | null;
  spawnedSession: GatewaySessionSpawnSnapshot | null;
  session: CodexRemoteBrokerSessionDetail | null;
  permission: PermissionRequest | null;
};
