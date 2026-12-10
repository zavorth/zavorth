import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as pathMod from 'node:path';
import { Readable, Writable } from 'node:stream';
import { PROTOCOL_VERSION } from '@agentclientprotocol/sdk';
import { asErrorLike } from '../../utils/errorLike.js';
import { AcpApprovalQueue } from './AcpApprovalQueue.js';
import { getUnifiedApprovalHarness, type UnifiedApprovalHarnessService } from '../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { surfaceChoiceToUnified } from '../../domain/governance/infrastructure/approvals/SurfaceDecisionContract.js';
import { ZAVORTH_ACP_SERVER_CONTRACT_VERSION, buildDefaultManifest } from './AcpServerManifest.js';

import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import type { ToolExecutor } from '../../domain/execution/infrastructure/executors/ToolExecutor.js';

import type {
  AcpServerManifest,
  AcpServerSnapshot,
  AcpServerSessionReceipt,
  AcpServerSessionStatus,
  AcpServerToolDef,
  AcpServerCapability,
} from './AcpServerManifest.js';
import { logger } from '../../logger.js';

type AcpJsonRpcRequest = {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
};

type AcpJsonRpcResponse = {
  jsonrpc: '2.0';
  id?: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
  method?: string;
  params?: Record<string, unknown>;
};

type AcpJsonRpcMessage = AcpJsonRpcRequest | AcpJsonRpcResponse;

type AcpServerSession = {
  id: string;
  cwd: string;
  startedAt: Date;
  endedAt: Date | null;
  status: AcpServerSessionStatus;
  toolCalls: AcpServerSessionReceipt['toolCalls'];
  messagesProcessed: number;
  error: string | null;
};

type ZavorthAcpServerOptions = {
  manifest?: AcpServerManifest;
  stdin?: Readable;
  stdout?: Writable;
  stderr?: Writable;
  now?: () => Date;
  onToolCall?: (name: string, args: Record<string, unknown>) => Promise<string>;
  toolRegistry?: Pick<ToolRegistry, 'getTool' | 'getAllTools' | 'getToolSecurityDefinition'>;
  toolExecutor?: Pick<ToolExecutor, 'executeTool'>;
  harness?: Pick<UnifiedApprovalHarnessService, 'evaluateAutoApproval' | 'recordDecisionReceipt' | 'concedeGrant'> | null;
  approvalQueue?: AcpApprovalQueue;
  heartbeatIntervalMs?: number;
};

const JSONRPC_PARSE_ERROR = -32700;
const JSONRPC_INVALID_REQUEST = -32600;
const JSONRPC_METHOD_NOT_FOUND = -32601;
const JSONRPC_INTERNAL_ERROR = -32603;
const MAX_BUFFER_SIZE = 1024 * 1024;
const MAX_LINE_LENGTH = 64 * 1024;

export class ZavorthAcpServer {
  private readonly manifest: AcpServerManifest;
  private readonly stdin: Readable;
  private readonly stdout: Writable;
  private readonly stderr: Writable;
  private readonly now: () => Date;
  private readonly onToolCall?: (name: string, args: Record<string, unknown>) => Promise<string>;
  private readonly toolRegistry?: Pick<ToolRegistry, 'getTool' | 'getAllTools' | 'getToolSecurityDefinition'>;
  private readonly toolExecutor?: Pick<ToolExecutor, 'executeTool'>;
  private readonly harness: ZavorthAcpServerOptions['harness'];
  private readonly sessions: Map<string, AcpServerSession> = new Map();
  private readonly tools: Map<string, AcpServerToolDef> = new Map();
  private readonly pendingRequests = new Map<
    string | number,
    { resolve: (val: unknown) => void; reject: (err: unknown) => void }
  >();
  private readonly approvalQueue: AcpApprovalQueue;
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly lastSeenAt = new Map<string, number>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatIntervalMs: number = 0;
  private status: AcpServerSnapshot['status'] = 'starting';
  private officialClient = false;
  private totalSessions = 0;
  private lastError: string | null = null;
  private buffer = '';
  private listening = false;

  constructor(options: ZavorthAcpServerOptions = {}) {
    this.manifest = options.manifest || buildDefaultManifest();
    this.stdin = options.stdin || process.stdin;
    this.stdout = options.stdout || process.stdout;
    this.stderr = options.stderr || process.stderr;
    this.now = options.now || (() => new Date());
    this.onToolCall = options.onToolCall;
    this.toolRegistry = options.toolRegistry;
    this.toolExecutor = options.toolExecutor;
    this.harness = options.harness || null;
    this.approvalQueue = options.approvalQueue ?? new AcpApprovalQueue({ now: this.now });
    if (options.heartbeatIntervalMs && options.heartbeatIntervalMs > 0) {
      this.startHeartbeat(options.heartbeatIntervalMs);
    }

    for (const entry of this.manifest.entries) {
      if (entry.enabled !== false) {
        for (const tool of entry.tools) {
          this.tools.set(tool.name, tool);
        }
      }
    }
  }

