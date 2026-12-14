import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';
import { randomUUID } from 'node:crypto';
import { estimateScheduleCost } from '../../../../execution/application/services/scheduler/ScheduleCostEstimator.js';
import {
  compileHtmlToSlideDeck,
  compileMarkdownToSlideDeck,
  evaluateSlideLayoutSelfCheck,
  exportSlideDeckToPrintHtml,
  exportSlidePageToPptxXml,
  type SlideDeck,
} from '../../../../studio/application/SlideDeckCompilerService.js';
import { evaluateRealDashboardWidget } from '../../../../execution/application/services/scheduler/DashboardTelemetryEvaluator.js';
import { OutOfBandLinkService } from '../../../../security/OutOfBandLinkService.js';
import { z } from 'zod';

const sharedOutOfBandLinks = new OutOfBandLinkService();
import { defaultChannelGatewayRegistry } from '../../../../channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { UnifiedSystemDoctorService } from '../../../../../application/services/UnifiedSystemDoctorService.js';
import { ZavorthResilientUpdateSupervisor } from '../../../../../shared/runtime/updater/ZavorthResilientUpdateSupervisor.js';
import {
  SessionQueryService,
  type QueryableSessionRecord,
} from '../../../../execution/application/SessionQueryService.js';
import {
  ZavorthIdProtocolService,
  type ZavorthSignedInvite,
} from '../../../../security/application/ZavorthIdProtocolService.js';
import { LocalProxyCaptureService } from '../../../../observability/application/LocalProxyCaptureService.js';
import { MemoryDreamService } from '../../../../memory/application/dreaming/MemoryDreamService.js';
import type {
  ZavorthLearningMemoryEntry,
  ZavorthLearningMemoryReceipt,
} from '../../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import {
  GatewayRoomFederationService,
  type FederatedPeerGrant,
} from '../../../../gateway/application/GatewayRoomFederationService.js';
import { RoomCollaborationService } from '../../../../gateway/application/RoomCollaborationService.js';
import {
  AgentCloudTransferService,
  buildResumableTransferChunks,
  type AgentHomeSnapshot,
} from '../../../../workspace/application/AgentCloudTransferService.js';
import {
  evaluatePluginCompatibility,
  PluginConfigSchemaService,
} from '../../../../ecosystem/plugins/PluginConfigSchemaService.js';
import { AgentProfilesAndCliService } from '../../../../ecosystem/AgentProfilesAndCliService.js';
import { getSharedPrismRuntimeGovernance } from '../../../../prism/application/PrismRuntimeGovernanceService.js';
import { FollowUpSuggestionService } from '../../../../execution/application/services/FollowUpSuggestionService.js';
import { PluggablePaymentRailRegistry } from '../../../../value-hub/application/PluggablePaymentRailRegistry.js';
import type { ValueHubApprovalIntegrationService } from '../../../../value-hub/chat/ValueHubApprovalIntegrationService.js';
import { ServiceRegistry } from '../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../bootstrap/ServiceTokens.js';
import { normalizeExecutionMode, type PermissionModeUpdateResult } from '@zavorth/core';
import { getSharedSessionEventLog } from '../../../../sessions/infrastructure/SessionEventLog.js';
import { getGovernanceSurfaceStateStore } from '../../../../governance/infrastructure/approvals/GovernanceSurfaceStateStore.js';
import { formatBoundedToolError } from '../../../../execution/application/services/ToolErrorRedactionService.js';
import { logger } from '../../../../../logger.js';

const sharedIdProtocolByDataDir = new Map<string, ZavorthIdProtocolService>();
const sharedProxyCaptureByDataDir = new Map<string, LocalProxyCaptureService>();
const sharedRoomFederationByDataDir = new Map<string, GatewayRoomFederationService>();
const sharedCloudTransferByDataDir = new Map<string, AgentCloudTransferService>();

function getCloudTransferService(dataDir: string): AgentCloudTransferService {
  let svc = sharedCloudTransferByDataDir.get(dataDir);
  if (!svc) {
    svc = new AgentCloudTransferService();
    sharedCloudTransferByDataDir.set(dataDir, svc);
  }
  return svc;
}

function getRoomFederationService(dataDir: string): GatewayRoomFederationService {
  let svc = sharedRoomFederationByDataDir.get(dataDir);
  if (!svc) {
    svc = new GatewayRoomFederationService();
    const stateFile = path.join(dataDir, 'desktop-state', 'room-federation.json');
    const persisted = readJsonFile<{
      readonly peers?: readonly FederatedPeerGrant[];
      readonly epochs?: Readonly<Record<string, number>>;
      readonly ledger?: Readonly<Record<string, import('../../../../gateway/application/GatewayRoomFederationService.js').RoomTurnIdempotencyEntry>>;
    }>(stateFile, {});
    svc.importSnapshot(persisted);
    sharedRoomFederationByDataDir.set(dataDir, svc);
  }
  return svc;
}

function saveRoomFederationSnapshot(dataDir: string, fed: GatewayRoomFederationService): void {
  const fedFile = path.join(dataDir, 'desktop-state', 'room-federation.json');
  writeJsonFileAtomic(fedFile, fed.exportSnapshot());
}

function getIdProtocolService(dataDir: string): ZavorthIdProtocolService {
  let svc = sharedIdProtocolByDataDir.get(dataDir);
  if (!svc) {
    svc = new ZavorthIdProtocolService();
    sharedIdProtocolByDataDir.set(dataDir, svc);
  }
  return svc;
}

function getProxyCaptureService(dataDir: string): LocalProxyCaptureService {
  let svc = sharedProxyCaptureByDataDir.get(dataDir);
  if (!svc) {
    svc = new LocalProxyCaptureService();
    sharedProxyCaptureByDataDir.set(dataDir, svc);
  }
  return svc;
}

const UpdateRehearsalSchema = z.object({
  targetCoreVersion: z.string().min(1).max(60),
  plugins: z
    .array(
      z.object({
        pluginId: z.string().min(1),
        currentVersion: z.string().min(1),
        targetVersion: z.string().min(1),
        minCoreVersion: z.string().optional(),
        maxCoreVersion: z.string().optional(),
        compatible: z.boolean().optional().default(true),
        issues: z.array(z.string()).optional().default([]),
      }),
    )
    .optional(),
});

const UpdateApplySchema = z.object({
  targetVersion: z.string().min(1).max(60),
  dryRun: z.boolean().optional().default(true),
  autoRollbackOnError: z.boolean().optional().default(true),
});

const SessionQueryBodySchema = z.object({
  text: z.string().max(400).optional(),
  model: z.string().max(120).optional(),
  status: z.enum(['active', 'archived', 'failed', 'completed']).optional(),
  toolName: z.string().max(120).optional(),
  minTokens: z.number().int().min(0).optional(),
  sortBy: z.enum(['updatedAt', 'tokens', 'cost']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

const CreateInviteSchema = z.object({
  targetLabel: z.string().min(1).max(160),
  scopes: z.array(z.string().min(1).max(80)).max(20).optional(),
  ttlMs: z.number().int().min(10_000).max(7 * 86_400_000).optional(),
  singleUse: z.boolean().optional(),
});

const VerifyInviteSchema = z.object({
  invite: z.object({
    inviteId: z.string().min(1),
    issuerInstanceId: z.string().min(1),
    targetLabel: z.string().min(1),
    scopes: z.array(z.string()),
    issuedAtMs: z.number(),
    expiresAtMs: z.number(),
    singleUse: z.boolean(),
    signatureHex: z.string().min(1),
  }),
  peerInstance: z
    .object({
      instanceId: z.string().min(1),
      displayName: z.string().min(1),
    })
    .optional(),
});

const AutoReplyRuleSchema = z.object({
  channelId: z.string().min(1).max(120),
  mode: z.enum(['always', 'mentions_only', 'owner_only', 'paused']),
  allowedOwnerIds: z.array(z.string().min(1).max(160)).max(50).optional(),
  minIntervalMs: z.number().int().min(0).max(86_400_000).optional(),
  quietHours: z
    .object({
      startHour: z.number().int().min(0).max(23),
      endHour: z.number().int().min(0).max(23),
    })
    .optional(),
});

export interface DesktopCanonicalRouteContext {
  readonly dataDir: string;
  readonly workspaceRoot: string;
  readonly readJsonBody: (req: http.IncomingMessage) => Promise<unknown>;
  readonly writeJson: (res: http.ServerResponse, payload: unknown, statusCode?: number) => void;
}

const TogglePayloadSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().optional(),
  enable: z.boolean().optional(),
}).refine((v) => typeof v.enabled === 'boolean' || typeof v.enable === 'boolean', {
  message: 'Either enabled or enable boolean is required.',
});

const KanbanTaskCreateSchema = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(4000).optional().default(''),
  status: z.enum(['backlog', 'todo', 'in_progress', 'review', 'done']).optional().default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  assignee: z.string().max(120).optional().nullable(),
});

