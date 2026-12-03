import { z } from 'zod';
import { CockpitDatabase } from './cockpit/CockpitDatabase.js';
import {
  CockpitDeviceRegistryAdapter,
  type CockpitCallerContext,
  type CockpitDeviceRegistryAdapterDeps,
  type DeviceTokenSummary,
  type PendingDevicePairing,
  type RedactedPairedDevice,
} from './cockpit/CockpitDeviceRegistryAdapter.js';
import {
  MeetingControlAdapter,
  validateMeetingUrl,
  type MeetingControlTransport,
  type MeetingAudioBridgeHandle,
  type MeetingBotMode,
  type MeetingBotSession,
  type MeetingBotTransportKind,
  type MeetingTranscriptLine,
  type MeetingTranscriptSnapshot,
} from './meeting/MeetingControlAdapter.js';
import {
  CockpitSessionBranchAdapter,
  type CockpitBranchEntry,
  type CockpitRewindPoint,
  type CockpitSessionBranchAdapterDeps,
  type CockpitSessionHeadRecord,
  type CockpitTranscriptEntryRecord,
  type CockpitTranscriptRole,
} from './cockpit/CockpitSessionBranchAdapter.js';
import {
  CockpitUpdateAdapter,
  type UpdateChannel,
  type UpdateGitStatus,
  type UpdateRunRecordSummary,
  type UpdateStatusSnapshot,
} from './cockpit/CockpitUpdateAdapter.js';
import {
  CockpitWorkboardAdapter,
  type WorkboardGrantState,
  type WorkboardItem,
  type WorkboardItemPriority,
  type WorkboardItemStatus,
  type WorkboardSnapshot,
} from './cockpit/CockpitWorkboardAdapter.js';

export type {
  CockpitBranchEntry,
  CockpitCallerContext,
  MeetingControlTransport,
  CockpitRewindPoint,
  CockpitSessionHeadRecord,
  CockpitTranscriptEntryRecord,
  CockpitTranscriptRole,
  DeviceTokenSummary,
  MeetingAudioBridgeHandle,
  MeetingBotMode,
  MeetingBotSession,
  MeetingBotTransportKind,
  MeetingTranscriptLine,
  MeetingTranscriptSnapshot,
  PendingDevicePairing,
  RedactedPairedDevice,
  UpdateChannel,
  UpdateGitStatus,
  UpdateRunRecordSummary,
  UpdateStatusSnapshot,
  WorkboardGrantState,
  WorkboardItem,
  WorkboardItemPriority,
  WorkboardItemStatus,
  WorkboardSnapshot,
};

export { validateMeetingUrl };

export type CockpitSessionBranchState = {
  readonly sessionKey: string;
  readonly activeBranchId: string;
  readonly activeLeafEntryId: string | null;
  readonly branches: CockpitBranchEntry[];
  readonly rewinds: CockpitRewindPoint[];
};

export type GatewayCockpitControlDeps = {
  readonly dbPath?: string;
  readonly conversationStore?: { readonly databasePath: string };
  readonly stateDbPath?: string | null;
  readonly currentVersion?: string;
  readonly packageJsonPath?: string;
  readonly repoRoot?: string;
  readonly now?: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly onActiveTranscriptChanged?: CockpitSessionBranchAdapterDeps['onActiveTranscriptChanged'];
  readonly getCallerContext?: () => CockpitCallerContext | null;
  readonly hasConnectedClientsForDevice?: (deviceId: string) => boolean;
  readonly invalidateClientsForDevice?: CockpitDeviceRegistryAdapterDeps['invalidateClientsForDevice'];
  readonly disconnectClientsForDevice?: CockpitDeviceRegistryAdapterDeps['disconnectClientsForDevice'];
  readonly resolveSessionExists?: (sessionKey: string) => boolean;
  readonly executeDeclaredBoardAction?: (input: {
    readonly sessionKey: string;
    readonly action: string;
    readonly itemId?: string;
    readonly params: Record<string, unknown>;
  }) => Promise<{ readonly ok: boolean; readonly message?: string; readonly data?: unknown }>;
  readonly canRunUpdate?: () => { readonly allowed: boolean; readonly code?: string; readonly message?: string };
  readonly checkLatestRelease?: (channel: UpdateChannel) => Promise<{
    readonly latestVersion: string;
    readonly updateAvailable: boolean;
    readonly notes?: string;
  }>;
  readonly executeUpdate?: (
    channel: UpdateChannel,
    targetVersion: string,
  ) => Promise<{
    readonly ok: boolean;
    readonly message: string;
    readonly installedVersion?: string;
  }>;
  readonly meetingTransport?: MeetingControlTransport | null;
  readonly defaultMeetingAgentId?: string;
};

