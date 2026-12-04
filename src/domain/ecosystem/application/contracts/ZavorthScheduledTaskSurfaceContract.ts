import { CONTRACTS } from '../../../../contracts/registry.js';
import type { ZavorthCrossSurfaceProjectionSurface } from '../../../../contracts/runtime/ZavorthCrossSurfaceRuntimeProjectionContract.js';
import type {
  ZavorthScheduledTaskPersistenceAction,
  ZavorthScheduledTaskPersistenceSnapshot,
} from './ZavorthScheduledTaskPersistenceContract.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_SCHEDULED_TASK_SURFACE_CONTRACT_VERSION = CONTRACTS.ZAVORTH_SCHEDULED_TASK_SURFACE;

export type ZavorthScheduledTaskSurfaceAction =
  | 'preview'
  | 'register'
  | 'list'
  | 'pause'
  | 'resume'
  | 'revoke'
  | 'reapprove';

export type ZavorthScheduledTaskSurfaceStatus =
  | 'ready'
  | 'completed'
  | 'waiting_approval'
  | 'blocked'
  | 'empty';

export type ZavorthScheduledTaskSurfaceRegisterInput = {
  intent: string;
  command: string;
  schedule: string;
  requestedBy: string;
  surface: ZavorthCrossSurfaceProjectionSurface;
  delivery?: typeof CHANNEL_IDS.telegram | 'app' | 'email' | 'webhook' | null;
  deliveryTarget?: string | null;
  workspace?: string | null;
  approvalId?: string | null;
  approvedBy?: string | null;
  ttlMs?: number | null;
  allowedTools?: string[] | null;
  maxMutations?: number | null;
  maxCommands?: number | null;
  maxNetworkRequests?: number | null;
};

export type ZavorthScheduledTaskSurfaceLifecycleInput = {
  action: Extract<ZavorthScheduledTaskPersistenceAction, 'pause' | 'resume' | 'revoke' | 'reapprove'>;
  taskId: string;
  requestedBy: string;
  surface: ZavorthCrossSurfaceProjectionSurface;
  approvalId?: string | null;
  approvedBy?: string | null;
  ttlMs?: number | null;
};

export type ZavorthScheduledTaskSurfaceTaskCard = {
  id: string;
  shortId: string;
  command: string;
  schedule: string;
  status: string;
  nextRun: string | null;
  lastRun: string | null;
  governed: boolean;
  approvalId: string | null;
  surface: string | null;
};

export type ZavorthScheduledTaskSurfaceResult = {
  generatedAt: string;
  contractVersion: typeof ZAVORTH_SCHEDULED_TASK_SURFACE_CONTRACT_VERSION;
  source: 'ZavorthScheduledTaskSurfaceService';
  gate: 'governed-scheduled-task-surfaces';
  action: ZavorthScheduledTaskSurfaceAction;
  status: ZavorthScheduledTaskSurfaceStatus;
  ok: boolean;
  summary: string;
  details: string[];
  task: ZavorthScheduledTaskSurfaceTaskCard | null;
  tasks: ZavorthScheduledTaskSurfaceTaskCard[];
  persistence: ZavorthScheduledTaskPersistenceSnapshot | null;
  safety: {
    usesPersistenceService: true;
    noLegacyDirectSchedulerMutation: true;
    noDirectWorkloadExecution: true;
    approvalEnvelopeRequiredForMutation: true;
    rawSecretsSerialized: false;
  };
  commands: {
    list: '/schedules';
    register: string;
    revoke: '/unschedule <id>';
    automations: '/automations <request natural>';
  };
};