const VaultHostsSchema = z.object({
  hosts: z.array(z.string().min(1).max(255)).max(200),
});

const VaultPoliciesSchema = z.object({
  policies: z.record(z.string().min(1), z.unknown()),
});

const SideQuestionSchema = z.object({
  question: z.string().min(1).max(4000),
  channelName: z.string().max(160).optional(),
  agentId: z.string().max(160).optional(),
  contextSummary: z.string().max(8000).optional(),
});

interface PersistedKanbanTask {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';
  readonly priority: 'low' | 'medium' | 'high' | 'urgent';
  readonly assignee: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch (error: unknown) {
    logger.debug('[DesktopCanonicalApiRoutes] Failed to parse JSON file, using fallback', { filePath, error });
    return fallback;
  }
}

function writeJsonFileAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function listWorkspacePlugins(workspaceRoot: string, toggles: Readonly<Record<string, boolean>>) {
  const pluginsDir = path.join(workspaceRoot, 'plugins');
  if (!fs.existsSync(pluginsDir)) return [];
  const entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
  const results: Array<{
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly installed: boolean;
    readonly enabled: boolean;
    readonly kind: string;
  }> = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    const manifestPath = path.join(pluginsDir, id, 'zavorth.plugin.json');
    let name = id;
    let description = `Plugin ${id}`;
    let kind = 'plugin';
    if (fs.existsSync(manifestPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
        if (typeof raw.name === 'string' && raw.name.trim()) name = raw.name.trim();
        if (typeof raw.description === 'string') description = raw.description;
        if (typeof raw.kind === 'string') kind = raw.kind;
      } catch (error) { logger.debug('Keep directory-derived metadata when manifest JSON is malformed.', error); }
    }
    results.push({
      id,
      name,
      description,
      installed: true,
      enabled: toggles[id] ?? true,
      kind,
    });
  }
  return results;
}