export type CockpitControlResult =
  | { readonly ok: true; readonly result: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string };

const sessionKeySchema = z.string().trim().min(1);

const branchesListSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
});

const branchesSwitchSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
  leafEntryId: z.string().trim().min(1).optional(),
  branchId: z.string().trim().min(1).optional(),
});

const sessionRewindSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
  entryId: z.string().trim().min(1).optional(),
  leafEntryId: z.string().trim().min(1).optional(),
  messageId: z.string().trim().min(1).optional(),
  targetRowId: z.string().trim().min(1).optional(),
  label: z.string().trim().max(120).optional(),
  editorText: z.string().optional(),
});

const sessionForkSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
  entryId: z.string().trim().min(1).optional(),
  leafEntryId: z.string().trim().min(1).optional(),
  messageId: z.string().trim().min(1).optional(),
  targetSessionKey: sessionKeySchema.optional(),
  editorText: z.string().optional(),
});

const workboardItemInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(240),
  status: z.enum(['todo', 'in_progress', 'done', 'archived']).default('todo'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  assignee: z.string().trim().max(120).optional(),
});

const boardGetSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
});

const boardUpdateSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
  title: z.string().trim().min(1).max(120).optional(),
  expectedRevision: z.number().int().positive().optional(),
  ops: z
    .array(
      z.discriminatedUnion('type', [
        z.object({ type: z.literal('upsert'), item: workboardItemInputSchema }),
        z.object({ type: z.literal('remove'), itemId: z.string().trim().min(1) }),
        z.object({
          type: z.literal('move'),
          itemId: z.string().trim().min(1),
          status: z.enum(['todo', 'in_progress', 'done', 'archived']),
        }),
        z.object({ type: z.literal('set_title'), title: z.string().trim().min(1).max(120) }),
        z.object({
          type: z.literal('declare_actions'),
          actions: z.array(z.string().trim().min(1)),
        }),
      ]),
    )
    .optional(),
});