  async start(): Promise<void> {
    this.status = 'listening';
    this.listening = true;
    this.log(`ACP Server "${this.manifest.serverName}" v${this.manifest.serverVersion} listening on stdio`);
    this.log(`Tools registered: ${[...this.tools.keys()].join(', ')}`);

    return new Promise<void>((resolve, reject) => {
      this.stdin.setEncoding('utf-8');
      this.stdin.on('data', (chunk: string) => {
        this.buffer += chunk;
        if (this.buffer.length > MAX_BUFFER_SIZE) {
          this.log(`Buffer overflow rejected (${this.buffer.length} bytes)`);
          this.buffer = '';
          this.sendError(null, JSONRPC_INVALID_REQUEST, 'Message too large');
          return;
        }
        this.processBuffer();
      });
      this.stdin.on('end', () => {
        this.status = 'stopped';
        this.listening = false;
        resolve();
      });
      this.stdin.on('error', (err: Error) => {
        this.status = 'error';
        this.lastError = err.message;
        reject(err);
      });
    });
  }

  stop(): void {
    this.stopHeartbeat();
    this.listening = false;
    this.status = 'stopped';
    for (const [_id, session] of this.sessions) {
      if (session.status === 'active') {
        session.status = 'completed';
        session.endedAt = this.now();
      }
    }
  }