function listWorkspaceArtifacts(workspaceRoot: string, dataDir: string) {
  const candidateDirs = [
    path.join(dataDir, 'artifacts'),
    path.join(workspaceRoot, 'data', 'artifacts'),
  ];
  const seen = new Set<string>();
  const items: Array<{
    readonly id: string;
    readonly title: string;
    readonly kind: string;
    readonly uri: string;
    readonly updatedAt: string;
  }> = [];

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(dir, entry.name);
      if (seen.has(fullPath)) continue;
      seen.add(fullPath);
      const stat = fs.statSync(fullPath);
      const ext = path.extname(entry.name).toLowerCase();
      items.push({
        id: `artifact:${entry.name}`,
        title: entry.name,
        kind: ext === '.md' ? 'document' : ext === '.png' || ext === '.jpg' ? 'image' : 'file',
        uri: fullPath,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }
  return items;
}

/**
 * Handles all canonical Desktop HTTP API endpoints with strict Zod boundary
 * validation and atomic local-first JSON persistence under `data/desktop-state/`.
 */
export async function handleDesktopCanonicalApiRoutes(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  ctx: DesktopCanonicalRouteContext,
): Promise<boolean> {
  try {
    return await dispatchDesktopCanonicalApiRoutes(req, res, url, ctx);
  } catch (error: unknown) {
    logger.error('[DesktopCanonicalApiRoutes] Unhandled route error:', error);
    ctx.writeJson(res, { ok: false, error: 'Internal server error handling desktop route.' }, 500);
    return true;
  }
}

async function dispatchDesktopCanonicalApiRoutes(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  ctx: DesktopCanonicalRouteContext,
): Promise<boolean> {
  const pathname = url.pathname;
  const method = (req.method || 'GET').toUpperCase();
  const stateDir = path.join(ctx.dataDir, 'desktop-state');

  if (pathname === '/api/artifacts/library' && method === 'GET') {
    const data = listWorkspaceArtifacts(ctx.workspaceRoot, ctx.dataDir);
    ctx.writeJson(res, { ok: true, data }, 200);
    return true;
  }

  if (pathname === '/api/marketplace/plugins' && method === 'GET') {
    const togglesFile = path.join(stateDir, 'plugin-toggles.json');
    const toggles = readJsonFile<Record<string, boolean>>(togglesFile, {});
    const plugins = listWorkspacePlugins(ctx.workspaceRoot, toggles);
    ctx.writeJson(res, { ok: true, plugins, total: plugins.length }, 200);
    return true;
  }

  if (pathname === '/api/marketplace/plugins/toggle' && method === 'POST') {
    const parsed = TogglePayloadSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid toggle payload.' }, 400);
      return true;
    }
    const nextEnabled = parsed.data.enabled ?? parsed.data.enable ?? true;
    const togglesFile = path.join(stateDir, 'plugin-toggles.json');
    const toggles = readJsonFile<Record<string, boolean>>(togglesFile, {});
    toggles[parsed.data.id] = nextEnabled;
    writeJsonFileAtomic(togglesFile, toggles);
    ctx.writeJson(res, { ok: true, id: parsed.data.id, enabled: nextEnabled }, 200);
    return true;
  }

  if (pathname === '/api/marketplace/skills/toggle' && method === 'POST') {
    const parsed = TogglePayloadSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid toggle payload.' }, 400);
      return true;
    }
    const nextEnabled = parsed.data.enabled ?? parsed.data.enable ?? true;
    const togglesFile = path.join(stateDir, 'skill-toggles.json');
    const toggles = readJsonFile<Record<string, boolean>>(togglesFile, {});
    toggles[parsed.data.id] = nextEnabled;
    writeJsonFileAtomic(togglesFile, toggles);
    ctx.writeJson(res, { ok: true, id: parsed.data.id, enabled: nextEnabled }, 200);
    return true;
  }

  if (pathname === '/api/mcp/servers' && method === 'GET') {
    const mcpFile = path.join(ctx.workspaceRoot, 'data', 'mcp-servers.json');
    const stored = readJsonFile<{ servers?: unknown[] }>(mcpFile, { servers: [] });
    ctx.writeJson(res, { ok: true, servers: Array.isArray(stored.servers) ? stored.servers : [] }, 200);
    return true;
  }

  if (pathname === '/api/tools/toolsets' && method === 'GET') {
    const toolsetsFile = path.join(ctx.workspaceRoot, 'data', 'toolsets.json');
    const stored = readJsonFile<Record<string, boolean>>(toolsetsFile, {});
    ctx.writeJson(res, { ok: true, toolsets: stored }, 200);
    return true;
  }

  const mcpToggleMatch = pathname.match(/^\/api\/mcp\/servers\/([^/]+)\/enabled$/);
  if (mcpToggleMatch && method === 'PUT') {
    const serverId = decodeURIComponent(mcpToggleMatch[1]);
    const body = (await ctx.readJsonBody(req)) as { enabled?: boolean } | null;
    const enabled = body?.enabled !== false;
    const mcpFile = path.join(ctx.workspaceRoot, 'data', 'mcp-servers.json');
    const stored = readJsonFile<{ servers?: Array<Record<string, unknown>> }>(mcpFile, { servers: [] });
    const servers = Array.isArray(stored.servers) ? stored.servers : [];
    const idx = servers.findIndex((s) => String(s.id ?? s.name ?? '') === serverId);
    if (idx >= 0) {
      servers[idx] = { ...servers[idx], enabled };
    } else {
      servers.push({ id: serverId, name: serverId, enabled });
    }
    writeJsonFileAtomic(mcpFile, { ...stored, servers });
    ctx.writeJson(res, { ok: true, id: serverId, enabled }, 200);
    return true;
  }

  const toolsetToggleMatch = pathname.match(/^\/api\/tools\/toolsets\/([^/]+)$/);
  if (toolsetToggleMatch && method === 'PUT') {
    const toolsetId = decodeURIComponent(toolsetToggleMatch[1]);
    const body = (await ctx.readJsonBody(req)) as { enabled?: boolean } | null;
    const enabled = body?.enabled !== false;
    const toolsetsFile = path.join(ctx.workspaceRoot, 'data', 'toolsets.json');
    const stored = readJsonFile<Record<string, boolean>>(toolsetsFile, {});
    stored[toolsetId] = enabled;
    writeJsonFileAtomic(toolsetsFile, stored);
    ctx.writeJson(res, { ok: true, id: toolsetId, enabled, toolsets: stored }, 200);
    return true;
  }

  const channelActionMatch = pathname.match(/^\/api\/channels\/([^/]+)\/action$/);
  if (channelActionMatch && method === 'POST') {
    const channelId = decodeURIComponent(channelActionMatch[1]);
    const body = (await ctx.readJsonBody(req)) as { action?: string; enabled?: boolean } | null;
    const action = typeof body?.action === 'string' ? body.action.trim() : 'status';
    if (action === 'enable' || action === 'disable') {
      const togglesFile = path.join(stateDir, 'channel-toggles.json');
      const toggles = readJsonFile<Record<string, boolean>>(togglesFile, {});
      toggles[channelId] = action === 'enable';
      writeJsonFileAtomic(togglesFile, toggles);
    }
    ctx.writeJson(res, { ok: true, channelId, action }, 200);
    return true;
  }

  if (pathname === '/api/channels/overview' && method === 'GET') {
    const activeIds = new Set(
      defaultChannelGatewayRegistry
        .listConnections()
        .filter((conn) => conn.enabled)
        .map((conn) => conn.channelId.toLowerCase()),
    );
    const channels = defaultChannelGatewayRegistry.listPlatformDescriptors().map((descriptor) => ({
      id: descriptor.id,
      name: descriptor.label,
      connected: activeIds.has(descriptor.id.toLowerCase()),
    }));
    ctx.writeJson(res, { ok: true, channels }, 200);
    return true;
  }

  if (pathname === '/api/kanban/board' && method === 'GET') {
    const kanbanFile = path.join(stateDir, 'kanban-tasks.json');
    const tasks = readJsonFile<PersistedKanbanTask[]>(kanbanFile, []);
    ctx.writeJson(res, {
      ok: true,
      columns: ['backlog', 'todo', 'in_progress', 'review', 'done'],
      tasks,
    }, 200);
    return true;
  }

  if (pathname === '/api/kanban/tasks' && (method === 'GET' || method === 'POST')) {
    const kanbanFile = path.join(stateDir, 'kanban-tasks.json');
    const tasks = readJsonFile<PersistedKanbanTask[]>(kanbanFile, []);
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, tasks }, 200);
      return true;
    }
    const rawBody = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const normalizedBody = rawBody
      ? { ...rawBody, status: rawBody.status ?? rawBody.column ?? 'todo' }
      : rawBody;
    const parsed = KanbanTaskCreateSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid kanban task payload.' }, 400);
      return true;
    }
    const now = new Date().toISOString();
    const task: PersistedKanbanTask = {
      id: `task_${randomUUID().slice(0, 10)}`,
      title: parsed.data.title,
      description: parsed.data.description,
      status: parsed.data.status,
      priority: parsed.data.priority,
      assignee: parsed.data.assignee ?? null,
      createdAt: now,
      updatedAt: now,
    };
    tasks.push(task);
    writeJsonFileAtomic(kanbanFile, tasks);
    ctx.writeJson(res, { ok: true, task, id: task.id }, 201);
    return true;
  }

  const kanbanMoveMatch = pathname.match(/^\/api\/kanban\/tasks\/([^/]+)\/move$/);
  if (kanbanMoveMatch && method === 'POST') {
    const taskId = decodeURIComponent(kanbanMoveMatch[1]);
    const body = (await ctx.readJsonBody(req)) as { status?: string; column?: string } | null;
    const nextStatus = (body?.status ?? body?.column ?? 'todo') as PersistedKanbanTask['status'];
    const kanbanFile = path.join(stateDir, 'kanban-tasks.json');
    const tasks = readJsonFile<PersistedKanbanTask[]>(kanbanFile, []);
    const idx = tasks.findIndex((t) => t.id === taskId);
    if (idx < 0) {
      ctx.writeJson(res, { ok: false, error: 'Task not found.' }, 404);
      return true;
    }
    tasks[idx] = { ...tasks[idx], status: nextStatus, updatedAt: new Date().toISOString() };
    writeJsonFileAtomic(kanbanFile, tasks);
    ctx.writeJson(res, { ok: true, task: tasks[idx] }, 200);
    return true;
  }

  const kanbanItemMatch = pathname.match(/^\/api\/kanban\/tasks\/([^/]+)$/);
  if (kanbanItemMatch && (method === 'PUT' || method === 'DELETE')) {
    const taskId = decodeURIComponent(kanbanItemMatch[1]);
    const kanbanFile = path.join(stateDir, 'kanban-tasks.json');
    const tasks = readJsonFile<PersistedKanbanTask[]>(kanbanFile, []);
    const idx = tasks.findIndex((t) => t.id === taskId);
    if (idx < 0) {
      ctx.writeJson(res, { ok: false, error: 'Task not found.' }, 404);
      return true;
    }
    if (method === 'DELETE') {
      const next = tasks.filter((t) => t.id !== taskId);
      writeJsonFileAtomic(kanbanFile, next);
      ctx.writeJson(res, { ok: true, deletedId: taskId }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const current = tasks[idx];
    tasks[idx] = {
      ...current,
      ...(typeof body?.title === 'string' ? { title: body.title } : {}),
      ...(typeof body?.description === 'string' ? { description: body.description } : {}),
      ...(typeof (body?.status ?? body?.column) === 'string'
        ? { status: String(body?.status ?? body?.column) as PersistedKanbanTask['status'] }
        : {}),
      ...(typeof body?.priority === 'string' ? { priority: body.priority as PersistedKanbanTask['priority'] } : {}),
      ...(body?.assignee !== undefined ? { assignee: typeof body.assignee === 'string' ? body.assignee : null } : {}),
      updatedAt: new Date().toISOString(),
    };
    writeJsonFileAtomic(kanbanFile, tasks);
    ctx.writeJson(res, { ok: true, task: tasks[idx] }, 200);
    return true;
  }

  if (pathname === '/api/v1/analytics/usage-activity' && method === 'GET') {
    const usageFile = path.join(stateDir, 'usage-activity.json');
    const stored = readJsonFile<{
      totalTokens: number;
      totalRequests: number;
      heatmap: Array<{ date: string; count: number; level: number }>;
    }>(usageFile, { totalTokens: 0, totalRequests: 0, heatmap: [] });
    ctx.writeJson(res, { ok: true, ...stored }, 200);
    return true;
  }

  if (pathname === '/api/v1/analytics/spend-by-actor' && method === 'GET') {
    const spendFile = path.join(stateDir, 'spend-by-actor.json');
    const actors = readJsonFile<Array<{ actorId: string; usd: number; tokens: number }>>(spendFile, []);
    ctx.writeJson(res, { ok: true, actors }, 200);
    return true;
  }

  if (pathname === '/api/billing' && method === 'GET') {
    const billingFile = path.join(stateDir, 'billing-summary.json');
    const summary = readJsonFile<{
      currency: string;
      monthToDateUsd: number;
      monthlyBudgetUsd: number | null;
      mode: 'local-first';
    }>(billingFile, {
      currency: 'USD',
      monthToDateUsd: 0,
      monthlyBudgetUsd: null,
      mode: 'local-first',
    });
    ctx.writeJson(res, { ok: true, billing: summary }, 200);
    return true;
  }

  if (pathname === '/api/chat/side-question' && method === 'POST') {
    const parsed = SideQuestionSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid side-question payload.' }, 400);
      return true;
    }
    try {
      const { LlmRuntimeService } = await import('../../../../providers/infrastructure/llm/LlmRuntimeService.js');
      const llm = new LlmRuntimeService();
      const systemContext = parsed.data.contextSummary
        ? `Answer this side question concisely without mutating workspace state. Context: ${parsed.data.contextSummary}`
        : 'Answer this side question concisely.';
      const result = await llm.chatDetailed([
        { role: 'system', content: systemContext },
        { role: 'user', content: parsed.data.question },
      ]);
      ctx.writeJson(
        res,
        {
          ok: true,
          answer: result.response.content || '',
          providerName: result.providerName,
          modelName: result.modelName || null,
          contextAttached: Boolean(parsed.data.contextSummary),
        },
        200,
      );
    } catch (error: unknown) {
      logger.warn('[DesktopCanonicalApiRoutes] side-question LLM call failed:', error);
      ctx.writeJson(
        res,
        {
          ok: false,
          error: 'No active LLM provider available to answer the side question.',
          contextAttached: Boolean(parsed.data.contextSummary),
        },
        503,
      );
    }
    return true;
  }

  if (pathname === '/api/dashboards/widgets' && (method === 'GET' || method === 'POST')) {
    const widgetsFile = path.join(stateDir, 'dashboard-widgets.json');
    if (method === 'GET') {
      const widgets = readJsonFile<Array<Record<string, unknown>>>(widgetsFile, []);
      ctx.writeJson(res, { ok: true, widgets }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    if (!body || typeof body.id !== 'string' || typeof body.title !== 'string') {
      ctx.writeJson(res, { ok: false, error: 'Invalid widget payload' }, 400);
      return true;
    }
    const current = readJsonFile<Array<Record<string, unknown>>>(widgetsFile, []);
    const next = [body, ...current.filter((w) => w.id !== body.id)];
    writeJsonFileAtomic(widgetsFile, next);
    ctx.writeJson(res, { ok: true, widget: body, widgets: next }, 200);
    return true;
  }

  if (pathname === '/api/slides/decks' && (method === 'GET' || method === 'POST')) {
    const decksFile = path.join(stateDir, 'slide-decks.json');
    if (method === 'GET') {
      const decks = readJsonFile<SlideDeck[]>(decksFile, []);
      ctx.writeJson(res, { ok: true, decks }, 200);
      return true;
    }
    const SlideCompileBodySchema = z.object({
      title: z.string().min(1).max(120),
      html: z.string().min(1).optional(),
      markdown: z.string().min(1).optional(),
      source: z.enum(['agent', 'imported']).optional(),
      id: z.string().min(1).optional(),
    });
    const parsed = SlideCompileBodySchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success || (!parsed.data.html && !parsed.data.markdown)) {
      ctx.writeJson(
        res,
        { ok: false, error: parsed.success ? 'Provide html or markdown content.' : parsed.error.message },
        400,
      );
      return true;
    }
    const baseDeck = parsed.data.markdown
      ? compileMarkdownToSlideDeck(parsed.data.markdown, parsed.data.title, parsed.data.id)
      : compileHtmlToSlideDeck(parsed.data.html ?? '', parsed.data.title, parsed.data.id);
    const deck = { ...baseDeck, source: parsed.data.source ?? 'agent' };
    const layoutCheck = evaluateSlideLayoutSelfCheck(baseDeck);
    const current = readJsonFile<Array<SlideDeck & { readonly source?: string }>>(decksFile, []);
    const next = [deck, ...current.filter((d) => d.id !== deck.id)];
    writeJsonFileAtomic(decksFile, next);
    ctx.writeJson(res, {
      ok: true,
      deck,
      layoutCheck,
      printHtml: exportSlideDeckToPrintHtml(baseDeck),
      firstSlidePptxXml: baseDeck.slides[0] ? exportSlidePageToPptxXml(baseDeck.slides[0]) : null,
    }, 200);
    return true;
  }

  if (pathname === '/api/oob/links' && method === 'POST') {
    const OobCreateSchema = z.object({
      kind: z.enum(['secret-entry', 'view-page']),
      targetId: z.string().min(1),
      label: z.string().min(1).max(120),
      ttlMs: z.number().int().positive().optional(),
    });
    const parsed = OobCreateSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const record = sharedOutOfBandLinks.issueLink(parsed.data);
    ctx.writeJson(res, { ok: true, link: record }, 200);
    return true;
  }

  if (pathname === '/api/dashboards/widgets/test' && method === 'POST') {
    const WidgetTestSchema = z.object({
      id: z.string().min(1).optional(),
      kind: z.enum([
        'kpi',
        'stats',
        'goal',
        'bars',
        'rank',
        'line',
        'days',
        'status',
        'funnel',
        'share',
        'list',
        'text',
      ]),
      title: z.string().min(1).max(36),
      source: z.enum([
        'model-usage',
        'workspace-plugins',
        'artifacts-summary',
        'sessions-activity',
        'custom-readonly',
      ]).optional(),
      prompt: z.string().max(500).optional(),
    });
    const parsed = WidgetTestSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const testedSpec = evaluateRealDashboardWidget({
      ...parsed.data,
      workspaceRoot: ctx.workspaceRoot,
      dataDir: ctx.dataDir,
    });
    ctx.writeJson(res, { ok: true, mode: 'read-only-live', spec: testedSpec }, 200);
    return true;
  }

  if (pathname === '/api/schedule/cost-estimate' && method === 'POST') {
    const ScheduleCostRequestSchema = z.object({
      cron: z.string().min(1),
      prompt: z.string().default(''),
      modelId: z.string().optional(),
      provider: z.string().optional(),
    });
    const parsed = ScheduleCostRequestSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const estimate = estimateScheduleCost(parsed.data);
    ctx.writeJson(res, { ok: true, estimate }, 200);
    return true;
  }

  if (pathname === '/api/schedule/suggestions' && method === 'GET') {
    const suggestionsFile = path.join(stateDir, 'schedule-suggestions.json');
    const stored = readJsonFile<Array<{ id: string; title: string; cron: string; prompt: string }>>(
      suggestionsFile,
      [
        {
          id: 'daily-briefing',
          title: 'Daily Morning Briefing',
          cron: '0 8 * * 1-5',
          prompt: 'Summarize pending tasks, open PRs, and today priorities.',
        },
        {
          id: 'weekly-health-audit',
          title: 'Weekly Workspace Health Check',
          cron: '0 10 * * 1',
          prompt: 'Verify active connectors, expired tokens, and pending updates.',
        },
      ],
    );
    ctx.writeJson(res, { ok: true, cronSuggestions: stored }, 200);
    return true;
  }

  if (pathname === '/api/vault/agent-policies' && (method === 'GET' || method === 'POST')) {
    const file = path.join(stateDir, 'vault-agent-policies.json');
    if (method === 'GET') {
      const policies = readJsonFile<Record<string, unknown>>(file, {});
      ctx.writeJson(res, { ok: true, policies }, 200);
      return true;
    }
    const parsed = VaultPoliciesSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    writeJsonFileAtomic(file, parsed.data.policies);
    ctx.writeJson(res, { ok: true, policies: parsed.data.policies }, 200);
    return true;
  }

  if (pathname === '/api/vault/allowed-hosts' && (method === 'GET' || method === 'POST')) {
    const file = path.join(stateDir, 'vault-allowed-hosts.json');
    if (method === 'GET') {
      const hosts = readJsonFile<string[]>(file, []);
      ctx.writeJson(res, { ok: true, hosts }, 200);
      return true;
    }
    const parsed = VaultHostsSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    writeJsonFileAtomic(file, parsed.data.hosts);
    ctx.writeJson(res, { ok: true, hosts: parsed.data.hosts }, 200);
    return true;
  }

  if (pathname === '/api/system/doctor' && method === 'GET') {
    const doctor = new UnifiedSystemDoctorService({
      workspaceRoot: ctx.workspaceRoot,
      dataDir: ctx.dataDir,
    });
    const report = await doctor.runDiagnostics();
    ctx.writeJson(res, { ok: true, report }, 200);
    return true;
  }

  if (pathname === '/api/system/update/rehearse' && method === 'POST') {
    const parsed = UpdateRehearsalSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const supervisor = new ZavorthResilientUpdateSupervisor({
      baseDir: ctx.workspaceRoot,
      backupDir: path.join(ctx.dataDir, 'update-snapshots'),
    });
    const receipt = await supervisor.rehearseUpdate(parsed.data);
    ctx.writeJson(res, { ok: true, receipt }, 200);
    return true;
  }

  if (pathname === '/api/system/update/apply' && method === 'POST') {
    const parsed = UpdateApplySchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const supervisor = new ZavorthResilientUpdateSupervisor({
      baseDir: ctx.workspaceRoot,
      backupDir: path.join(ctx.dataDir, 'update-snapshots'),
    });
    const result = await supervisor.executeResilientUpdate({
      targetVersion: parsed.data.targetVersion,
      dryRun: parsed.data.dryRun,
      autoRollbackOnError: parsed.data.autoRollbackOnError,
    });
    ctx.writeJson(res, { ok: result.ok, result }, result.ok ? 200 : 500);
    return true;
  }

  if (pathname === '/api/sessions/query' && method === 'POST') {
    const parsed = SessionQueryBodySchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const sessionsFile = path.join(stateDir, 'sessions-index.json');
    const records = readJsonFile<QueryableSessionRecord[]>(sessionsFile, []);
    const queryService = new SessionQueryService();
    const result = queryService.query(records, parsed.data);
    ctx.writeJson(res, { ok: true, ...result }, 200);
    return true;
  }

  if (pathname === '/api/memory/dream' && method === 'POST') {
    const entriesFile = path.join(stateDir, 'learning-memory-entries.json');
    const entries = readJsonFile<ZavorthLearningMemoryEntry[]>(entriesFile, []);
    const promoted: ZavorthLearningMemoryEntry[] = [];
    const dreamService = new MemoryDreamService({
      memoryLoop: {
        listEntries: async () => entries,
        remember: async (input) => {
          const nowIso = new Date().toISOString();
          const sessionId = input.sessionId ?? 'dream-sweep';
          const scopeId = input.scopeId ?? 'default';
          const rawOrigin = input.metadata?.originClass;
          const originClass =
            rawOrigin === 'owner' || rawOrigin === 'agent' || rawOrigin === 'system' || rawOrigin === 'untrusted'
              ? rawOrigin
              : undefined;
          const item: ZavorthLearningMemoryEntry = {
            id: randomUUID(),
            layer: input.layer,
            userId: input.userId ?? null,
            sessionId,
            scopeId,
            scopeLabel: scopeId,
            key: input.key,
            content: input.content,
            source: input.source ?? 'memory-dream',
            confidence: input.confidence ?? 0,
            risk: input.risk ?? 'low',
            createdAt: nowIso,
            updatedAt: nowIso,
            expiresAt: input.ttlMs ? new Date(Date.now() + input.ttlMs).toISOString() : null,
            ...(originClass ? { originClass } : {}),
            occurrences: 1,
            sessions: [sessionId],
            variants: [input.content],
            metadata: input.metadata ?? {},
          };
          promoted.push(item);
          const receipt: ZavorthLearningMemoryReceipt = {
            id: randomUUID(),
            generatedAt: nowIso,
            layer: input.layer,
            decision: 'accepted',
            risk: input.risk ?? 'low',
            summary: 'Promoted session memory stored by the memory dream sweep.',
            reasons: [],
            entryId: item.id,
            scopeId,
            redaction: {
              rawTranscriptPersisted: false,
              rawSecretsPersisted: false,
            },
            controls: {
              topKOnly: true,
              untrustedOnRecall: true,
              scopedRecall: true,
              canForget: true,
              canCorrect: true,
            },
          };
          return receipt;
        },
      },
    });
    const report = await dreamService.sweep();
    if (promoted.length > 0) {
      writeJsonFileAtomic(entriesFile, [...entries, ...promoted]);
    }
    ctx.writeJson(res, { ok: true, report }, 200);
    return true;
  }

  if (pathname === '/api/identity/invites' && method === 'POST') {
    const parsed = CreateInviteSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = getIdProtocolService(ctx.dataDir);
    const invite = svc.createInvite(parsed.data);
    ctx.writeJson(res, { ok: true, invite, instanceId: svc.getInstanceId() }, 200);
    return true;
  }

  if (pathname === '/api/identity/verify' && method === 'POST') {
    const parsed = VerifyInviteSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = getIdProtocolService(ctx.dataDir);
    const verification = svc.verifyAndConsumeInvite(
      parsed.data.invite as ZavorthSignedInvite,
      parsed.data.peerInstance,
    );
    ctx.writeJson(res, { ok: verification.valid, verification }, verification.valid ? 200 : 403);
    return true;
  }

  if (pathname === '/api/observability/proxy-capture' && method === 'GET') {
    const svc = getProxyCaptureService(ctx.dataDir);
    ctx.writeJson(res, { ok: true, exchanges: svc.query() }, 200);
    return true;
  }

  if (pathname === '/api/channels/auto-reply-policy' && (method === 'GET' || method === 'POST')) {
    const file = path.join(stateDir, 'channel-auto-reply-policies.json');
    const existing = readJsonFile<Record<string, z.infer<typeof AutoReplyRuleSchema>>>(file, {});
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, rules: Object.values(existing) }, 200);
      return true;
    }
    const parsed = AutoReplyRuleSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const next = {
      ...existing,
      [parsed.data.channelId.trim().toLowerCase()]: parsed.data,
    };
    writeJsonFileAtomic(file, next);
    ctx.writeJson(res, { ok: true, rule: parsed.data, rules: Object.values(next) }, 200);
    return true;
  }

  // --- Multi-Machine Room Federation ---
  if (pathname === '/api/rooms/federation' && method === 'GET') {
    const roomId = url.searchParams.get('roomId')?.trim() || 'default-room';
    const fed = getRoomFederationService(ctx.dataDir);
    ctx.writeJson(res, {
      ok: true,
      roomId,
      authorityEpoch: fed.getAuthorityEpoch(roomId),
      peers: fed.listActivePeers(roomId),
    }, 200);
    return true;
  }

  if (pathname === '/api/rooms/federation/peers' && method === 'POST') {
    const PeerRegisterSchema = z.object({
      roomId: z.string().min(1),
      memberId: z.string().min(1),
      installationId: z.string().min(1),
      targetUrl: z.string().min(1),
      capabilityDigest: z.string().optional(),
      authorityGatewayId: z.string().optional(),
      ttlMs: z.number().int().positive().optional(),
    });
    const parsed = PeerRegisterSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const fed = getRoomFederationService(ctx.dataDir);
    const grant = fed.registerPeerGrant({
      grantId: `grant_${randomUUID().slice(0, 8)}`,
      roomId: parsed.data.roomId,
      memberId: parsed.data.memberId,
      installationId: parsed.data.installationId,
      targetUrl: parsed.data.targetUrl,
      capabilityDigest: parsed.data.capabilityDigest ?? 'sha256:room-peer',
      authorityGatewayId: parsed.data.authorityGatewayId ?? 'local-gateway',
      ttlMs: parsed.data.ttlMs,
    });
    const peers = fed.listActivePeers(parsed.data.roomId);
    saveRoomFederationSnapshot(ctx.dataDir, fed);
    ctx.writeJson(res, {
      ok: true,
      grant,
      peers,
      authorityEpoch: fed.getAuthorityEpoch(parsed.data.roomId),
    }, 200);
    return true;
  }

  if (pathname === '/api/rooms/federation/promote' && method === 'POST') {
    const parsed = z.object({ roomId: z.string().min(1) }).safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid promote payload.' }, 400);
      return true;
    }
    const fed = getRoomFederationService(ctx.dataDir);
    const authorityEpoch = fed.promoteRoomAuthority(parsed.data.roomId);
    saveRoomFederationSnapshot(ctx.dataDir, fed);
    ctx.writeJson(res, { ok: true, roomId: parsed.data.roomId, authorityEpoch }, 200);
    return true;
  }

  if (pathname === '/api/rooms/federation/dispatch' && method === 'POST') {
    const DispatchSchema = z.object({
      roomId: z.string().min(1),
      memberId: z.string().min(1),
      taskId: z.string().min(1),
      generation: z.number().int().nonnegative(),
      authorityEpoch: z.number().int().positive().optional(),
    });
    const parsed = DispatchSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: 'Invalid dispatch payload.' }, 400);
      return true;
    }
    const fed = getRoomFederationService(ctx.dataDir);
    const authorityEpoch = parsed.data.authorityEpoch ?? fed.getAuthorityEpoch(parsed.data.roomId);
    const claim = fed.claimPeerTurn({
      roomId: parsed.data.roomId,
      memberId: parsed.data.memberId,
      taskId: parsed.data.taskId,
      generation: parsed.data.generation,
      authorityEpoch,
    });
    if (claim.admitted) {
      fed.closePeerTurn(
        parsed.data.roomId,
        parsed.data.memberId,
        parsed.data.taskId,
        parsed.data.generation,
        'completed',
      );
    }
    saveRoomFederationSnapshot(ctx.dataDir, fed);
    ctx.writeJson(res, { ok: true, claim }, 200);
    return true;
  }

  // --- Thread Lifecycle & Extract-from-Range ---
  if (pathname === '/api/rooms/threads/meta' && method === 'GET') {
    const roomId = url.searchParams.get('roomId')?.trim() || undefined;
    const collab = new RoomCollaborationService(ctx.dataDir);
    ctx.writeJson(res, { ok: true, threads: collab.listThreadMetadata(roomId) }, 200);
    return true;
  }

  if ((pathname === '/api/rooms/threads/state' || pathname === '/api/rooms/threads/from-range') && method === 'POST') {
    const ThreadStateSchema = z.object({
      roomId: z.string().min(1),
      threadId: z.string().min(1),
      state: z.enum(['open', 'closed', 'archived']).default('open'),
      title: z.string().max(120).optional(),
      extractedMessageIds: z.array(z.string().min(1)).optional(),
      movedOutOfChannel: z.boolean().optional(),
    });
    const parsed = ThreadStateSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const collab = new RoomCollaborationService(ctx.dataDir);
    const record = collab.setThreadState(parsed.data);
    ctx.writeJson(res, { ok: true, thread: record }, 200);
    return true;
  }

  // --- Agent Feedback & Private Correction Loop ---
  if (pathname === '/api/rooms/feedback' && (method === 'GET' || method === 'POST')) {
    const collab = new RoomCollaborationService(ctx.dataDir);
    if (method === 'GET') {
      const roomId = url.searchParams.get('roomId')?.trim() || undefined;
      ctx.writeJson(res, { ok: true, feedback: collab.listFeedback(roomId) }, 200);
      return true;
    }
    const FeedbackSchema = z.object({
      roomId: z.string().min(1),
      messageId: z.string().min(1),
      agentId: z.string().optional(),
      kind: z.enum(['up', 'down']),
      correction: z.string().max(500).optional(),
    });
    const parsed = FeedbackSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const record = collab.recordFeedback(parsed.data);
    ctx.writeJson(res, { ok: true, record }, 200);
    return true;
  }

  // --- Ephemeral LAN Capability-URL Room Sharing ---
  if (pathname === '/api/rooms/lan-share') {
    const collab = new RoomCollaborationService(ctx.dataDir);
    if (method === 'GET') {
      const token = url.searchParams.get('token')?.trim() || '';
      const share = token ? collab.getLanShare(token) : null;
      if (!share) {
        ctx.writeJson(res, { ok: false, error: 'Share link expired or not found.' }, 404);
        return true;
      }
      ctx.writeJson(res, { ok: true, share }, 200);
      return true;
    }
    if (method === 'DELETE') {
      const token = url.searchParams.get('token')?.trim() || '';
      const revoked = token ? collab.revokeLanShare(token) : false;
      ctx.writeJson(res, { ok: revoked }, revoked ? 200 : 404);
      return true;
    }
    if (method === 'POST') {
      const LanShareSchema = z.object({
        roomId: z.string().min(1),
        roomTitle: z.string().min(1).max(120),
        messages: z.array(
          z.object({
            id: z.string().min(1),
            author: z.string().min(1),
            role: z.enum(['user', 'assistant', 'system']),
            body: z.string(),
            timestamp: z.number(),
          }),
        ),
        ttlMs: z.number().int().positive().optional(),
      });
      const parsed = LanShareSchema.safeParse(await ctx.readJsonBody(req));
      if (!parsed.success) {
        ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
        return true;
      }
      const originBaseUrl = `http://${req.headers.host || '127.0.0.1:20128'}`;
      const share = collab.createLanShare({
        ...parsed.data,
        originBaseUrl,
      });
      ctx.writeJson(res, { ok: true, share }, 200);
      return true;
    }
  }

  // --- AgentCloudTransfer (wired to HTTP & RemoteMachinesPanel) ---
  if (pathname === '/api/cloud/transfer/status' && method === 'GET') {
    const file = path.join(stateDir, 'cloud-transfer-state.json');
    const state = readJsonFile<{
      readonly lastTransfer?: {
        readonly transferId: string;
        readonly undoPointId: string;
        readonly totalChunks: number;
        readonly totalBytes: number;
        readonly targetProvider: string;
        readonly targetWorkspacePath: string;
        readonly appliedAt: number;
      } | null;
    }>(file, { lastTransfer: null });
    ctx.writeJson(res, { ok: true, lastTransfer: state.lastTransfer ?? null }, 200);
    return true;
  }

  if (pathname === '/api/cloud/transfer/migrate' && method === 'POST') {
    const MigrateSchema = z.object({
      targetProvider: z.string().min(1).max(64),
      targetWorkspacePath: z.string().min(1).max(240),
      keepHost: z.boolean().default(true),
      disableMessagingBots: z.boolean().default(true),
      pauseRoutines: z.boolean().default(true),
    });
    const parsed = MigrateSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }

    const pluginsDir = path.join(ctx.workspaceRoot, 'plugins');
    const pluginNames = fs.existsSync(pluginsDir)
      ? fs.readdirSync(pluginsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
      : [];

    const sourceSnapshot: AgentHomeSnapshot = {
      agentId: 'zavorth-local-operator',
      hostIdentity: {
        provider: 'local',
        workspacePath: ctx.workspaceRoot,
      },
      routines: [],
      channels: [],
      memoryEntries: [],
      skills: pluginNames,
    };

    const targetCurrent: AgentHomeSnapshot = {
      agentId: 'zavorth-cloud-target',
      hostIdentity: {
        provider: parsed.data.targetProvider,
        workspacePath: parsed.data.targetWorkspacePath,
      },
      routines: [],
      channels: [],
      memoryEntries: [],
      skills: [],
    };

    const packed = buildResumableTransferChunks(sourceSnapshot, { pauseRoutinesOnSend: parsed.data.pauseRoutines });
    const svc = getCloudTransferService(ctx.dataDir);
    const applied = svc.applyTransferWithUndo(targetCurrent, packed.chunks, {
      keepHost: parsed.data.keepHost,
      disableMessagingBots: parsed.data.disableMessagingBots,
      pauseRoutines: parsed.data.pauseRoutines,
    });

    const summary = {
      transferId: packed.transferId,
      undoPointId: applied.undoPoint.undoPointId,
      totalChunks: packed.chunks.length,
      totalBytes: packed.totalBytes,
      targetProvider: parsed.data.targetProvider,
      targetWorkspacePath: parsed.data.targetWorkspacePath,
      appliedAt: Date.now(),
    };
    writeJsonFileAtomic(path.join(stateDir, 'cloud-transfer-state.json'), {
      lastTransfer: summary,
      restoredState: applied.restoredState,
    });

    ctx.writeJson(res, { ok: true, ...summary, restoredState: applied.restoredState }, 200);
    return true;
  }

  if (pathname === '/api/cloud/transfer/undo' && method === 'POST') {
    const UndoSchema = z.object({ undoPointId: z.string().min(1) });
    const parsed = UndoSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = getCloudTransferService(ctx.dataDir);
    const restored = svc.rollbackToUndoPoint(parsed.data.undoPointId);
    if (!restored) {
      ctx.writeJson(res, { ok: false, error: 'Undo point not found or already consumed.' }, 404);
      return true;
    }
    writeJsonFileAtomic(path.join(stateDir, 'cloud-transfer-state.json'), {
      lastTransfer: null,
      restoredState: restored,
    });
    ctx.writeJson(res, { ok: true, restoredState: restored }, 200);
    return true;
  }

  // --- Synced ChatLook, Wallpapers & Watched Local Themes ---
  if (pathname === '/api/appearance/preferences' && (method === 'GET' || method === 'POST')) {
    const file = path.join(stateDir, 'appearance-preferences.json');
    if (method === 'GET') {
      const prefs = readJsonFile<Record<string, unknown>>(file, {});
      ctx.writeJson(res, { ok: true, preferences: prefs }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      ctx.writeJson(res, { ok: false, error: 'Invalid preferences payload.' }, 400);
      return true;
    }
    writeJsonFileAtomic(file, body);
    ctx.writeJson(res, { ok: true, preferences: body }, 200);
    return true;
  }

  if (pathname === '/api/appearance/watched-themes' && method === 'GET') {
    const themesDir = path.join(ctx.dataDir, 'themes');
    fs.mkdirSync(themesDir, { recursive: true });
    const entries = fs.readdirSync(themesDir, { withFileTypes: true });
    const themes: Array<{ readonly id: string; readonly name: string; readonly rawJson: string }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(themesDir, entry.name);
      try {
        const rawJson = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(rawJson) as { readonly name?: string };
        themes.push({
          id: entry.name.replace(/\.json$/i, ''),
          name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : entry.name,
          rawJson,
        });
      } catch (error) { logger.debug('Ignore malformed theme JSON files in watched directory.', error); }
    }
    ctx.writeJson(res, { ok: true, themesDir, themes }, 200);
    return true;
  }

  // --- Schema-Driven Plugin Config & Compatibility Gate ---
  if (pathname === '/api/plugins/config-schemas' && method === 'GET') {
    const svc = new PluginConfigSchemaService(ctx.workspaceRoot, ctx.dataDir);
    ctx.writeJson(res, { ok: true, schemas: svc.listConfigSchemas() }, 200);
    return true;
  }

  if (pathname === '/api/plugins/config-values' && method === 'POST') {
    const SaveConfigSchema = z.object({
      pluginId: z.string().min(1),
      values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    });
    const parsed = SaveConfigSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = new PluginConfigSchemaService(ctx.workspaceRoot, ctx.dataDir);
    const saved = svc.saveConfigValues(parsed.data.pluginId, parsed.data.values);
    ctx.writeJson(res, { ok: true, pluginId: parsed.data.pluginId, values: saved }, 200);
    return true;
  }

  if (pathname === '/api/plugins/compatibility/check' && method === 'POST') {
    const CompatSchema = z.object({
      pluginId: z.string().min(1),
      requiredEngineRange: z.string().optional(),
      currentRuntimeVersion: z.string().default('2.1.0'),
      installScripts: z.array(z.string()).optional(),
      allowBuilds: z.array(z.string()).optional(),
    });
    const parsed = CompatSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const result = evaluatePluginCompatibility(parsed.data);
    ctx.writeJson(res, { ok: true, result }, 200);
    return true;
  }

  // --- Isolated Profiles, SKILL.md Editor, DM Pairing, CLI Probe & Backtest ---
  if (pathname === '/api/profiles/isolated' && (method === 'GET' || method === 'POST')) {
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, profiles: svc.listIsolatedProfiles() }, 200);
      return true;
    }
    const ProfileSchema = z.object({
      id: z.string().min(1),
      name: z.string().min(1).max(80),
      model: z.string().default('auto'),
      soulMarkdown: z.string().default(''),
      skills: z.array(z.string()).default([]),
      mcps: z.array(z.string()).default([]),
    });
    const parsed = ProfileSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const profile = svc.saveIsolatedProfile(parsed.data);
    ctx.writeJson(res, { ok: true, profile, profiles: svc.listIsolatedProfiles() }, 200);
    return true;
  }

  if (pathname === '/api/profiles/isolated/clone' && method === 'POST') {
    const CloneSchema = z.object({ sourceId: z.string().min(1), targetId: z.string().min(1) });
    const parsed = CloneSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    const cloned = svc.cloneIsolatedProfile(parsed.data.sourceId, parsed.data.targetId);
    if (!cloned) {
      ctx.writeJson(res, { ok: false, error: 'Source profile not found.' }, 404);
      return true;
    }
    ctx.writeJson(res, { ok: true, profile: cloned }, 200);
    return true;
  }

  if (pathname === '/api/skills/editor' && (method === 'GET' || method === 'POST')) {
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    if (method === 'GET') {
      const name = url.searchParams.get('name')?.trim() || '';
      const skill = name ? svc.readSkillMarkdown(name) : null;
      ctx.writeJson(res, { ok: Boolean(skill), skill }, skill ? 200 : 404);
      return true;
    }
    const SkillBodySchema = z.object({ name: z.string().min(1), content: z.string().min(1) });
    const parsed = SkillBodySchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const saved = svc.saveSkillMarkdown(parsed.data.name, parsed.data.content);
    ctx.writeJson(res, { ok: true, skill: saved }, 200);
    return true;
  }

  if (pathname === '/api/channels/pairing' && method === 'GET') {
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    ctx.writeJson(res, { ok: true, requests: svc.listDmPairingRequests() }, 200);
    return true;
  }

  if (pathname === '/api/channels/pairing/decide' && method === 'POST') {
    const DecideSchema = z.object({ id: z.string().min(1), decision: z.enum(['approved', 'revoked']) });
    const parsed = DecideSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    const requests = svc.decideDmPairing(parsed.data.id, parsed.data.decision);
    ctx.writeJson(res, { ok: true, requests }, 200);
    return true;
  }

  if (pathname === '/api/runtimes/clis' && method === 'GET') {
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    const runtimes = await svc.probeInstalledClis();
    ctx.writeJson(res, { ok: true, runtimes }, 200);
    return true;
  }

  if (pathname === '/api/approvals/backtest' && method === 'POST') {
    const BacktestSchema = z.object({
      allowTools: z.array(z.string()).default([]),
      denyTools: z.array(z.string()).default([]),
      history: z.array(z.object({ tool: z.string() })).default([]),
    });
    const parsed = BacktestSchema.safeParse(await ctx.readJsonBody(req));
    if (!parsed.success) {
      ctx.writeJson(res, { ok: false, error: parsed.error.message }, 400);
      return true;
    }
    const svc = new AgentProfilesAndCliService(ctx.workspaceRoot, ctx.dataDir);
    const report = svc.backtestApprovalRule(parsed.data);
    ctx.writeJson(res, { ok: true, report }, 200);
    return true;
  }

  if (pathname === '/api/surface/widgets' && method === 'GET') {
    const widgetsFile = path.join(stateDir, 'surface-widgets.json');
    const allWidgets = readJsonFile<Array<Record<string, unknown>>>(widgetsFile, []);
    const pinnedOnly = new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('pinned') === 'true';
    const widgets = pinnedOnly ? allWidgets.filter((w) => w.pinned === true) : allWidgets;
    ctx.writeJson(res, { ok: true, widgets }, 200);
    return true;
  }

  if (pathname === '/api/surface/widgets' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const widget = body?.widget && typeof body.widget === 'object' ? (body.widget as Record<string, unknown>) : body;
    const id = typeof widget?.id === 'string' ? widget.id.trim() : '';
    if (!id) {
      ctx.writeJson(res, { ok: false, error: 'widget.id is required' }, 400);
      return true;
    }
    const widgetRecord = widget as Record<string, unknown>;
    const widgetsFile = path.join(stateDir, 'surface-widgets.json');
    const allWidgets = readJsonFile<Array<Record<string, unknown>>>(widgetsFile, []);
    const idx = allWidgets.findIndex((w) => w.id === id);
    if (idx >= 0) {
      allWidgets[idx] = { ...allWidgets[idx], ...widgetRecord };
    } else {
      allWidgets.push(widgetRecord);
    }
    writeJsonFileAtomic(widgetsFile, allWidgets);
    ctx.writeJson(res, { ok: true, widget: widgetRecord }, 200);
    return true;
  }

  if (pathname === '/api/surface/widgets/pin' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const widgetId = typeof body?.widgetId === 'string' ? body.widgetId.trim() : '';
    const pinned = body?.pinned !== false;
    if (!widgetId) {
      ctx.writeJson(res, { ok: false, error: 'widgetId is required' }, 400);
      return true;
    }
    const widgetsFile = path.join(stateDir, 'surface-widgets.json');
    const allWidgets = readJsonFile<Array<Record<string, unknown>>>(widgetsFile, []);
    const idx = allWidgets.findIndex((w) => w.id === widgetId);
    if (idx >= 0) {
      allWidgets[idx] = { ...allWidgets[idx], pinned, updatedAt: Date.now() };
      writeJsonFileAtomic(widgetsFile, allWidgets);
    }
    ctx.writeJson(res, { ok: true, widgetId, pinned }, 200);
    return true;
  }

  if (pathname === '/api/prism/governance/snapshot' && method === 'GET') {
    const gov = getSharedPrismRuntimeGovernance();
    ctx.writeJson(res, {
      ok: true,
      components: gov.listAllComponents(),
      audit: gov.listAuditEntries(),
    }, 200);
    return true;
  }

  if (pathname === '/api/prism/governance/data-functions/invoke' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const functionId = typeof body?.functionId === 'string' ? body.functionId.trim() : '';
    const args = (body?.args && typeof body.args === 'object' ? body.args : {}) as Record<string, unknown>;
    if (!functionId) {
      ctx.writeJson(res, { ok: false, error: 'functionId is required' }, 400);
      return true;
    }
    const gov = getSharedPrismRuntimeGovernance();
    const result = await gov.invokeDataFunction(functionId, args, {
      workspaceId: typeof body?.workspaceId === 'string' ? body.workspaceId : 'default',
      agentId: typeof body?.agentId === 'string' ? body.agentId : 'operator',
      sessionId: typeof body?.sessionId === 'string' ? body.sessionId : 'web',
    });
    if (!result.ok) {
      ctx.writeJson(res, { ok: false, error: formatBoundedToolError(result.error) }, 400);
      return true;
    }
    ctx.writeJson(res, result, 200);
    return true;
  }

  if (pathname === '/api/chat/follow-ups' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const svc = new FollowUpSuggestionService();
    const suggestions = await svc.suggestNextTurns({
      userPrompt: typeof body?.userPrompt === 'string' ? body.userPrompt : '',
      assistantReply: typeof body?.assistantReply === 'string' ? body.assistantReply : '',
      maxSuggestions: typeof body?.maxSuggestions === 'number' ? body.maxSuggestions : 3,
    });
    ctx.writeJson(res, { ok: true, suggestions }, 200);
    return true;
  }

  const roomFilesMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/files$/);
  if (roomFilesMatch && (method === 'GET' || method === 'POST' || method === 'DELETE')) {
    const roomId = decodeURIComponent(roomFilesMatch[1]).replace(/[^a-zA-Z0-9_-]/g, '_');
    const filesPath = path.join(stateDir, `room-files-${roomId}.json`);
    const files = readJsonFile<Array<Record<string, unknown>>>(filesPath, []);
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, files }, 200);
      return true;
    }
    if (method === 'POST') {
      const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
      const entry = {
        id: typeof body?.id === 'string' ? body.id : `file_${randomUUID().slice(0, 8)}`,
        name: typeof body?.name === 'string' ? body.name : 'untitled',
        path: typeof body?.path === 'string' ? body.path : '',
        addedAt: new Date().toISOString(),
      };
      const next = [entry, ...files.filter((f) => f.id !== entry.id)];
      writeJsonFileAtomic(filesPath, next);
      ctx.writeJson(res, { ok: true, file: entry, files: next }, 201);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as { id?: string } | null;
    const idToDelete = url.searchParams.get('id') || body?.id || '';
    const next = files.filter((f) => String(f.id) !== idToDelete);
    writeJsonFileAtomic(filesPath, next);
    ctx.writeJson(res, { ok: true, files: next }, 200);
    return true;
  }

  const roomTablesMatch = pathname.match(/^\/api\/rooms\/([^/]+)\/tables$/);
  if (roomTablesMatch && (method === 'GET' || method === 'POST')) {
    const roomId = decodeURIComponent(roomTablesMatch[1]).replace(/[^a-zA-Z0-9_-]/g, '_');
    const tablesPath = path.join(stateDir, `room-tables-${roomId}.json`);
    const tables = readJsonFile<Array<Record<string, unknown>>>(tablesPath, []);
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, tables }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const entry = {
      id: typeof body?.id === 'string' ? body.id : `tbl_${randomUUID().slice(0, 8)}`,
      name: typeof body?.name === 'string' ? body.name : 'Shared Table',
      columns: Array.isArray(body?.columns) ? body.columns : [],
      rows: Array.isArray(body?.rows) ? body.rows : [],
      updatedAt: new Date().toISOString(),
    };
    const next = [entry, ...tables.filter((t) => t.id !== entry.id)];
    writeJsonFileAtomic(tablesPath, next);
    ctx.writeJson(res, { ok: true, table: entry, tables: next }, 201);
    return true;
  }

  if (pathname === '/api/runtime/mode' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as {
      mode?: unknown;
      sessionId?: unknown;
      approved?: unknown;
    } | null;
    const normalized = normalizeExecutionMode(body?.mode);
    if (!normalized) {
      const denied: PermissionModeUpdateResult = {
        status: 'denied',
        mode: 'workspace_auto',
        reasonKey: 'runtime.mode.invalid',
      };
      ctx.writeJson(res, { ok: false, ...denied }, 400);
      return true;
    }
    if (normalized === 'full_access' && body?.approved !== true) {
      const pending: PermissionModeUpdateResult = {
        status: 'pending_approval',
        mode: normalized,
        proposalId: `mode-prop-${Date.now().toString(36)}`,
        reasonKey: 'runtime.mode.approval_required',
      };
      ctx.writeJson(res, { ok: true, ...pending }, 202);
      return true;
    }
    const store = getGovernanceSurfaceStateStore(stateDir);
    const sessionKey = typeof body?.sessionId === 'string' && body.sessionId.trim()
      ? body.sessionId.trim()
      : 'default';
    const current = store.getAllowances(path.join(stateDir, 'conversation-allowances.json'));
    store.setAllowances({ ...current, [`mode:${sessionKey}`]: normalized });
    const applied: PermissionModeUpdateResult = {
      status: 'applied',
      mode: normalized,
    };
    ctx.writeJson(res, { ok: true, ...applied }, 200);
    return true;
  }

  if (pathname === '/api/governance/standing-grants' && (method === 'GET' || method === 'POST')) {
    const legacyGrantsFile = path.join(stateDir, 'standing-grants.json');
    const store = getGovernanceSurfaceStateStore(stateDir);
    if (method === 'GET') {
      const grants = store.getStandingGrants(legacyGrantsFile);
      ctx.writeJson(res, { ok: true, grants }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as { grants?: unknown[] } | null;
    const grants = Array.isArray(body?.grants) ? body.grants : [];
    store.setStandingGrants(grants);
    ctx.writeJson(res, { ok: true, grants }, 200);
    return true;
  }

  if (pathname === '/api/governance/allowances' && (method === 'GET' || method === 'POST')) {
    const legacyAllowancesFile = path.join(stateDir, 'conversation-allowances.json');
    const store = getGovernanceSurfaceStateStore(stateDir);
    if (method === 'GET') {
      const allowances = store.getAllowances(legacyAllowancesFile);
      ctx.writeJson(res, { ok: true, allowances }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as { allowances?: Record<string, unknown> } | null;
    const allowances = body?.allowances && typeof body.allowances === 'object' ? body.allowances : {};
    store.setAllowances(allowances);
    ctx.writeJson(res, { ok: true, allowances }, 200);
    return true;
  }

  if (pathname === '/api/machines/policy-and-snapshots' && (method === 'GET' || method === 'POST')) {
    const machinesFile = path.join(stateDir, 'machines-policy-snapshots.json');
    const current = readJsonFile<{ nodePolicies?: Record<string, string>; snapshots?: unknown[] }>(machinesFile, {
      nodePolicies: {},
      snapshots: [],
    });
    if (method === 'GET') {
      ctx.writeJson(res, { ok: true, ...current }, 200);
      return true;
    }
    const body = (await ctx.readJsonBody(req)) as { nodePolicies?: Record<string, string>; snapshots?: unknown[] } | null;
    const next = {
      nodePolicies: body?.nodePolicies && typeof body.nodePolicies === 'object' ? body.nodePolicies : (current.nodePolicies ?? {}),
      snapshots: Array.isArray(body?.snapshots) ? body.snapshots : (current.snapshots ?? []),
    };
    writeJsonFileAtomic(machinesFile, next);
    ctx.writeJson(res, { ok: true, ...next }, 200);
    return true;
  }

  if (pathname === '/api/value-hub/rails' && method === 'GET') {
    const registry = new PluggablePaymentRailRegistry();
    ctx.writeJson(res, { ok: true, rails: registry.list() }, 200);
    return true;
  }

  if (pathname === '/api/value-hub/evaluate' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const service = ServiceRegistry.has(ServiceTokens.ValueHubApprovalIntegrationService)
      ? ServiceRegistry.get<ValueHubApprovalIntegrationService>(ServiceTokens.ValueHubApprovalIntegrationService)
      : null;
    if (!service) {
      ctx.writeJson(res, { ok: false, error: 'ValueHubApprovalIntegrationService not registered.' }, 503);
      return true;
    }
    const intent = {
      intentId: typeof body?.intentId === 'string' ? body.intentId : randomUUID(),
      personaId: typeof body?.personaId === 'string' ? body.personaId : 'operator',
      rail: (typeof body?.rail === 'string' ? body.rail : 'paper') as 'pix' | 'virtual_card' | 'paper',
      amount: typeof body?.amount === 'number' ? body.amount : 0,
      currency: typeof body?.currency === 'string' ? body.currency : 'USD',
      recipientOrMerchant: typeof body?.recipient === 'string' ? body.recipient : 'unknown',
      description: typeof body?.description === 'string' ? body.description : 'Value Hub request',
      requestedAt: new Date().toISOString(),
    };
    const result = await service.evaluateAndRoute(intent as never, (body?.bucket ?? null) as never);
    ctx.writeJson(res, { ok: true, result }, 200);
    return true;
  }

  if (pathname === '/api/sessions/events/derive' && method === 'GET') {
    const sessionId = url.searchParams.get('sessionId')?.trim() || '';
    if (!sessionId) {
      ctx.writeJson(res, { ok: false, error: 'sessionId is required' }, 400);
      return true;
    }
    const log = getSharedSessionEventLog(path.join(stateDir, 'session-events'));
    ctx.writeJson(res, { ok: true, messages: log.deriveConversationMessages(sessionId) }, 200);
    return true;
  }

  if (pathname === '/api/sessions/events/append' && method === 'POST') {
    const body = (await ctx.readJsonBody(req)) as Record<string, unknown> | null;
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
    const kind = typeof body?.kind === 'string' ? body.kind.trim() : '';
    const messageId = typeof body?.messageId === 'string' ? body.messageId.trim() : '';
    if (!sessionId || !kind || !messageId) {
      ctx.writeJson(res, { ok: false, error: 'sessionId, kind, and messageId are required' }, 400);
      return true;
    }
    const log = getSharedSessionEventLog(path.join(stateDir, 'session-events'));
    if (kind === 'turn.user') {
      const event = log.append(sessionId, { kind: 'turn.user', messageId, content: String(body?.content ?? '') });
      ctx.writeJson(res, { ok: true, event }, 200);
      return true;
    }
    if (kind === 'turn.assistant_delta') {
      const event = log.append(sessionId, { kind: 'turn.assistant_delta', messageId, delta: String(body?.delta ?? '') });
      ctx.writeJson(res, { ok: true, event }, 200);
      return true;
    }
    if (kind === 'turn.assistant_complete') {
      const event = log.append(sessionId, { kind: 'turn.assistant_complete', messageId, content: String(body?.content ?? '') });
      ctx.writeJson(res, { ok: true, event }, 200);
      return true;
    }
    ctx.writeJson(res, { ok: false, error: `Unsupported event kind: ${kind}` }, 400);
    return true;
  }

  return false;
}