const boardActionSchema = z.object({
  sessionKey: sessionKeySchema.optional(),
  sessionId: sessionKeySchema.optional(),
  action: z.string().trim().min(1),
  itemId: z.string().trim().min(1).optional(),
  expectedRevision: z.number().int().positive().optional(),
  decision: z.enum(['granted', 'rejected']).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const deviceRequestIdSchema = z.object({
  requestId: z.string().trim().min(1),
});

const deviceIdSchema = z.object({
  deviceId: z.string().trim().min(1),
});

const deviceRenameSchema = z.object({
  deviceId: z.string().trim().min(1),
  label: z.string().trim().min(1).max(120),
});

const deviceTokenRotateSchema = z.object({
  deviceId: z.string().trim().min(1),
  role: z.string().trim().min(1).default('operator'),
  scopes: z.array(z.string().trim().min(1)).optional(),
});

const deviceTokenRevokeSchema = z.object({
  deviceId: z.string().trim().min(1),
  role: z.string().trim().min(1).default('operator'),
});

const devicePairRequestSchema = z.object({
  deviceId: z.string().trim().min(1),
  publicKey: z.string().trim().min(1),
  platform: z.string().trim().max(64).optional(),
  role: z.string().trim().min(1).default('operator'),
  roles: z.array(z.string().trim().min(1)).optional(),
  scopes: z.array(z.string().trim().min(1)).default(['operator.read']),
});

const updateCheckSchema = z.object({
  channel: z.enum(['stable', 'extended-stable', 'beta', 'dev']).optional(),
});

const updateRunSchema = z.object({
  channel: z.enum(['stable', 'extended-stable', 'beta', 'dev']).optional(),
  targetVersion: z.string().trim().min(1).optional(),
});

const meetingJoinSchema = z.object({
  meetingUrl: z.string().trim().url(),
  title: z.string().trim().max(160).optional(),
  mode: z.enum(['observe', 'assist', 'transcribe', 'agent', 'bidi']).default('assist'),
});

const meetingSetupSchema = z.object({
  providerId: z.enum(['google-meet', 'zoom-meetings', 'teams-meetings', 'slack-huddles']),
  action: z.enum(['status', 'open-login', 'test']).default('status'),
  // Omitted mode resolves to the governed Meeting configuration, then agent.
  mode: z.enum(['observe', 'assist', 'transcribe', 'agent', 'bidi']).optional(),
});

const meetingLeaveSchema = z.object({
  sessionId: z.string().trim().min(1),
});

const meetingTranscriptSchema = z.object({
  sessionId: z.string().trim().min(1),
  sinceIndex: z.number().int().nonnegative().optional(),
});

/**
 * Canonical Gateway Cockpit Control Handler backed by SQLite adapters
 * for session transcript branching/rewind, workboards, device pairing/tokens,
 * release updates, and meeting bot sessions.
 */
export class GatewayCockpitControlHandler {
  readonly #db: CockpitDatabase;
  readonly sessionBranches: CockpitSessionBranchAdapter;
  readonly devices: CockpitDeviceRegistryAdapter;
  readonly workboards: CockpitWorkboardAdapter;
  readonly updates: CockpitUpdateAdapter;
  readonly meetings: MeetingControlAdapter;

  constructor(deps: GatewayCockpitControlDeps = {}) {
    const now = deps.now ?? (() => Date.now());
    this.#db = new CockpitDatabase({
      dbPath: deps.dbPath ?? deps.conversationStore?.databasePath,
      stateDbPath: deps.stateDbPath,
    });
    this.sessionBranches = new CockpitSessionBranchAdapter({
      db: this.#db,
      now,
      sendEvent: deps.sendEvent,
      onActiveTranscriptChanged: deps.onActiveTranscriptChanged,
    });
    this.devices = new CockpitDeviceRegistryAdapter({
      db: this.#db,
      now,
      sendEvent: deps.sendEvent,
      getCallerContext: deps.getCallerContext,
      hasConnectedClientsForDevice: deps.hasConnectedClientsForDevice,
      invalidateClientsForDevice: deps.invalidateClientsForDevice,
      disconnectClientsForDevice: deps.disconnectClientsForDevice,
    });
    this.workboards = new CockpitWorkboardAdapter({
      db: this.#db,
      now,
      sendEvent: deps.sendEvent,
      resolveSessionExists: deps.resolveSessionExists,
      executeDeclaredAction: deps.executeDeclaredBoardAction,
    });
    this.updates = new CockpitUpdateAdapter({
      db: this.#db,
      now,
      currentVersion: deps.currentVersion,
      packageJsonPath: deps.packageJsonPath,
      repoRoot: deps.repoRoot,
      sendEvent: deps.sendEvent,
      canRunUpdate: deps.canRunUpdate,
      checkLatestRelease: deps.checkLatestRelease,
      executeUpdate: deps.executeUpdate,
    });
    this.meetings = new MeetingControlAdapter({
      db: this.#db,
      now,
      sendEvent: deps.sendEvent,
      transport: deps.meetingTransport,
      defaultAgentId: deps.defaultMeetingAgentId,
    });
  }

  close(): void {
    this.#db.close();
  }

  async handle(
    method: string,
    params: Record<string, unknown>,
    caller?: CockpitCallerContext | null,
  ): Promise<CockpitControlResult> {
    if (method === 'session.branches.list' || method === 'sessions.branches.list') {
      const parsed = branchesListSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      return this.sessionBranches.listBranches(key);
    }

    if (method === 'session.branches.switch' || method === 'sessions.branches.switch') {
      const parsed = branchesSwitchSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      const targetId = parsed.data.leafEntryId ?? parsed.data.branchId;
      if (!targetId) {
        return { ok: false, code: 'invalid_params', message: 'branchId or leafEntryId is required.' };
      }
      return this.sessionBranches.switchBranch({ sessionKey: key, targetId });
    }

    if (method === 'session.rewind' || method === 'sessions.rewind') {
      const parsed = sessionRewindSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      const entryId =
        parsed.data.entryId ??
        parsed.data.leafEntryId ??
        parsed.data.messageId ??
        parsed.data.targetRowId;
      if (!entryId) {
        return { ok: false, code: 'invalid_params', message: 'entryId or messageId is required for rewind.' };
      }
      return this.sessionBranches.rewindSession({
        sessionKey: key,
        entryId,
        label: parsed.data.label,
        editorText: parsed.data.editorText,
      });
    }

    if (method === 'session.fork' || method === 'sessions.fork') {
      const parsed = sessionForkSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      const entryId = parsed.data.entryId ?? parsed.data.leafEntryId ?? parsed.data.messageId;
      if (!entryId) {
        return { ok: false, code: 'invalid_params', message: 'entryId or messageId is required for fork.' };
      }
      return this.sessionBranches.forkSession({
        sessionKey: key,
        entryId,
        targetSessionKey: parsed.data.targetSessionKey,
        editorText: parsed.data.editorText,
      });
    }

    if (method === 'board.get') {
      const parsed = boardGetSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      return this.workboards.getBoard(key);
    }

    if (method === 'board.update') {
      const parsed = boardUpdateSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      return this.workboards.updateBoard({
        sessionKey: key,
        title: parsed.data.title,
        expectedRevision: parsed.data.expectedRevision,
        ops: parsed.data.ops,
      });
    }

    if (method === 'board.action') {
      const parsed = boardActionSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      const key = parsed.data.sessionKey ?? parsed.data.sessionId ?? 'main';
      return this.workboards.runAction({
        sessionKey: key,
        action: parsed.data.action,
        itemId: parsed.data.itemId,
        expectedRevision: parsed.data.expectedRevision,
        decision: parsed.data.decision,
        actionParams: parsed.data.params,
      });
    }

    if (method === 'device.pair.list') {
      return this.devices.listDevices(caller);
    }

    if (method === 'device.pair.request') {
      const parsed = devicePairRequestSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.requestPairing(parsed.data);
    }

    if (method === 'device.pair.approve') {
      const parsed = deviceRequestIdSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.approvePairing(parsed.data.requestId, caller);
    }

    if (method === 'device.pair.reject') {
      const parsed = deviceRequestIdSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.rejectPairing(parsed.data.requestId, caller);
    }

    if (method === 'device.pair.remove') {
      const parsed = deviceIdSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.removeDevice(parsed.data.deviceId, caller);
    }

    if (method === 'device.pair.rename') {
      const parsed = deviceRenameSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.renameDevice(parsed.data.deviceId, parsed.data.label, caller);
    }

    if (method === 'device.token.rotate') {
      const parsed = deviceTokenRotateSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.rotateToken(parsed.data, caller);
    }

    if (method === 'device.token.revoke') {
      const parsed = deviceTokenRevokeSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.devices.revokeToken(parsed.data, caller);
    }

    if (method === 'update.status') {
      return this.updates.getStatus();
    }

    if (method === 'update.check') {
      const parsed = updateCheckSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.updates.checkUpdate(parsed.data.channel);
    }

    if (method === 'update.run') {
      const parsed = updateRunSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.updates.runUpdate(parsed.data);
    }

    if (method === 'meeting.status') {
      return this.meetings.getStatus();
    }

    if (method === 'meeting.sessions.list') {
      return this.meetings.listSessions();
    }

    if (method === 'meeting.setup') {
      const parsed = meetingSetupSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.meetings.setupProvider(parsed.data);
    }

    if (method === 'meeting.join') {
      const parsed = meetingJoinSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.meetings.joinMeeting(parsed.data);
    }

    if (method === 'meeting.leave') {
      const parsed = meetingLeaveSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.meetings.leaveMeeting(parsed.data.sessionId);
    }

    if (method === 'meeting.transcript') {
      const parsed = meetingTranscriptSchema.safeParse(params);
      if (!parsed.success) {
        return { ok: false, code: 'invalid_params', message: parsed.error.message };
      }
      return this.meetings.getTranscript(parsed.data.sessionId, parsed.data.sinceIndex);
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported cockpit method: ${method}` };
  }
}