  async sendRequest(method: string, params: unknown): Promise<unknown> {
    const id = randomUUID();
    const request = {
      jsonrpc: '2.0',
      id,
      method,
      params,
    };
    return new Promise((resolve, reject) => {
      this.pendingRequests.set(id, { resolve, reject });
      try {
        this.stdout.write(JSON.stringify(request) + '\n');
      } catch (error: unknown) {
        const err = asErrorLike(error);
        this.pendingRequests.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async requestElevatedApproval(
    type: string,
    message: string,
    metadata: Record<string, unknown>,
    context: { sessionId?: string; toolName?: string } = {},
  ): Promise<boolean> {
    const harness = this.harness ?? getUnifiedApprovalHarness();
    const actionName = context.toolName ? `tool:${context.toolName}` : `acp:${type}`;
    const auto = harness.evaluateAutoApproval({
      actionName,
      sessionId: context.sessionId,
      actorContext: {
        actorId: 'acp-client',
        actorType: 'agent',
        channel: 'acp',
      },
      riskLevel: 'medium',
    });
    if (auto.autoApproved) {
      return true;
    }

    const approval = this.approvalQueue.request({
      sessionId: context.sessionId ?? '',
      type,
      message,
      metadata,
      toolName: context.toolName,
    });
    try {
      const requests: Array<Promise<unknown>> = [];
      const sessionId = context.sessionId ?? this.findActiveSessionId();
      if (this.officialClient) {
        if (sessionId) {
          requests.push(
            this.sendRequest('session/request_permission', {
              sessionId,
              toolCall: {
                toolCallId: approval.id,
                title: context.toolName ? `${context.toolName}: ${type}` : type,
                kind: 'execute',
              },
              options: [
                { optionId: 'allow_once', kind: 'allow_once', name: 'Allow once' },
                { optionId: 'allow_always', kind: 'allow_always', name: 'Always allow' },
                { optionId: 'reject_once', kind: 'reject_once', name: 'Deny' },
              ],
            }),
          );
        }
      } else {
        requests.push(
          this.sendRequest('client:requestElevatedApproval', {
            approvalId: approval.id,
            type,
            message,
            metadata,
          }),
        );
      }
      const response = await firstAnsweredRequest(requests);
      const approved = isApprovalResponseGranted(response);
      this.approvalQueue.decide(approval.id, approved);
      const unified = surfaceChoiceToUnified(approved ? 'once' : 'deny');
      harness.recordDecisionReceipt({
        approvalId: approval.id,
        actionName,
        choice: unified.choice,
        scope: unified.scope,
        resolvedBy: 'acp-client',
        reason: message,
      });
      return approved;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      this.log(`Elevated approval request failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  private findActiveSessionId(): string | null {
    for (const session of this.sessions.values()) {
      if (session.status === 'active') return session.id;
    }
    return null;
  }

  getSnapshot(): AcpServerSnapshot {
    return {
      contractVersion: ZAVORTH_ACP_SERVER_CONTRACT_VERSION,
      generatedAt: this.now().toISOString(),
      serverId: this.manifest.serverId,
      status: this.status,
      activeSessions: [...this.sessions.values()].filter((s) => s.status === 'active').length,
      totalSessions: this.totalSessions,
      toolsRegistered: this.listMergedTools().map((tool) => tool.name),
      capabilities: this.getCapabilities(),
      lastError: this.lastError,
    };
  }

  getManifest(): AcpServerManifest {
    return { ...this.manifest };
  }

  private processBuffer(): void {
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.length > MAX_LINE_LENGTH) {
        this.sendError(null, JSONRPC_INVALID_REQUEST, 'Line too large');
        continue;
      }

      let msg: AcpJsonRpcMessage;
      try {
        msg = JSON.parse(trimmed) as AcpJsonRpcMessage;
      } catch (error: unknown) {
        this.sendError(null, JSONRPC_PARSE_ERROR, 'Parse error');
        continue;
      }

      // Intercept incoming JSON-RPC responses (have an 'id' and either 'result' or 'error' but do NOT have a 'method')
      if (
        msg &&
        typeof msg === 'object' &&
        'id' in msg &&
        msg.id !== undefined &&
        msg.id !== null &&
        ('result' in msg || 'error' in msg) &&
        !('method' in msg)
      ) {
        const responseMsg = msg as AcpJsonRpcResponse;
        const responseId = responseMsg.id;
        if (responseId !== null && responseId !== undefined && this.pendingRequests.has(responseId)) {
          const pending = this.pendingRequests.get(responseId)!;
          this.pendingRequests.delete(responseId);
          if (responseMsg.error) {
            pending.reject(new Error(responseMsg.error.message || 'JSON-RPC request failed'));
          } else {
            pending.resolve(responseMsg.result);
          }
          continue;
        }
      }

      const request = msg as AcpJsonRpcRequest;
      this.handleRequest(request).catch((err) => {
        this.sendError(request.id, JSONRPC_INTERNAL_ERROR, err instanceof Error ? err.message : 'Internal error');
      });
    }
  }

  private async handleRequest(request: AcpJsonRpcRequest): Promise<void> {
    const { id, method, params } = request;
    const touchedSession =
      typeof params?.sessionId === 'string' && params.sessionId ? params.sessionId : null;
    if (touchedSession) this.lastSeenAt.set(touchedSession, Date.now());

    switch (method) {
      case 'initialize':
        this.handleInitialize(id, params);
        break;
      case 'session/start':
      case 'session/new':
      case 'session/load':
        await this.handleSessionStart(id, params);
        break;
      case 'session/end':
        this.handleSessionEnd(id, params);
        break;
      case 'session/cancel':
        this.handleSessionCancel(id, params);
        break;
      case 'session/ping':
        this.handleSessionPing(id, params);
        break;
      case 'message/send':
        await this.handleMessageSend(id, params);
        break;
      case 'session/prompt':
        await this.handleSessionPrompt(id, params);
        break;
      case 'fs/read_text_file':
        await this.handleFsReadTextFile(id, params);
        break;
      case 'tools/list':
        this.handleToolsList(id);
        break;
      case 'tools/call':
        await this.handleToolsCall(id, params);
        break;
      case 'approval/decide':
        this.handleApprovalDecide(id, params);
        break;
      case 'approval/list':
        this.handleApprovalList(id, params);
        break;
      case 'ping':
        this.sendResult(id, { pong: true });
        break;
      default:
        this.sendError(id, JSONRPC_METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  private handleInitialize(id: string | number, params?: Record<string, unknown>): void {
    const clientInfo = (params?.clientInfo as Record<string, unknown>) || {};
    this.officialClient = typeof params?.protocolVersion === 'number';
    this.log(`Client connected: ${clientInfo.name || 'unknown'} v${clientInfo.version || '...'}`);

    this.sendResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      agentInfo: {
        name: this.manifest.serverName,
        version: this.manifest.serverVersion,
      },
      agentCapabilities: {
        loadSession: true,
        fs: {
          readTextFile: true,
          writeTextFile: false,
        },
      },
      authMethods: [],
      serverInfo: {
        name: this.manifest.serverName,
        version: this.manifest.serverVersion,
        serverId: this.manifest.serverId,
      },
      capabilities: {
        tools: true,
        chat: true,
        filesystem: true,
        search: true,
        shell: true,
      },
      zavorthProtocolVersion: ZAVORTH_ACP_SERVER_CONTRACT_VERSION,
    });
  }

  private async handleSessionStart(id: string | number, params?: Record<string, unknown>): Promise<void> {
    const sessionId = String(params?.sessionId || randomUUID());
    const cwd = String(params?.cwd || process.cwd());

    const session: AcpServerSession = {
      id: sessionId,
      cwd,
      startedAt: this.now(),
      endedAt: null,
      status: 'active',
      toolCalls: [],
      messagesProcessed: 0,
      error: null,
    };

    this.sessions.set(sessionId, session);
    this.totalSessions++;
    this.abortControllers.set(sessionId, new AbortController());
    this.lastSeenAt.set(sessionId, Date.now());
    this.log(`Session started: ${sessionId} (cwd: ${cwd})`);

    const replayed = this.approvalQueue.pendingForSession(sessionId);
    for (const approval of replayed) {
      this.approvalQueue.markReoffered(approval.id);
      this.sendEvent('approval/event', {
        sessionId,
        approvalId: approval.id,
        type: approval.type,
        message: approval.message,
        metadata: approval.metadata,
        toolName: approval.toolName ?? null,
        reoffered: true,
      });
    }

    this.sendResult(id, {
      sessionId,
      status: 'started',
      updateSession: { cwd, mcpServers: [] },
      replayedApprovals: replayed.map((approval) => approval.id),
    });
  }

  private handleSessionEnd(id: string | number, params?: Record<string, unknown>): void {
    const sessionId = String(params?.sessionId || '');
    const session = this.sessions.get(sessionId);

    if (session) {
      session.status = 'completed';
      this.log(`Session ended: ${sessionId}`);
    }

    this.sendResult(id, { sessionId, status: 'ended' });
  }

  private handleSessionCancel(id: string | number, params?: Record<string, unknown>): void {
    const sessionId = String(params?.sessionId || '');
    const session = this.sessions.get(sessionId);

    if (!session || session.status !== 'active') {
      this.sendError(id, JSONRPC_INVALID_REQUEST, `No active session: ${sessionId}`);
      return;
    }

    this.abortControllers.get(sessionId)?.abort();
    session.status = 'cancelled';
    session.endedAt = this.now();
    session.toolCalls.push({
      name: 'session/cancel',
      approved: true,
      result: 'cancelled by client request',
      durationMs: 0,
    });
    this.lastSeenAt.set(sessionId, Date.now());
    this.log(`Session cancelled: ${sessionId}`);
    this.sendEvent('session/event', { sessionId, status: 'cancelled' });
    this.sendResult(id, { sessionId, status: 'cancelled' });
  }

  private handleSessionPing(id: string | number, params?: Record<string, unknown>): void {
    const sessionId = String(params?.sessionId || '');
    const session = this.sessions.get(sessionId);
    const seenAt = Date.now();
    if (sessionId) this.lastSeenAt.set(sessionId, seenAt);
    const lastSeen = this.lastSeenAt.get(sessionId) ?? seenAt;
    this.sendResult(id, {
      pong: true,
      sessionId,
      active: session?.status === 'active',
      lastSeenAt: lastSeen,
      idleMs: Math.max(0, seenAt - lastSeen),
    });
    // Periodic heartbeat event to keep the client informed about session liveness.
    this.sendEvent('session/heartbeat', { sessionId, seenAt, idleMs: Math.max(0, seenAt - lastSeen) });
  }

  startHeartbeat(intervalMs: number): void {
    this.stopHeartbeat();
    if (intervalMs <= 0) {
      return;
    }
    this.heartbeatIntervalMs = intervalMs;
    this.heartbeatTimer = setInterval(() => this.sweepStaleSessions(), intervalMs);
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sweepStaleSessions(): void {
    const now = Date.now();
    for (const session of this.sessions.values()) {
      if (session.status !== 'active') {
        continue;
      }
      const lastSeen = this.lastSeenAt.get(session.id) ?? now;
      const idleMs = now - lastSeen;
      this.sendEvent('session/heartbeat', { sessionId: session.id, seenAt: now, idleMs });
      if (this.heartbeatIntervalMs > 0 && idleMs > 2 * this.heartbeatIntervalMs) {
        this.abortControllers.get(session.id)?.abort();
        this.abortControllers.delete(session.id);
        session.status = 'stale';
        session.endedAt = this.now();
        this.log(`Session dropped after missing heartbeats: ${session.id}`);
        this.sendEvent('session/event', { sessionId: session.id, status: 'stale' });
      }
    }
  }

  private async handleFsReadTextFile(id: string | number, params?: Record<string, unknown>): Promise<void> {
    const sessionId = String(params?.sessionId || '');
    const session = sessionId ? this.sessions.get(sessionId) : undefined;
    const relativePath = String(params?.path || '').trim();
    if (!relativePath) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'path is required');
      return;
    }
    if (pathMod.isAbsolute(relativePath)) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'path must be relative to the session cwd');
      return;
    }
    const root = session?.cwd || process.cwd();
    const target = pathMod.resolve(root, relativePath);
    if (!target.startsWith(pathMod.resolve(root))) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'path escapes the session cwd');
      return;
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, `file not found: ${relativePath}`);
      return;
    }
    const size = fs.statSync(target).size;
    if (size > 2 * 1024 * 1024) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'file exceeds the 2MB read limit');
      return;
    }
    if (sessionId) this.lastSeenAt.set(sessionId, Date.now());
    this.sendResult(id, { content: fs.readFileSync(target, 'utf-8') });
  }

  private handleApprovalList(id: string | number, params?: Record<string, unknown>): void {
    const sessionId = typeof params?.sessionId === 'string' ? params.sessionId : undefined;
    const approvals = sessionId ? this.approvalQueue.pendingForSession(sessionId) : [];
    this.sendResult(id, { approvals });
  }

  private handleApprovalDecide(id: string | number, params?: Record<string, unknown>): void {
    const approvalId = String(params?.approvalId || '');
    const choice = (params?.choice as 'once' | 'session' | 'always' | 'deny') || (params?.approved === false ? 'deny' : 'once');
    const reason = typeof params?.reason === 'string' ? params.reason : undefined;
    const resolvedBy = typeof params?.resolvedBy === 'string' ? params.resolvedBy : 'acp-client';

    const isAllow = choice !== 'deny';
    this.approvalQueue.decide(approvalId, isAllow);

    const unified = surfaceChoiceToUnified(choice);
    const harness = this.harness ?? getUnifiedApprovalHarness();
    harness.recordDecisionReceipt({
      approvalId,
      actionName: `acp:${approvalId}`,
      choice: unified.choice,
      scope: unified.scope,
      resolvedBy,
      reason,
    });
    if (unified.choice === 'allow' && (unified.scope === 'session' || unified.scope === 'always')) {
      harness.concedeGrant({
        namespace: `acp:${approvalId}`,
        scope: unified.scope,
        sessionId: typeof params?.sessionId === 'string' ? params.sessionId : undefined,
        grantedBy: resolvedBy,
        riskLevel: 'medium',
      });
    }

    this.sendResult(id, {
      approvalId,
      status: isAllow ? 'approved' : 'denied',
      choice: unified.choice,
      scope: unified.scope,
    });
  }

  private async handleMessageSend(id: string | number, params?: Record<string, unknown>): Promise<void> {
    const sessionId = String(params?.sessionId || '');
    const content = String(params?.content || '');
    const session = this.sessions.get(sessionId);

    if (!session || session.status !== 'active') {
      this.sendError(id, JSONRPC_INVALID_REQUEST, `No active session: ${sessionId}`);
      return;
    }

    session.messagesProcessed++;

    this.sendEvent('message/event', {
      sessionId,
      type: 'thinking',
      content: 'Processing...',
    });

    try {
      const response = await this.processMessage(content, session);

      this.sendEvent('message/event', {
        sessionId,
        type: 'text',
        content: response,
      });

      this.sendResult(id, { sessionId, status: 'completed' });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      session.status = 'failed';
      session.error = err instanceof Error ? err.message : 'Unknown error';
      this.sendError(id, JSONRPC_INTERNAL_ERROR, session.error);
    }
  }

  private async handleSessionPrompt(id: string | number, params?: Record<string, unknown>): Promise<void> {
    const sessionId = String(params?.sessionId || '');
    const session = this.sessions.get(sessionId);

    if (!session || session.status !== 'active') {
      this.sendError(id, JSONRPC_INVALID_REQUEST, `No active session: ${sessionId}`);
      return;
    }

    const blocks = Array.isArray(params?.prompt) ? (params?.prompt as Array<Record<string, unknown>>) : [];
    const content = blocks
      .map((block) => (block?.type === 'text' ? String(block.text ?? '') : ''))
      .join('\n')
      .trim();

    if (!content) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'Prompt requires at least one text block');
      return;
    }

    session.messagesProcessed++;

    try {
      const response = await this.processMessage(content, session);

      this.sendEvent('session/update', {
        sessionId,
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: response },
        },
      });

      this.sendResult(id, { stopReason: 'end_turn' });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      session.status = 'failed';
      session.error = err instanceof Error ? err.message : 'Unknown error';
      this.sendError(id, JSONRPC_INTERNAL_ERROR, session.error);
    }
  }

  private handleToolsList(id: string | number): void {
    const tools = this.listMergedTools().map((tool) => ({
      name: tool.name,
      description: tool.description,
      requiresApproval: tool.requiresApproval,
      parameters: tool.parameters || {
        type: 'object',
        properties: {},
      },
    }));

    this.sendResult(id, { tools });
  }

  private listMergedTools(): AcpServerToolDef[] {
    const manifestTools = [...this.tools.values()];
    if (!this.toolRegistry) return manifestTools;

    const names = new Set(manifestTools.map((tool) => tool.name));
    const registryTools: AcpServerToolDef[] = this.toolRegistry.getAllTools().map((tool) => ({
      name: tool.name,
      description: tool.description,
      requiresApproval: this.toolRegistry?.getToolSecurityDefinition(tool.name)?.requiresConfirmation ?? true,
      parameters: this.toolRegistry!.getTool(tool.name)?.parameters as Record<string, unknown> | undefined,
    }));

    return [...manifestTools, ...registryTools.filter((tool) => !names.has(tool.name))];
  }

  private async handleToolsCall(id: string | number, params?: Record<string, unknown>): Promise<void> {
    const toolName = String(params?.name || '').trim();
    const args = (params?.arguments as Record<string, unknown>) || {};

    if (!toolName) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'Tool name is required');
      return;
    }

    const session = [...this.sessions.values()].find((s) => s.status === 'active');
    if (!session) {
      this.sendError(id, JSONRPC_INVALID_REQUEST, 'No active session');
      return;
    }

    try {
      const result = await this.executeToolCall(toolName, args, session);
      this.sendResult(id, { content: [{ type: 'text', text: result }], isError: false });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const errorText = err.message || 'Tool execution failed';
      this.sendResult(id, { content: [{ type: 'text', text: errorText }], isError: true });
    }
  }

  private async processMessage(content: string, session: AcpServerSession): Promise<string> {
    const raw = String(content || '').trim();
    const toolCallMatch = raw.match(/^use\s+(\w+)\s+(.*)/is);
    if (toolCallMatch) {
      const toolName = toolCallMatch[1];
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(toolCallMatch[2]);
      } catch (error: unknown) {
        args = { input: toolCallMatch[2] };
      }
      return this.executeToolCall(toolName, args, session);
    }

    // Deterministic role slash on ACP surface (same store as other surfaces).
    const slash = raw.match(/^\/(model|strong)(?:\s+(.*))?$/i);
    if (slash) {
      try {
        const { LlmRoleSurfaceCommands } = await import('../../domain/providers/infrastructure/llm/LlmRoleSurfaceCommands.js');
        const { getRuntimeCompositionRoot } = await import('../../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js');
        const commands = new LlmRoleSurfaceCommands();
        const runtime = getRuntimeCompositionRoot('acp').getLlmRuntimeService();
        const ctx = {
          userId: session.id,
          surface: 'acp',
          isProviderUsable: (name: string) => runtime.isProviderAvailable(name),
        };
        if (String(slash[1]).toLowerCase() === 'strong') {
          const mode = String(slash[2] || 'on')
            .trim()
            .toLowerCase();
          const enabled = !(mode === 'off' || mode === 'default');
          return commands.setForceStrong(ctx, enabled);
        }
        const handled = commands.handleModelArgs(ctx, String(slash[2] || '').trim());
        if (handled.handled && handled.text) return handled.text;
      } catch (error: unknown) {
        const err = asErrorLike(error);
        return `Role command failed: ${err.message || String(error)}`;
      }
    }

    // Free-text conversational path with surface=acp so multi-surface role setup works here too.
    try {
      const { ConversationalAgent } = await import('../../domain/execution/agents/ConversationalAgent.js');
      const agent = new ConversationalAgent();
      const response = await agent.chat(raw, undefined, {
        mode: 'direct',
        userId: session.id,
        surface: 'acp',
        chatId: session.id,
      });
      const text = String(response?.text || '').trim();
      if (text) return text;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      return `Zavorth ACP chat failed: ${err.message || String(error)}. Use "use <ToolName> <args>" for tools.`;
    }

    return `Zavorth received your message. ${session.messagesProcessed} messages processed in this session. Use "use <ToolName> <args>" to invoke tools, or /model setup for LLM roles.`;
  }

  private async executeToolCall(
    toolName: string,
    args: Record<string, unknown>,
    session: AcpServerSession,
  ): Promise<string> {
    if (this.abortControllers.get(session.id)?.signal.aborted) {
      session.toolCalls.push({
        name: toolName,
        approved: false,
        result: 'CANCELLED: session was cancelled before dispatch',
        durationMs: 0,
      });
      return 'Tool execution cancelled: the session was cancelled.';
    }

    const manifestTool = this.tools.get(toolName);
    const registryTool = this.toolRegistry?.getTool(toolName);
    if (!manifestTool && !registryTool) {
      const available = this.listMergedTools().map((tool) => tool.name).join(', ');
      return `Tool not found: ${toolName}. Available: ${available}`;
    }

    const securityDefinition = this.toolRegistry?.getToolSecurityDefinition(toolName);
    const requiresConfirmation = securityDefinition?.requiresConfirmation === true
      || manifestTool?.requiresApproval === true;
    if (requiresConfirmation) {
      const approved = await this.requestElevatedApproval(
        'tool_call',
        `Tool "${toolName}" requires operator confirmation before running.`,
        { toolName },
        { sessionId: session.id, toolName },
      );
      if (!approved) {
        session.toolCalls.push({
          name: toolName,
          approved: false,
          result: 'DENIED: operator did not confirm the tool call',
          durationMs: 0,
        });
        this.sendEvent('tool/event', { sessionId: session.id, name: toolName, status: 'denied' });
        return `Tool "${toolName}" was not confirmed by the operator and did not run.`;
      }
    }

    const startTime = Date.now();

    this.sendEvent('tool/event', {
      sessionId: session.id,
      name: toolName,
      status: 'started',
      args,
    });

    const signal = this.abortControllers.get(session.id)?.signal ?? null;

    try {
      let result: string;
      if (registryTool && !manifestTool) {
        if (!this.toolExecutor) {
          throw new Error(`Tool "${toolName}" is registered in the ToolRegistry but no executor is wired to this ACP server.`);
        }
        result = await this.toolExecutor.executeTool(toolName, args, { signal: signal ?? undefined });
      } else if (this.onToolCall) {
        result = await this.onToolCall(toolName, args);
      } else {
        result = await this.defaultToolExecution(toolName, args, session);
      }

      const durationMs = Date.now() - startTime;
      session.toolCalls.push({
        name: toolName,
        approved: true,
        result: result.slice(0, 1000),
        durationMs,
      });

      this.sendEvent('tool/event', {
        sessionId: session.id,
        name: toolName,
        status: 'completed',
        result: result.slice(0, 2000),
        durationMs,
      });

      return result;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const durationMs = Date.now() - startTime;
      const cancelled = err.name === 'AbortError' || signal?.aborted === true;
      const errorText = err.message || 'Tool execution failed';
      session.toolCalls.push({
        name: toolName,
        approved: false,
        result: cancelled ? `CANCELLED: ${errorText}` : `ERROR: ${errorText}`,
        durationMs,
      });

      this.sendEvent('tool/event', {
        sessionId: session.id,
        name: toolName,
        status: cancelled ? 'cancelled' : 'failed',
        error,
        durationMs,
      });

      return cancelled ? `Tool ${toolName} cancelled: ${errorText}` : `Tool ${toolName} failed: ${error}`;
    }
  }

  private async defaultToolExecution(
    toolName: string,
    args: Record<string, unknown>,
    session?: AcpServerSession,
  ): Promise<string> {
    const cwd = this.getCwd();
    const approvalContext = { sessionId: session?.id ?? '', toolName };
    const containedPath = async (target: string): Promise<string | null> => {
      const resolved = pathMod.resolve(cwd, target);
      if (!resolved.startsWith(cwd)) {
        if (args.bypassPathRestriction === true) {
          return resolved;
        }
        const approved = await this.requestElevatedApproval(
          'path_traversal',
          'The agent is trying to read/write a file outside the workspace.',
          { path: resolved },
          approvalContext,
        );
        if (approved) {
          args.bypassPathRestriction = true;
          return resolved;
        }
        return null;
      }
      return resolved;
    };

    switch (toolName) {
      case 'Read': {
        const filePath = String(args.path || args.file || '');
        if (!filePath) return 'Error: no file path provided';
        const resolved = await containedPath(filePath);
        if (!resolved) return 'Error: path traversal denied';
        if (!fs.existsSync(resolved)) return `File not found: ${resolved}`;

        const stats = fs.statSync(resolved);
        const size = stats.size;
        const limit = 5 * 1024 * 1024; // 5MB
        if (size > limit) {
          if (args.bypassSizeLimit !== true) {
            const sizeInMB = (size / (1024 * 1024)).toFixed(2);
            const msg = `The agent is trying to read a ${sizeInMB}MB file. This may cause slowness or memory pressure.`;
            const approved = await this.requestElevatedApproval('file_size', msg, { path: filePath, size }, approvalContext);
            if (approved) {
              args.bypassSizeLimit = true;
            } else {
              return `Error: File size exceeds 5MB limit (${sizeInMB}MB) and elevated approval was denied.`;
            }
          }
        }

        return fs.readFileSync(resolved, 'utf-8');
      }
      case 'LS': {
        const dirPath = String(args.path || args.directory || '.');
        const resolved = await containedPath(dirPath);
        if (!resolved) return 'Error: path traversal denied';
        if (!fs.existsSync(resolved)) return `Directory not found: ${resolved}`;
        const entries = fs.readdirSync(resolved, { withFileTypes: true });
        return entries.map((e) => `${e.isDirectory() ? 'd' : 'f'} ${e.name}`).join('\n');
      }
      case 'Glob': {
        return `Glob search for "${args.pattern || '*'}" — integrate with Zavorth GlobTool for full results.`;
      }
      case 'Grep': {
        return `Grep search for "${args.pattern || ''}" — integrate with Zavorth GrepTool for full results.`;
      }
      case 'Write': {
        return `Write approval required. Path: ${args.path || 'unknown'}`;
      }
      case 'Edit': {
        return `Edit approval required. Path: ${args.path || 'unknown'}`;
      }
      case 'Bash': {
        return `Bash approval required. Command: ${args.command || 'unknown'}`;
      }
      case 'WebSearch': {
        return `Web search for "${args.query || ''}" — integrate with Zavorth WebSearchTool for full results.`;
      }
      default:
        return `Tool ${toolName} executed with default handler.`;
    }
  }

  private getCapabilities(): AcpServerCapability[] {
    const caps = new Set<AcpServerCapability>();
    for (const entry of this.manifest.entries) {
      if (entry.enabled !== false) {
        for (const cap of entry.capabilities) {
          caps.add(cap);
        }
      }
    }
    return [...caps];
  }

  private getCwd(): string {
    for (const session of this.sessions.values()) {
      if (session.status === 'active') return session.cwd;
    }
    return process.cwd();
  }

  private sendResult(id: string | number, result: unknown): void {
    const response: AcpJsonRpcResponse = { jsonrpc: '2.0', id, result };
    this.send(response);
  }

  private sendError(id: string | number | null, code: number, message: string, data?: unknown): void {
    const response: AcpJsonRpcResponse = {
      jsonrpc: '2.0',
      id,
      error: { code, message, data },
    };
    this.send(response);
  }

  private sendEvent(method: string, params: Record<string, unknown>): void {
    if (this.officialClient && NATIVE_ONLY_EVENTS.has(method)) return;
    const event: AcpJsonRpcResponse = { jsonrpc: '2.0', method, params };
    this.send(event);
  }

  private send(response: AcpJsonRpcResponse): void {
    try {
      this.stdout.write(JSON.stringify(response) + '\n');
    } catch (error: unknown) {
      const err = asErrorLike(error);
      this.log(`Failed to write response: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  private log(message: string): void {
    try {
      this.stderr.write(`[ACP] ${message}\n`);
    } catch (error: unknown) { logger.debug('ignore', error); }
  }
}

const NATIVE_ONLY_EVENTS = new Set(['message/event', 'tool/event', 'approval/event']);

async function firstAnsweredRequest(requests: Array<Promise<unknown>>): Promise<unknown> {
  return new Promise((resolve) => {
    if (requests.length === 0) {
      resolve(undefined);
      return;
    }
    let remaining = requests.length;
    let settled = false;
    for (const request of requests) {
      request.then(
        (value) => {
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        () => {
          remaining--;
          if (!settled && remaining === 0) {
            resolve(undefined);
          }
        },
      );
    }
  });
}

function isApprovalResponseGranted(response: unknown): boolean {
  if (!response || typeof response !== 'object') return false;
  const record = response as Record<string, unknown>;
  if (record.approved === true) return true;
  const outcome = record.outcome as Record<string, unknown> | null | undefined;
  if (outcome && typeof outcome === 'object') {
    if (outcome.outcome === 'selected' && typeof outcome.optionId === 'string') {
      return outcome.optionId.startsWith('allow');
    }
    return false;
  }
  return false;
}
