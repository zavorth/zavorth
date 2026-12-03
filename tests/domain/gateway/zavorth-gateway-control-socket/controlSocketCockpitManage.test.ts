import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ConversationId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import {
  GatewayCockpitControlHandler,
  type MeetingControlTransport,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketCockpitManage.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';

describe('GatewayCockpitControlHandler', () => {
  let tempDir: string;
  let dbPath: string;
  const openHandlers: GatewayCockpitControlHandler[] = [];
  const openStores: SqliteGatewayConversationStore[] = [];

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cockpit-handler-'));
    dbPath = path.join(tempDir, 'gateway-conversations.sqlite');
  });

  afterEach(() => {
    for (const handler of openHandlers.splice(0)) {
      handler.close();
    }
    for (const store of openStores.splice(0)) {
      store.close();
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createHandler(
    overrides: Partial<ConstructorParameters<typeof GatewayCockpitControlHandler>[0]> = {},
  ): GatewayCockpitControlHandler {
    const handler = new GatewayCockpitControlHandler({
      dbPath,
      now: () => 1_700_000_000_000,
      ...overrides,
    });
    openHandlers.push(handler);
    return handler;
  }

  function seedCanonicalChannel(sessionKey: string): SqliteGatewayConversationStore {
    const store = new SqliteGatewayConversationStore(dbPath);
    openStores.push(store);
    store.saveChannel({
      id: sessionKey as ConversationId,
      orgId: 'org-test' as OrgId,
      backend: 'gateway',
      kind: 'channel',
      name: `Channel ${sessionKey}`,
      visibility: 'private',
      audienceRoleIds: [],
      memberSessionIds: [],
      createdByUserId: 'operator-1' as UserId,
      createdAt: 1_700_000_000_000,
      updatedAt: 1_700_000_000_000,
    });
    return store;
  }

  it('rejects unknown sessions and operates real SQLite transcript tree rewind, branching, switching, and fork', async () => {
    const events: Array<{ type: string; payload: unknown }> = [];
    const handler = createHandler({
      sendEvent: (type, payload) => events.push({ type, payload }),
    });

    const missingList = await handler.handle('sessions.branches.list', { sessionKey: 'unknown-sess' });
    expect(missingList.ok).toBe(false);
    if (!missingList.ok) {
      expect(missingList.code).toBe('session_not_found');
    }

    const missingRewind = await handler.handle('session.rewind', {
      sessionKey: 'unknown-sess',
      entryId: 'msg-1',
    });
    expect(missingRewind.ok).toBe(false);
    if (!missingRewind.ok) {
      expect(missingRewind.code).toBe('session_not_found');
    }

    seedCanonicalChannel('sess-alpha');
    const m1 = handler.sessionBranches.appendMessage('sess-alpha', {
      id: 'm1',
      role: 'user',
      content: 'Initial prompt',
    });
    const m2 = handler.sessionBranches.appendMessage('sess-alpha', {
      id: 'm2',
      role: 'assistant',
      content: 'Initial response',
    });
    const m3 = handler.sessionBranches.appendMessage('sess-alpha', {
      id: 'm3',
      role: 'user',
      content: 'Second prompt to rewind',
    });
    const m4 = handler.sessionBranches.appendMessage('sess-alpha', {
      id: 'm4',
      role: 'assistant',
      content: 'Branch A response',
    });
    expect(m1.id).toBe('m1');
    expect(m2.parentId).toBe('m1');
    expect(m3.parentId).toBe('m2');
    expect(m4.parentId).toBe('m3');

    // Cannot rewind to assistant message
    const badRoleRewind = await handler.handle('session.rewind', {
      sessionKey: 'sess-alpha',
      entryId: 'm4',
    });
    expect(badRoleRewind.ok).toBe(false);
    if (!badRoleRewind.ok) {
      expect(badRoleRewind.code).toBe('not_user_message');
    }

    // Rewind at m3 -> cuts active leaf back to m2, returning editorText
    const rewindRes = await handler.handle('session.rewind', {
      sessionKey: 'sess-alpha',
      entryId: 'm3',
      label: 'Before refactor',
    });
    expect(rewindRes.ok).toBe(true);
    if (!rewindRes.ok) return;
    const rwPayload = rewindRes.result as {
      activeBranchId: string;
      editorText: string;
      branches: Array<{ id: string }>;
    };
    expect(rwPayload.activeBranchId).toBe('m2');
    expect(rwPayload.editorText).toBe('Second prompt to rewind');
    expect(handler.sessionBranches.getActiveMessages('sess-alpha').map((m) => m.id)).toEqual(['m1', 'm2']);

    // Rewinding m3 again now fails because m3 is no longer on the active path
    const offPathRewind = await handler.handle('session.rewind', {
      sessionKey: 'sess-alpha',
      entryId: 'm3',
    });
    expect(offPathRewind.ok).toBe(false);
    if (!offPathRewind.ok) {
      expect(offPathRewind.code).toBe('not_on_active_path');
    }

    // Appending a new message from m2 creates a real fork tip m5 alongside m4
    handler.sessionBranches.appendMessage('sess-alpha', {
      id: 'm5',
      role: 'user',
      content: 'Alternative prompt',
    });
    expect(handler.sessionBranches.getActiveMessages('sess-alpha').map((m) => m.id)).toEqual(['m1', 'm2', 'm5']);

    const listRes = await handler.handle('sessions.branches.list', { sessionKey: 'sess-alpha' });
    expect(listRes.ok).toBe(true);
    if (!listRes.ok) return;
    const listed = listRes.result as {
      activeBranchId: string;
      branches: Array<{ id: string; messageCount: number; isActive: boolean }>;
    };
    expect(listed.activeBranchId).toBe('m5');
    expect(listed.branches.map((b) => b.id).sort()).toEqual(['m4', 'm5']);

    // Switch to unknown branch -> branch_not_found
    const missingBranch = await handler.handle('sessions.branches.switch', {
      sessionKey: 'sess-alpha',
      branchId: 'nonexistent',
    });
    expect(missingBranch.ok).toBe(false);
    if (!missingBranch.ok) {
      expect(missingBranch.code).toBe('branch_not_found');
    }

    // Switch back to m4
    const switchRes = await handler.handle('sessions.branches.switch', {
      sessionKey: 'sess-alpha',
      branchId: 'm4',
    });
    expect(switchRes.ok).toBe(true);
    expect(handler.sessionBranches.getActiveMessages('sess-alpha').map((m) => m.id)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
    ]);

    // Fork at m3 copies prefix [m1, m2] into a new session
    const forkRes = await handler.handle('session.fork', {
      sessionKey: 'sess-alpha',
      entryId: 'm3',
      targetSessionKey: 'sess-alpha-fork',
    });
    expect(forkRes.ok).toBe(true);

    // Reload from SQLite and verify durability
    handler.close();
    const reloaded = createHandler();
    expect(reloaded.sessionBranches.getActiveMessages('sess-alpha').map((m) => m.id)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
    ]);
    expect(reloaded.sessionBranches.getActiveMessages('sess-alpha-fork').map((m) => m.id)).toEqual([
      'm1',
      'm2',
    ]);
    expect(events.some((evt) => evt.type === 'session.rewound')).toBe(true);
    expect(events.some((evt) => evt.type === 'session.branches.changed')).toBe(true);
  });

  it('binds workboards to canonical SQLite sessions, detects revision conflicts, and enforces declared action capabilities', async () => {
    const events: Array<{ type: string; payload: unknown }> = [];
    const executedActions: Array<{ action: string; params: Record<string, unknown> }> = [];
    const handler = createHandler({
      sendEvent: (type, payload) => events.push({ type, payload }),
      executeDeclaredBoardAction: async ({ action, params }) => {
        executedActions.push({ action, params });
        return { ok: true, data: { triggered: action } };
      },
    });

    const missingBoard = await handler.handle('board.get', { sessionKey: 'missing-sess' });
    expect(missingBoard.ok).toBe(false);
    if (!missingBoard.ok) {
      expect(missingBoard.code).toBe('session_not_found');
    }

    seedCanonicalChannel('sess-board');
    const initialBoard = await handler.handle('board.get', { sessionKey: 'sess-board' });
    expect(initialBoard.ok).toBe(true);

    // Stale expectedRevision -> revision_conflict
    const conflictUpdate = await handler.handle('board.update', {
      sessionKey: 'sess-board',
      expectedRevision: 99,
      ops: [{ type: 'set_title', title: 'Stale' }],
    });
    expect(conflictUpdate.ok).toBe(false);
    if (!conflictUpdate.ok) {
      expect(conflictUpdate.code).toBe('revision_conflict');
    }

    const updatedBoard = await handler.handle('board.update', {
      sessionKey: 'sess-board',
      expectedRevision: 1,
      ops: [
        { type: 'set_title', title: 'Release Board' },
        {
          type: 'upsert',
          item: { id: 'task-1', title: 'Audit Electron IPC', status: 'todo', priority: 'high' },
        },
        { type: 'declare_actions', actions: ['deploy.preview'] },
      ],
    });
    expect(updatedBoard.ok).toBe(true);

    // Completing missing item fails honestly
    const missingItemAction = await handler.handle('board.action', {
      sessionKey: 'sess-board',
      action: 'complete',
      itemId: 'unknown-item',
    });
    expect(missingItemAction.ok).toBe(false);
    if (!missingItemAction.ok) {
      expect(missingItemAction.code).toBe('item_not_found');
    }

    const completedAction = await handler.handle('board.action', {
      sessionKey: 'sess-board',
      action: 'complete',
      itemId: 'task-1',
    });
    expect(completedAction.ok).toBe(true);

    // Declared custom action fails before grant
    const ungrantedAction = await handler.handle('board.action', {
      sessionKey: 'sess-board',
      action: 'deploy.preview',
      params: { env: 'staging' },
    });
    expect(ungrantedAction.ok).toBe(false);
    if (!ungrantedAction.ok) {
      expect(ungrantedAction.code).toBe('capability_not_granted');
    }

    // Grant capability then run declared action
    const grantRes = await handler.handle('board.action', {
      sessionKey: 'sess-board',
      action: 'grant',
      decision: 'granted',
    });
    expect(grantRes.ok).toBe(true);

    const runDeclared = await handler.handle('board.action', {
      sessionKey: 'sess-board',
      action: 'deploy.preview',
      params: { env: 'staging' },
    });
    expect(runDeclared.ok).toBe(true);
    expect(executedActions).toEqual([{ action: 'deploy.preview', params: { env: 'staging' } }]);

    handler.close();
    const reloaded = createHandler();
    const boardGet = await reloaded.handle('board.get', { sessionKey: 'sess-board' });
    expect(boardGet.ok).toBe(true);
    if (boardGet.ok) {
      const board = boardGet.result as { title: string; revision: number; items: Array<{ status: string }> };
      expect(board.title).toBe('Release Board');
      expect(board.revision).toBe(5);
      expect(board.items[0].status).toBe('done');
    }
    expect(events.some((evt) => evt.type === 'board.changed')).toBe(true);
    expect(events.some((evt) => evt.type === 'sessions.changed')).toBe(true);
  });

  it('enforces device pairing authorization, cross-device withholding vs in-band token delivery, revocation, and audit events', async () => {
    const invalidated: Array<{ deviceId: string; role?: string; reason: string }> = [];
    const disconnected: Array<{ deviceId: string; role?: string }> = [];
    const events: Array<{ type: string; payload: unknown }> = [];

    const handler = createHandler({
      sendEvent: (type, payload) => events.push({ type, payload }),
      invalidateClientsForDevice: (deviceId, info) => invalidated.push({ deviceId, ...info }),
      disconnectClientsForDevice: (deviceId, info) => disconnected.push({ deviceId, ...info }),
    });

    const reqOperator = await handler.handle('device.pair.request', {
      deviceId: 'dev-op-1',
      publicKey: 'pk-op-1',
      platform: 'win32',
      role: 'operator',
      scopes: ['operator.read', 'operator.write'],
    });
    expect(reqOperator.ok).toBe(true);
    if (!reqOperator.ok) return;
    const opReqId = (reqOperator.result as { requestId: string }).requestId;

    // Non-admin operator from a different device cannot approve
    const crossDeny = await handler.handle(
      'device.pair.approve',
      { requestId: opReqId },
      { deviceId: 'dev-other', isDeviceTokenAuth: true, scopes: ['operator.read', 'operator.write'] },
    );
    expect(crossDeny.ok).toBe(false);
    if (!crossDeny.ok) {
      expect(crossDeny.code).toBe('device_ownership_mismatch');
    }

    // Admin approves -> raw token is never exposed in approve response or list response
    const approveRes = await handler.handle('device.pair.approve', { requestId: opReqId });
    expect(approveRes.ok).toBe(true);
    if (approveRes.ok) {
      expect(JSON.stringify(approveRes.result)).not.toContain('tokenHash');
      expect((approveRes.result as { device: { tokens: Record<string, { token?: string }> } }).device.tokens.operator.token).toBeUndefined();
    }

    // Non-admin operator cannot approve a non-operator ('node') role request
    const reqNode = await handler.handle('device.pair.request', {
      deviceId: 'dev-node-2',
      publicKey: 'pk-node-2',
      role: 'node',
      scopes: ['node.exec'],
    });
    expect(reqNode.ok).toBe(true);
    if (!reqNode.ok) return;
    const nodeReqId = (reqNode.result as { requestId: string }).requestId;

    const nonAdminNodeApprove = await handler.handle(
      'device.pair.approve',
      { requestId: nodeReqId },
      { deviceId: 'dev-node-2', isDeviceTokenAuth: true, scopes: ['operator.read'] },
    );
    expect(nonAdminNodeApprove.ok).toBe(false);
    if (!nonAdminNodeApprove.ok) {
      expect(nonAdminNodeApprove.code).toBe('role_management_requires_admin');
    }

    // Cross-device admin token rotation withholds raw token
    const crossDeviceRotate = await handler.handle(
      'device.token.rotate',
      { deviceId: 'dev-op-1', role: 'operator' },
      { deviceId: 'dev-admin', isDeviceTokenAuth: true, scopes: ['operator.admin'] },
    );
    expect(crossDeviceRotate.ok).toBe(true);
    if (crossDeviceRotate.ok) {
      const payload = crossDeviceRotate.result as { token?: string; tokenDelivery: string };
      expect(payload.tokenDelivery).toBe('withheld-cross-device');
      expect(payload.token).toBeUndefined();
    }

    // Scope outside approved baseline is rejected
    const escalatedRotate = await handler.handle(
      'device.token.rotate',
      { deviceId: 'dev-op-1', role: 'operator', scopes: ['operator.admin'] },
      { deviceId: 'dev-op-1', isDeviceTokenAuth: true, scopes: ['operator.admin'] },
    );
    expect(escalatedRotate.ok).toBe(false);
    if (!escalatedRotate.ok) {
      expect(escalatedRotate.code).toBe('scope_outside_approved_baseline');
    }

    // In-band rotation for matching device returns raw token ONCE and verifies against hash
    const inBandRotate = await handler.handle(
      'device.token.rotate',
      { deviceId: 'dev-op-1', role: 'operator', scopes: ['operator.read'] },
      { deviceId: 'dev-op-1', isDeviceTokenAuth: true, scopes: ['operator.read', 'operator.write'] },
    );
    expect(inBandRotate.ok).toBe(true);
    if (!inBandRotate.ok) return;
    const rotatedPayload = inBandRotate.result as { token?: string; tokenDelivery: string };
    expect(rotatedPayload.tokenDelivery).toBe('in-band');
    expect(typeof rotatedPayload.token).toBe('string');

    const rawToken = rotatedPayload.token!;
    expect(
      handler.devices.verifyDeviceToken({
        deviceId: 'dev-op-1',
        token: rawToken,
        role: 'operator',
        scopes: ['operator.read'],
      }).ok,
    ).toBe(true);

    // Pair list redacts tokenHash and raw tokens
    const listRes = await handler.handle('device.pair.list', {});
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      const serialized = JSON.stringify(listRes.result);
      expect(serialized).not.toContain('tokenHash');
      expect(serialized).not.toContain(rawToken);
    }

    // Token revocation fences clients and rejects subsequent token verification
    const revokeRes = await handler.handle('device.token.revoke', {
      deviceId: 'dev-op-1',
      role: 'operator',
    });
    expect(revokeRes.ok).toBe(true);
    expect(
      handler.devices.verifyDeviceToken({
        deviceId: 'dev-op-1',
        token: rawToken,
        role: 'operator',
        scopes: ['operator.read'],
      }),
    ).toEqual({ ok: false, reason: 'token-revoked' });

    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(invalidated.some((i) => i.deviceId === 'dev-op-1' && i.reason === 'device-token-revoked')).toBe(true);
    expect(disconnected.some((d) => d.deviceId === 'dev-op-1')).toBe(true);
    expect(handler.devices.listAuditEvents().length).toBeGreaterThanOrEqual(4);
    expect(events.some((evt) => evt.type === 'device.security.audit')).toBe(true);
  });

  it('refuses update.run without an updater and executes update flow when an updater is wired', async () => {
    const noUpdater = createHandler({ currentVersion: '2.0.0' });
    const refusedRun = await noUpdater.handle('update.run', { channel: 'stable' });
    expect(refusedRun.ok).toBe(false);
    if (!refusedRun.ok) {
      expect(refusedRun.code).toBe('update_runner_unavailable');
    }
    const statusAfterRefusal = await noUpdater.handle('update.status', {});
    expect(statusAfterRefusal.ok).toBe(true);
    if (statusAfterRefusal.ok) {
      const snap = statusAfterRefusal.result as {
        runnerAvailable: boolean;
        lastRun: { ok: boolean; reason?: string } | null;
      };
      expect(snap.runnerAvailable).toBe(false);
      expect(snap.lastRun?.ok).toBe(false);
      expect(snap.lastRun?.reason).toBe('update_runner_unavailable');
    }

    const withUpdater = createHandler({
      dbPath: path.join(tempDir, 'update-with-runner.sqlite'),
      currentVersion: '1.4.0',
      checkLatestRelease: async () => ({
        latestVersion: '1.5.0',
        updateAvailable: true,
        notes: 'Release ready',
      }),
      executeUpdate: async (_channel, targetVersion) => ({
        ok: true,
        message: `Installed ${targetVersion}`,
        installedVersion: targetVersion,
      }),
    });

    const checkRes = await withUpdater.handle('update.check', { channel: 'beta' });
    expect(checkRes.ok).toBe(true);
    if (checkRes.ok) {
      const snap = checkRes.result as { updateAvailable: boolean; latestVersion: string };
      expect(snap.updateAvailable).toBe(true);
      expect(snap.latestVersion).toBe('1.5.0');
    }

    const runRes = await withUpdater.handle('update.run', { channel: 'beta' });
    expect(runRes.ok).toBe(true);
    if (runRes.ok) {
      const snap = runRes.result as { currentVersion: string; updateAvailable: boolean; lastRun: { ok: boolean } };
      expect(snap.currentVersion).toBe('1.5.0');
      expect(snap.updateAvailable).toBe(false);
      expect(snap.lastRun.ok).toBe(true);
    }
  });

  it('enforces meeting SSRF protection, transport readiness, and real lifecycle + transcript capture', async () => {
    const noTransport = createHandler();

    const ssrfBlocked = await noTransport.handle('meeting.join', {
      meetingUrl: 'http://127.0.0.1:8080/internal-admin',
      mode: 'assist',
    });
    expect(ssrfBlocked.ok).toBe(false);
    if (!ssrfBlocked.ok) {
      expect(ssrfBlocked.code).toBe('ssrf_blocked');
    }

    const plainHttpBlocked = await noTransport.handle('meeting.join', {
      meetingUrl: 'http://meet.google.com/room-101',
      mode: 'assist',
    });
    expect(plainHttpBlocked.ok).toBe(false);
    if (!plainHttpBlocked.ok) {
      expect(plainHttpBlocked.code).toBe('ssrf_blocked');
    }

    const unknownHostBlocked = await noTransport.handle('meeting.join', {
      meetingUrl: 'https://meet.example.com/room-101',
      mode: 'assist',
    });
    expect(unknownHostBlocked.ok).toBe(false);
    if (!unknownHostBlocked.ok) {
      expect(unknownHostBlocked.code).toBe('ssrf_blocked');
    }

    const unavailableJoin = await noTransport.handle('meeting.join', {
      meetingUrl: 'https://meet.google.com/room-101',
      mode: 'transcribe',
    });
    expect(unavailableJoin.ok).toBe(false);
    if (!unavailableJoin.ok) {
      expect(unavailableJoin.code).toBe('meeting_runtime_unavailable');
    }
    const unavailableSetup = await noTransport.handle('meeting.setup', {
      providerId: 'google-meet',
      action: 'status',
    });
    expect(unavailableSetup).toMatchObject({ ok: false, code: 'meeting_runtime_unavailable' });
    const invalidSetup = await noTransport.handle('meeting.setup', {
      providerId: 'controlled-html',
      action: 'status',
    });
    expect(invalidSetup).toMatchObject({ ok: false, code: 'invalid_params' });

    const listAfterFail = await noTransport.handle('meeting.sessions.list', {});
    expect(listAfterFail.ok).toBe(true);
    if (listAfterFail.ok) {
      expect((listAfterFail.result as { sessions: unknown[] }).sessions).toHaveLength(0);
    }

    let bridgeStopped = false;
    let browserLeft = false;
    const setupCalls: Array<{ providerId: string; action: string; mode?: string }> = [];
    const mockTransport: MeetingControlTransport = {
      kind: 'chrome',
      isReady: () => true,
      setupProvider: async (params) => {
        setupCalls.push(params);
        return {
          providerId: params.providerId,
          providerLabel: 'Google Meet',
          installed: true,
          installationReady: true,
          userReady: false,
          checks: [{ id: 'login', state: 'configuration_required', message: 'Sign in required.' }],
          modes: [],
        };
      },
      launchSession: async () => ({
        launched: true,
        tabId: 'tab-77',
        audioBackend: 'loopback',
        audioBridge: {
          type: 'command-pair',
          provider: 'test-audio',
          stop: () => {
            bridgeStopped = true;
          },
        },
        note: 'Joined browser tab',
      }),
      readTranscript: async () => ({
        droppedLines: 0,
        epoch: 'epoch-1',
        lines: [
          { at: '2026-11-24T18:00:00Z', speaker: 'Alice', text: 'Ship the gateway fix.' },
          { at: '2026-11-24T18:00:05Z', speaker: 'Bob', text: 'Tests are green.' },
        ],
      }),
      leaveSession: async () => {
        browserLeft = true;
        return {
          left: true,
          note: 'Left call cleanly',
          transcript: {
            droppedLines: 0,
            lines: [
              { at: '2026-11-24T18:00:06Z', speaker: 'Alice', text: 'Final caption persisted.' },
            ],
          },
        };
      },
    };

    const readyHandler = createHandler({
      dbPath: path.join(tempDir, 'meeting-ready.sqlite'),
      meetingTransport: mockTransport,
    });

    const setup = await readyHandler.handle('meeting.setup', {
      providerId: 'google-meet',
      action: 'test',
      mode: 'assist',
    });
    expect(setup).toMatchObject({ ok: true, result: { providerId: 'google-meet', userReady: false } });
    expect(setupCalls).toEqual([{ providerId: 'google-meet', action: 'test', mode: 'assist' }]);

    const governedSetup = await readyHandler.handle('meeting.setup', {
      providerId: 'google-meet',
      action: 'status',
    });
    expect(governedSetup).toMatchObject({ ok: true });
    expect(setupCalls.at(-1)).toEqual({ providerId: 'google-meet', action: 'status' });

    const joined = await readyHandler.handle('meeting.join', {
      meetingUrl: 'https://meet.google.com/room-101',
      title: 'Weekly Engineering',
      mode: 'transcribe',
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    const sessionId = (joined.result as { session: { sessionId: string; browserTabId?: string } }).session.sessionId;
    expect((joined.result as { session: { browserTabId?: string } }).session.browserTabId).toBe('tab-77');

    const transcriptRes = await readyHandler.handle('meeting.transcript', { sessionId });
    expect(transcriptRes.ok).toBe(true);
    if (transcriptRes.ok) {
      expect((transcriptRes.result as { lines: unknown[] }).lines).toHaveLength(2);
    }

    const left = await readyHandler.handle('meeting.leave', { sessionId });
    expect(left.ok).toBe(true);
    if (left.ok) {
      const ended = (left.result as { session: { status: string; transcriptCount: number; browserLeft: boolean } }).session;
      expect(ended.status).toBe('ended');
      expect(ended.transcriptCount).toBe(3);
      expect(ended.browserLeft).toBe(true);
    }
    expect(bridgeStopped).toBe(true);
    expect(browserLeft).toBe(true);

    for (const mode of ['agent', 'bidi'] as const) {
      const canonicalJoin = await readyHandler.handle('meeting.join', {
        meetingUrl: `https://meet.google.com/${mode}-room`,
        mode,
      });
      expect(canonicalJoin.ok).toBe(true);
      if (!canonicalJoin.ok) continue;
      const canonicalSession = (canonicalJoin.result as {
        session: { sessionId: string; mode: string };
      }).session;
      expect(canonicalSession.mode).toBe(mode);
      const canonicalLeave = await readyHandler.handle('meeting.leave', {
        sessionId: canonicalSession.sessionId,
      });
      expect(canonicalLeave.ok).toBe(true);
    }
  });

  it('dispatches cockpit RPCs cleanly through handleGatewayControlSocketMessage', async () => {
    seedCanonicalChannel('main');
    const cockpitControl = createHandler();
    const responses: Array<{ id: string | null; result: unknown }> = [];
    const errors: Array<{ id: string | null; code: string; message: string }> = [];

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ id: 'req-board', method: 'board.get', params: { sessionKey: 'main' } }),
      state: { sessionId: 'main', heartbeat: null, unsubscribe: null, controlPlane: null },
      activateSession: async () => {},
      sendEvent: () => {},
      sendResponse: (id, result) => responses.push({ id, result }),
      sendError: (id, code, message) => errors.push({ id, code, message }),
      deps: {
        cockpitControl,
        resolveSessionId: () => 'main',
        createSession: () => 'main',
        getChatId: (sessionId) => `chat:${sessionId}`,
        getUserId: () => 'operator-1',
        ensureSession: () => {},
        captureBaseline: async () => {},
        subscribeRealtime: () => () => {},
        buildCanonicalState: async () => {
          throw new Error('unused');
        },
        buildCanonicalHistory: async () => {
          throw new Error('unused');
        },
        patchSession: async () => ({}),
        listApprovals: async () => ({}),
        resolveApproval: async () => ({}),
        listArtifacts: async () => ({}),
        readArtifactDiff: async () => ({}),
        previewMemoryRecall: async () => ({}),
        listMemorySources: async () => ({}),
        getProductMode: async () => ({}),
        getModeEscalation: async () => ({}),
        setProductMode: async () => ({}),
        resolveModeEscalation: async () => ({}),
        listCapabilities: async () => ({}),
        enableCapability: async () => ({}),
        disableCapability: async () => ({}),
        previewSelfmod: async () => ({}),
        applySelfmod: async () => ({}),
        rollbackSelfmod: async () => ({}),
        listSessions: () => [],
        resolveSessionState: async () => null,
        sendControlFrame: async () => ({}),
        listChannels: () => [],
        getChannelCatalog: () => [],
        startChannelOnboarding: async () => ({}),
        setChannelEnabled: async () => ({}),
        abortChat: async () => ({}),
        buildRuntime: async () => {
          throw new Error('unused');
        },
        processChatSend: async () => ({}),
        spawnSession: async () => ({}),
      },
    });

    expect(errors).toEqual([]);
    expect(responses).toHaveLength(1);
    expect(responses[0].id).toBe('req-board');
  });
});
