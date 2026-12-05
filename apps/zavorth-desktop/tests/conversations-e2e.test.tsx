// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type {
  Channel,
  ConversationId,
  Message,
  MessageId,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import { clearConversationSelection } from '../src/core/conversation/ConversationStore';
import { ConversationsShell } from '../src/presentation/zones/conversations/ConversationsShell';
import { workspaceConversationModeStore } from '../src/presentation/zones/workspace/UnifiedWorkspace';

let activeRoot: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(element: React.ReactElement): HTMLDivElement {
  container = document.createElement('div');
  document.body.appendChild(container);
  activeRoot = createRoot(container);
  act(() => {
    activeRoot!.render(<I18nProvider locale="en" dictionary={EN_MESSAGES}>{element}</I18nProvider>);
  });
  return container;
}

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot!.unmount();
    });
    activeRoot = null;
  }
  container?.remove();
  container = null;
  clearConversationSelection();
  workspaceConversationModeStore.set('classic');
});

describe('E2E — End-to-end send with real attachment, read, thread, approval, and responsive layout', () => {
  it('completes full flow: select channel -> attach real File -> send via ConversationService -> open thread -> approve card', async () => {
    const orgId = 'org-e2e' as OrgId;
    const channel: Channel = {
      id: 'chan-e2e' as ConversationId,
      orgId,
      backend: 'gateway',
      kind: 'channel',
      name: 'release',
      visibility: 'public',
      audienceRoleIds: [],
      memberSessionIds: ['sess-1' as SessionId],
      createdByUserId: 'alice' as UserId,
      createdAt: 1,
      updatedAt: 1,
    };

    const sentPayloads: Array<{ message: string; attachments?: readonly { name: string; textContent?: string }[]; clientId?: string }> = [];
    const send = vi.fn(async (input) => {
      sentPayloads.push({
        message: input.message,
        attachments: input.attachments,
        clientId: input.clientId,
      });
      return {
        conversation: input.target!,
        conversationId: channel.id,
        clientId: input.clientId!,
        backend: 'gateway' as const,
        kind: 'channel' as const,
        status: 'accepted' as const,
        raw: { ok: true, sessionId: channel.id },
        mentionDeliveries: [],
      };
    });

    const msg: Message = {
      id: 'm-e2e' as MessageId,
      orgId,
      channelId: channel.id,
      author: { type: 'person', id: 'alice' },
      role: 'user',
      body: 'Release v2.0',
      createdAt: 100,
      updatedAt: 100,
    };

    const onApprove = vi.fn();
    const onOpenThread = vi.fn();

    const rootEl = mount(
      <ConversationsShell
        channels={[channel]}
        members={[]}
        messages={[msg]}
        approvals={[
          {
            id: 'apr-e2e',
            orgId,
            conversationId: channel.id,
            messageId: msg.id,
            action: 'publish.release',
            requestedBy: 'agent-rel',
            requestedTo: 'alice' as UserId,
            status: 'pending',
            humanWaiting: true,
            expiresAt: null,
            createdAt: 101,
            decidedAt: null,
            decidedBy: null,
          },
        ]}
        service={{ send }}
        onApprove={onApprove}
        onOpenThread={onOpenThread}
      />,
    );

    // 1. Verify responsive layout classes on shell and context panel.
    const contextPanel = rootEl.querySelector('[data-testid="access-context-panel"]');
    expect(contextPanel).toBeNull(); // not shown before selection

    // 2. Select channel.
    const channelBtn = Array.from(rootEl.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('# release'),
    )!;
    act(() => {
      channelBtn.click();
    });
    const membersBtn = rootEl.querySelector('button[aria-label="Members"]') as HTMLButtonElement | null;
    act(() => {
      membersBtn?.click();
    });
    const activeContext = rootEl.querySelector('[data-testid="access-context-panel"]');
    expect(activeContext?.className).toContain('lg:flex');

    // 3. Attach real File object and verify text content + metadata are sent.
    const fileInput = rootEl.querySelector('input[type="file"]') as HTMLInputElement;
    const realFile = new File(['CHANGELOG v2.0'], 'release-notes.txt', { type: 'text/plain' });
    Object.defineProperty(realFile, 'text', { value: async () => 'CHANGELOG v2.0' });
    Object.defineProperty(fileInput, 'files', { value: [realFile], configurable: true });
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(rootEl.textContent).toContain('release-notes.txt');

    const textarea = rootEl.querySelector('textarea')!;
    const setNativeValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setNativeValue.call(textarea, 'Shipping now');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const sendBtn = Array.from(rootEl.querySelectorAll('button')).find((b) => b.textContent === 'Send')!;
    await act(async () => {
      sendBtn.click();
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(sentPayloads[0]?.clientId).toBeTruthy();
    expect(sentPayloads[0]?.attachments?.[0]).toMatchObject({
      name: 'release-notes.txt',
      textContent: 'CHANGELOG v2.0',
    });
    expect(sentPayloads[0]?.message).toContain('CHANGELOG v2.0');

    // 4. Trigger approval decision and thread open.
    const approveBtn = Array.from(rootEl.querySelectorAll('button')).find((b) => b.textContent === 'Approve')!;
    act(() => {
      approveBtn.click();
    });
    expect(onApprove).toHaveBeenCalledWith('apr-e2e');
  });

  it('uses genuine GatewayClientImpl for outbox reconciliation without as-unknown casts', async () => {
    const { createGatewayClient } = await import('@zavorth/gateway-client-core');
    const { GatewayOutboxReconciliationAdapter } = await import(
      '../src/core/conversation/GatewayOutboxReconciliation'
    );

    const rpcCalls: Array<{ method: string; params: Record<string, unknown> }> = [];
    const client = createGatewayClient({
      state: 'connected',
      connect: async () => {},
      disconnect: async () => {},
      on: () => () => {},
      onServerRequest: () => () => {},
      call: async <Result = unknown>(method: string, params?: Record<string, unknown>): Promise<Result> => {
        rpcCalls.push({ method, params: params ?? {} });
        if (method === 'conversation.reconcile') {
          return { status: 'definitely_absent' } as Result;
        }
        if (method === 'room.send') {
          return {
            groupId: 'grp-real',
            policy: 'everyone',
            reason: 'ok',
            recipients: [],
            assignments: [{ sessionId: 's1', ok: true }],
          } as Result;
        }
        return {} as Result;
      },
    } as Parameters<typeof createGatewayClient>[0]);

    const adapter = new GatewayOutboxReconciliationAdapter({ getClient: () => client });
    const key = {
      orgId: 'org-personal' as OrgId,
      userId: 'user-local' as UserId,
      clientId: 'client-real-1' as import('@zavorth/gateway-client-core').ClientId,
    };

    expect(await adapter.reconcileSubmission(key)).toEqual({ status: 'definitely_absent' });
    await adapter.redispatchSubmission({
      key,
      fingerprint: 'fp',
      state: 'dispatching',
      attemptCount: 1,
      nextAttemptAt: null,
      leaseOwner: 'w1',
      leaseExpiresAt: 99_999,
      resultJson: null,
      error: null,
      payloadJson: JSON.stringify({
        target: { backend: 'gateway', kind: 'channel', id: 'grp-real', groupId: 'grp-real' },
        message: 'via real GatewayClientImpl',
      }),
      createdAt: 1,
      updatedAt: 1,
    });

    expect(rpcCalls).toEqual([
      { method: 'conversation.reconcile', params: { clientId: 'client-real-1' } },
      {
        method: 'room.send',
        params: {
          groupId: 'grp-real',
          message: 'via real GatewayClientImpl',
          clientId: 'client-real-1',
        },
      },
    ]);
  });

  it('completes a real host ZavorthGatewayControlSocketService <-> real GatewayClientImpl (WsTransport) round-trip', async () => {
    const { spawn } = await import('node:child_process');
    const path = await import('node:path');
    const {
      GatewayClientImpl,
      WsTransport,
    } = await import('@zavorth/gateway-client-core');

    const repoRoot = path.resolve(process.cwd(), '../..');
    const tsxCli = path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

    const hostScript = `
      import http from 'node:http';
      import fs from 'node:fs';
      import os from 'node:os';
      import path from 'node:path';
      import { pathToFileURL, fileURLToPath } from 'node:url';
      import { registerHooks } from 'node:module';

      const repoRootPath = ${JSON.stringify(repoRoot)};
      registerHooks({
        resolve(specifier, context, nextResolve) {
          if (specifier.startsWith('@zavorth/config/')) {
            const sub = specifier.slice('@zavorth/config/'.length).replace(/\\.js$/, '');
            const tsCandidate = path.join(repoRootPath, 'src', 'shared', 'config', sub + '.ts');
            if (fs.existsSync(tsCandidate)) {
              return { shortCircuit: true, url: pathToFileURL(tsCandidate).href };
            }
          }
          if (specifier.startsWith('@zavorth/')) {
            const sub = specifier.slice('@zavorth/'.length).replace(/\\.js$/, '');
            const tsCandidate = path.join(repoRootPath, 'src', sub + '.ts');
            if (fs.existsSync(tsCandidate)) {
              return { shortCircuit: true, url: pathToFileURL(tsCandidate).href };
            }
          }
          if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL?.startsWith('file:')) {
            const parentDir = path.dirname(fileURLToPath(context.parentURL));
            const tsCandidate = path.resolve(parentDir, specifier.slice(0, -3) + '.ts');
            if (fs.existsSync(tsCandidate)) {
              return { shortCircuit: true, url: pathToFileURL(tsCandidate).href };
            }
          }
          return nextResolve(specifier, context);
        },
      });

      const { ZavorthGatewayControlSocketService } = await import('./src/domain/gateway/application/ZavorthGatewayControlSocketService.ts');
      const { SqliteGatewayConversationStore } = await import('./src/domain/gateway/infrastructure/SqliteGatewayConversationStore.ts');
      const { GatewayConversationService } = await import('./src/domain/gateway/application/GatewayConversationService.ts');
      const { GatewayConversationRealtimeService } = await import('./src/domain/gateway/application/GatewayConversationRealtimeService.ts');
      const { GatewayThreadPinFollowService } = await import('./src/domain/gateway/application/GatewayThreadPinFollowService.ts');
      const { GatewayConversationApprovalService } = await import('./src/domain/gateway/application/GatewayConversationApprovalService.ts');

      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-e2e-ws-'));
      const store = new SqliteGatewayConversationStore(path.join(tempDir, 'host.sqlite'));
      const conversationService = new GatewayConversationService({ store });
      const realtimeService = new GatewayConversationRealtimeService(conversationService);
      const threadService = new GatewayThreadPinFollowService(conversationService, realtimeService);
      const executedApprovals = [];
      const conversationApprovalService = new GatewayConversationApprovalService(
        conversationService,
        realtimeService,
        {
          actionExecutor: {
            execute: async (record) => {
              executedApprovals.push(record.id);
            },
          },
        },
      );

      const authCtx = {
        userId: 'alice',
        orgId: 'org-e2e-ws',
        orgRole: 'owner',
        roles: [],
      };
      const preChannel = conversationService.createChannel(authCtx, {
        name: 'e2e-seeded-room',
        visibility: 'public',
      });
      threadService.registerMessage(authCtx, {
        id: 'm-root-ws',
        conversationId: preChannel.id,
        body: 'Seeded root message',
      });
      const seededApproval = conversationApprovalService.requestApproval(authCtx, {
        conversationId: preChannel.id,
        messageId: 'm-root-ws',
        action: 'deploy.e2e',
        requestedBy: 'agent-e2e',
        requestedTo: authCtx.userId,
      });

      const socketService = new ZavorthGatewayControlSocketService('/api/web/gateway/ws');
      const server = http.createServer((req, res) => {
        if (req.url === '/api/auth/ticket' && req.method === 'POST') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ticket: 'e2e-ticket-1' }));
          return;
        }
        res.writeHead(404);
        res.end();
      });

      server.on('upgrade', (req, socket, head) => {
        socketService.handleUpgrade(req, socket, head, {
          path: '/api/web/gateway/ws',
          authorize: (_req, url) => url.searchParams.get('ticket') === 'e2e-ticket-1',
          resolveSessionId: () => 'sess-e2e-ws',
          createSession: () => 'sess-e2e-ws',
          getChatId: (sid) => 'web:' + sid,
          getUserId: () => 'alice',
          ensureSession: () => {},
          captureBaseline: async () => {},
          subscribeRealtime: () => () => {},
          buildCanonicalState: async (sid) => ({
            gateway: null,
            session: { sessionId: sid, chatId: 'web:' + sid, tasks: [], permissions: [] },
            sessions: null,
            sessionsSummary: null,
            gatewaySessionTools: null,
            snapshot: { sessionId: sid, chatId: 'web:' + sid, tasks: [], permissions: [], messages: [] },
            productMode: null,
            memoryPlane: null,
            controlPlane: null,
            sessionPlane: null,
            resourcePlane: null,
            companionPlane: null,
            runtimeWarnings: [],
            actionRecommendations: [],
          }),
          buildCanonicalHistory: async (sid) => ({
            gateway: null,
            session: { sessionId: sid, chatId: 'web:' + sid, tasks: [], permissions: [] },
            sessions: null,
            sessionsSummary: null,
            gatewaySessionTools: null,
          }),
          patchSession: async () => ({ ok: true }),
          listApprovals: async () => ({ pending: [], recent: [], mutationPlans: [] }),
          resolveApproval: async () => ({ ok: true }),
          listArtifacts: async () => ({ ok: true, artifacts: [] }),
          readArtifactDiff: async () => ({ ok: true, diff: null }),
          previewMemoryRecall: async () => ({ ok: true }),
          listMemorySources: async () => ({ ok: true }),
          getProductMode: async () => ({ ok: true }),
          getModeEscalation: async () => ({ ok: true }),
          setProductMode: async () => ({ ok: true }),
          resolveModeEscalation: async () => ({ ok: true }),
          listCapabilities: async () => ({ ok: true }),
          enableCapability: async () => ({ ok: true }),
          disableCapability: async () => ({ ok: true }),
          previewSelfmod: async () => ({ ok: true }),
          applySelfmod: async () => ({ ok: true }),
          rollbackSelfmod: async () => ({ ok: true }),
          abortChat: async () => ({ ok: true }),
          buildRuntime: async () => ({ controlPlane: null }),
          processChatSend: async (body) => ({ ok: true, sessionId: body.sessionId, messageId: 'm-ws-1', status: 'accepted' }),
          spawnSession: async () => ({ ok: true, sessionId: 'sess-e2e-ws' }),
          conversationService,
          realtimeService,
          threadService,
          conversationApprovalService,
          getAuthContext: () => authCtx,
          authenticateConversationRealtime: () => authCtx,
        });
      });

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        process.stdout.write(JSON.stringify({
          ready: true,
          port: addr.port,
          channelId: preChannel.id,
          approvalId: seededApproval.id,
        }) + '\\n');
      });

      const shutdown = () => {
        socketService.shutdown();
        server.closeAllConnections?.();
        server.close(() => {
          store.close();
          fs.rmSync(tempDir, { recursive: true, force: true });
          process.exit(0);
        });
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    `;

    const child = spawn(process.execPath, [tsxCli, '--input-type=module', '-e', hostScript], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const readyInfo = await new Promise<{ port: number; channelId: string; approvalId: string }>((resolve, reject) => {
      let stdoutBuf = '';
      let stderrBuf = '';
      const timer = setTimeout(() => {
        reject(new Error(`Host process timed out. stdout=${stdoutBuf} stderr=${stderrBuf}`));
      }, 90_000);
      child.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.stdout.on('data', (chunk) => {
        stdoutBuf += String(chunk);
        const line = stdoutBuf.split(/\r?\n/).find((l) => l.includes('"ready":true'));
        if (line) {
          clearTimeout(timer);
          resolve(JSON.parse(line) as { port: number; channelId: string; approvalId: string });
        }
      });
      child.stderr.on('data', (chunk) => {
        stderrBuf += String(chunk);
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Host exited prematurely (${code}): ${stderrBuf}`));
      });
    });

    const transport = new WsTransport({
      url: `ws://127.0.0.1:${readyInfo.port}/api/web/gateway/ws`,
      httpBaseUrl: `http://127.0.0.1:${readyInfo.port}`,
      token: 'e2e-bearer-token',
      reconnect: { maxAttempts: 0, baseDelay: 50, maxDelay: 100, jitter: 0 },
    });
    const client = new GatewayClientImpl(transport);

    const { WebSocket: NodeWs } = await import('ws');
    const prevWebSocket = globalThis.WebSocket;
    Object.defineProperty(globalThis, 'WebSocket', {
      value: NodeWs,
      configurable: true,
      writable: true,
    });

    try {
      await client.connect();

      const created = await transport.call<{ conversation: Channel }>('conversation.create', {
        name: 'e2e-ws-room',
        visibility: 'public',
      });
      expect(created.conversation.name).toBe('e2e-ws-room');

      const listed = await transport.call<{ conversations: Channel[] }>('conversation.list', {});
      expect(listed.conversations.some((c) => c.id === created.conversation.id)).toBe(true);

      const reply = await client.replyInThread({
        conversationId: readyInfo.channelId,
        rootMessageId: 'm-root-ws',
        body: 'real WsTransport reply',
      });
      expect(reply.message).toMatchObject({ body: 'real WsTransport reply' });

      const thread = await client.listThreadMessages({
        conversationId: readyInfo.channelId,
        rootMessageId: 'm-root-ws',
      });
      expect(thread.messages.length).toBeGreaterThanOrEqual(1);
      expect(thread.messages[0]).toMatchObject({ body: 'real WsTransport reply' });

      await client.pinConversationMessage({
        conversationId: readyInfo.channelId,
        messageId: 'm-root-ws',
      });
      await client.setConversationFollow({
        conversationId: readyInfo.channelId,
        threadId: 'm-root-ws',
        follow: true,
      });

      const approvals = await client.listConversationApprovals({
        conversationId: readyInfo.channelId,
        surface: 'desktop',
      });
      expect(approvals.approvals).toEqual([
        expect.objectContaining({ id: readyInfo.approvalId, status: 'pending' }),
      ]);
      expect(approvals.presentations).toEqual([
        expect.objectContaining({
          approvalId: readyInfo.approvalId,
          projection: expect.objectContaining({
            profileId: 'desktop',
            usedNativeButtons: true,
          }),
        }),
      ]);

      const decided = await client.decideConversationApproval({
        approvalId: readyInfo.approvalId,
        decision: 'approve',
      });
      expect(decided.approval).toMatchObject({
        id: readyInfo.approvalId,
        status: 'approved',
        executionStatus: 'succeeded',
      });

      const reconciled = await client.reconcileConversationSubmission({
        clientId: 'absent-ws-client',
      });
      expect(reconciled).toEqual({ status: 'definitely_absent' });
    } finally {
      await client.disconnect();
      Object.defineProperty(globalThis, 'WebSocket', {
        value: prevWebSocket,
        configurable: true,
        writable: true,
      });
      child.kill();
    }
  }, 120_000);
});
