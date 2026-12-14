import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import { config, resolveZavorthDataDir } from '../../../../../shared/config/index.js';

import type { WebAppRuntimeRouteDeps } from '../WebAppRuntimeRouteService.js';
import { ZavorthRuntimeReadinessService } from '../../../../../domain/governance/infrastructure/health/ZavorthRuntimeReadinessService.js';
import { ZavorthRuntimeGuidedFixesService } from '../../../../infrastructure/application/ZavorthRuntimeGuidedFixesService.js';
import { ZavorthRuntimeReadinessUxService } from '../../../../../domain/governance/infrastructure/health/ZavorthRuntimeReadinessUxService.js';
import { ZavorthReadyToGoService } from '../../../../../application/services/ZavorthReadyToGoService.js';
import { ZavorthStayOnlineService } from '../../../../../application/services/ZavorthStayOnlineService.js';
import { ZavorthExternalAgentOnboardingService } from '../../../../execution/application/ZavorthExternalAgentOnboardingService.js';
import { getSharedExternalAgentGateway } from '../../../../execution/application/ExternalAgentGatewayCompositionRoot.js';
import { ZavorthCapabilityMeshService } from '../../../../ecosystem/application/ZavorthCapabilityMeshService.js';
import { getChannelPairingService } from '../../../../channels/infrastructure/security/ZavorthChannelPairingService.js';
import { defaultChannelGatewayRegistry } from '../../../../channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { McpManifestWriterService } from '../../../../ecosystem/mcp/McpManifestWriterService.js';
import { McpSecurityGuard } from '../../../../ecosystem/mcp/McpSecurityGuard.js';
import { TemplatesService, type TemplateSelection } from '../../../../templates/TemplatesService.js';
import { McpToolPolicyFileService } from '../../../../workspace/application/McpToolPolicyFileService.js';
import { SkillWebScraper } from '../../../../ecosystem/skills/marketplace/SkillWebScraper.js';
import {
  findUnsafeSkillTextIssue,
  SkillContentScannerService,
} from '../../../../ecosystem/skills/SkillContentScannerService.js';
import { SkillRiskScoringService } from '../../../../ecosystem/skills/SkillRiskScoringService.js';
import { LicensePolicyService } from '../../../../ecosystem/skills/LicensePolicyService.js';
import { SkillRollback } from '../../../../ecosystem/skills/marketplace/SkillRollback.js';
import { handleBackendKernelHttpRequest } from '../../../../ecosystem/plugins/BackendKernelHttpHandler.js';
import { validatePluginBundleDirectory } from '../../../../ecosystem/plugins/PluginBundleValidator.js';
import { assertPublicHttpTargetAllowed } from '../../../../security/EgressGuard.js';
import { safeFetch } from '../../../../security/SafeFetchService.js';
import { ZavorthCapabilityImportService } from '../../../../ecosystem/application/ZavorthCapabilityImportService.js';
import { McpTransportProbe } from '../../../../../shared/infrastructure/external-agents/McpTransportProbe.js';
import { DEFAULT_EXTERNAL_AGENT_PROFILES } from '../../../../../application/external-agents/DefaultExternalAgentProfiles.js';
import { ExternalAgentConnectService } from '../../../../../application/external-agents/ExternalAgentConnectService.js';
import { MultimodalMediaGenerationService } from '../../../../studio/application/MultimodalMediaGenerationService.js';
import { createConfiguredMultimodalMediaService } from '../../../../studio/infrastructure/PluggableMediaAdapters.js';
import { LinkUnderstandingService } from '../../../../retrieval/application/LinkUnderstandingService.js';
import { ExecutionTrajectoryService } from '../../../../observability/application/ExecutionTrajectoryService.js';
import { UnifiedRealtimeTranscriptionService } from '../../../../meeting/application/UnifiedRealtimeTranscriptionService.js';
import { handleDesktopCanonicalApiRoutes } from './DesktopCanonicalApiRoutes.js';
import type { WebAppRuntimeStateRouteService, WebAppRuntimeStateRouteHelpers } from '../WebAppRuntimeStateRouteService.js';
import {
  asRecord,
  isExternalAgentApiApprovalRequested,
  isExternalAgentApiApprovalAccepted,
  normalizeExternalAgentAdapter,
  normalizeExternalAgentPromptMode,
  normalizeExternalAgentIsolation,
  normalizeExternalAgentNetwork,
} from '../WebAppRuntimeStateRouteService.js';
import { logger } from '../../../../../logger.js';

/** Normalizes an operator template selection from a request body; omitted groups mean "all". */
function templateSelectionFromBody(body: Record<string, unknown> | null | undefined): TemplateSelection | undefined {
  const raw = asRecord(body?.selection);
  if (!raw) return undefined;
  const list = (value: unknown): string[] | undefined =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined;
  return {
    skills: list(raw.skills),
    integrations: list(raw.integrations),
    automations: list(raw.automations),
  };
}

export async function handleRuntimeRoutes(
  service: WebAppRuntimeStateRouteService,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  pathname: string,
  deps: WebAppRuntimeRouteDeps,
  _helpers: WebAppRuntimeStateRouteHelpers,
): Promise<boolean> {
      if (pathname === '/api/domain/surface/web/media-proxy' && req.method === 'GET') {
        const targetUrl = String(url.searchParams.get('url') ?? '').trim();
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
          deps.writeJson(res, { error: 'Invalid media URL' }, 400);
          return true;
        }
        try {
          await assertPublicHttpTargetAllowed(targetUrl);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 6000);
          try {
            const upstream = await safeFetch(
              targetUrl,
              {
                method: 'GET',
                headers: {
                  Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                },
                signal: controller.signal,
              },
              { serviceName: 'web media proxy' },
            );
            const contentType = String(upstream.headers.get('content-type') ?? '').toLowerCase();
            if (!upstream.ok || !contentType.startsWith('image/') || contentType.includes('svg')) {
              deps.writeJson(res, { error: 'Upstream image unavailable' }, 502);
              return true;
            }
            const bytes = Buffer.from(await upstream.arrayBuffer());
            if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) {
              deps.writeJson(res, { error: 'Image size out of bounds' }, 502);
              return true;
            }
            res.writeHead(200, {
              'Content-Type': contentType.split(';')[0] || 'image/jpeg',
              'Content-Length': String(bytes.byteLength),
              'Cache-Control': 'public, max-age=300',
              'X-Content-Type-Options': 'nosniff',
            });
            res.end(bytes);
            return true;
          } finally {
            clearTimeout(timer);
          }
        } catch (error: unknown) {
          logger.debug('[WebMediaProxy] failed to proxy image', error);
          deps.writeJson(res, { error: 'Media proxy error' }, 502);
          return true;
        }
      }

      if (
        pathname === '/api/plugins/kernel' ||
        pathname === '/api/plugins/kernel/health' ||
        pathname === '/api/plugins/kernel/toggle' ||
        pathname === '/api/plugins/kernel/reload'
      ) {
        const body =
          req.method === 'POST' ? await deps.readJsonBody(req).catch(() => ({})) : undefined;
        const result = handleBackendKernelHttpRequest(req.method || 'GET', pathname, body);
        deps.writeJson(res, result.body, result.status);
        return true;
      }

      if (pathname === '/api/marketplace/skills/locks' && req.method === 'GET') {
        const locksFile = path.resolve(process.cwd(), 'data', 'runtime', 'skill-locks.json');
        let locks: Record<string, boolean> = {};
        if (fs.existsSync(locksFile)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(locksFile, 'utf8'));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              locks = parsed as Record<string, boolean>;
            }
          } catch {
            locks = {};
          }
        }
        deps.writeJson(res, { ok: true, locks }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/skills/lock' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const skillId = typeof body?.skillId === 'string' ? body.skillId.trim() : '';
        const locked = Boolean(body?.locked);
        if (!skillId) {
          deps.writeJson(res, { ok: false, error: 'skillId is required.' }, 400);
          return true;
        }
        const locksFile = path.resolve(process.cwd(), 'data', 'runtime', 'skill-locks.json');
        fs.mkdirSync(path.dirname(locksFile), { recursive: true });
        let locks: Record<string, boolean> = {};
        if (fs.existsSync(locksFile)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(locksFile, 'utf8'));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              locks = parsed as Record<string, boolean>;
            }
          } catch {
            locks = {};
          }
        }
        locks[skillId] = locked;
        fs.writeFileSync(locksFile, JSON.stringify(locks, null, 2), 'utf8');
        deps.writeJson(res, { ok: true, skillId, locked }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/skills/save' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const skillId = typeof body?.skillId === 'string' ? body.skillId.trim() : '';
        const content = typeof body?.content === 'string' ? body.content : '';
        if (!skillId || !content.trim()) {
          deps.writeJson(res, { ok: false, error: 'skillId and content are required.' }, 400);
          return true;
        }
        const locksFile = path.resolve(process.cwd(), 'data', 'runtime', 'skill-locks.json');
        if (fs.existsSync(locksFile)) {
          try {
            const locks = JSON.parse(fs.readFileSync(locksFile, 'utf8')) as Record<string, boolean>;
            if (locks[skillId]) {
              deps.writeJson(res, { ok: false, error: 'Skill is locked. Unlock it before editing.' }, 423);
              return true;
            }
          } catch (error) { logger.debug('ignore corrupt lock file', error); }
        }
        const slug = skillId.replace(/^skill:/i, '').replace(/[^a-zA-Z0-9_-]+/g, '-');
        const candidates = [
          path.resolve(process.cwd(), 'skills', slug, 'SKILL.md'),
          path.resolve(process.cwd(), 'data', 'skills', slug, 'SKILL.md'),
        ];
        const targetPath = candidates.find((p) => fs.existsSync(p)) ?? candidates[1]!;
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, content, 'utf8');
        deps.writeJson(res, { ok: true, skillId, path: targetPath }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/toolsets' && req.method === 'GET') {
        const policyPath = path.resolve(process.cwd(), 'data', 'runtime', 'toolsets-policy.json');
        const defaultToolsets = [
          { id: 'web', label: 'Pesquisa Web & Fetch', description: 'Busca na web, leitura de páginas e extração de dados.', enabled: true },
          { id: 'browser', label: 'Navegador & Automação', description: 'Controle de páginas, cliques, formulários e capturas.', enabled: true },
          { id: 'terminal', label: 'Terminal & Shell', description: 'Execução de comandos locais e processos supervisionados.', enabled: true },
          { id: 'files', label: 'Arquivos & Código', description: 'Leitura, edição, busca e refatoração no workspace.', enabled: true },
          { id: 'vision', label: 'Visão & Tela', description: 'Análise de imagens, capturas de tela e leitura visual.', enabled: true },
          { id: 'voice', label: 'Voz & Live Talk', description: 'Conversa por voz em tempo real (STT/TTS).', enabled: true },
          { id: 'schedule', label: 'Agendamentos & Rotinas', description: 'Tarefas recorrentes, lembretes e automações.', enabled: true },
          { id: 'delegation', label: 'Delegação & Subagentes', description: 'Execução paralela com subagentes especializados.', enabled: true },
          { id: 'memory', label: 'Memória & Contexto', description: 'Memória persistente de longo prazo e grafo de conhecimento.', enabled: true },
        ];
        let overrides: Record<string, boolean> = {};
        if (fs.existsSync(policyPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              overrides = parsed as Record<string, boolean>;
            }
          } catch {
            overrides = {};
          }
        }
        const toolsets = defaultToolsets.map((ts) => ({
          ...ts,
          enabled: typeof overrides[ts.id] === 'boolean' ? overrides[ts.id]! : ts.enabled,
        }));
        deps.writeJson(res, { ok: true, toolsets }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/toolsets' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const toolsetId = typeof body?.toolsetId === 'string' ? body.toolsetId.trim() : '';
        const enabled = Boolean(body?.enabled);
        if (!toolsetId) {
          deps.writeJson(res, { ok: false, error: 'toolsetId is required.' }, 400);
          return true;
        }
        const policyPath = path.resolve(process.cwd(), 'data', 'runtime', 'toolsets-policy.json');
        fs.mkdirSync(path.dirname(policyPath), { recursive: true });
        let overrides: Record<string, boolean> = {};
        if (fs.existsSync(policyPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              overrides = parsed as Record<string, boolean>;
            }
          } catch {
            overrides = {};
          }
        }
        overrides[toolsetId] = enabled;
        fs.writeFileSync(policyPath, JSON.stringify(overrides, null, 2), 'utf8');
        deps.writeJson(res, { ok: true, toolsetId, enabled }, 200);
        return true;
      }

      if (pathname === '/api/external-agents/catalog' && req.method === 'GET') {
        const gateway = getSharedExternalAgentGateway();
        const registeredProfiles = gateway.buildRegistrySnapshot().profiles;
        const registeredById = new Map(registeredProfiles.map((p) => [p.id, p] as const));
        const defaults = DEFAULT_EXTERNAL_AGENT_PROFILES.map((p) => {
          const live = registeredById.get(p.id ?? '');
          return {
            id: p.id,
            label: live?.label ?? p.label,
            adapter: live?.adapter ?? p.adapter ?? 'cli',
            command: live?.command ?? p.command ?? null,
            endpoint: live?.endpoint ?? p.endpoint ?? null,
            isolation: live?.isolation?.kind ?? p.isolation ?? 'local-supervised',
            capabilities: p.allowedCapabilities ?? [],
            enabled: Boolean(live?.liveExecutionEnabled ?? p.enableLive),
            registered: Boolean(live),
            source: live ? 'registered' : 'catalog',
          };
        });
        const customRegistered = registeredProfiles
          .filter((p) => !DEFAULT_EXTERNAL_AGENT_PROFILES.some((d) => d.id === p.id))
          .map((p) => ({
            id: p.id,
            label: p.label,
            adapter: p.adapter ?? 'cli',
            command: p.command ?? null,
            endpoint: p.endpoint ?? null,
            isolation: p.isolation.kind ?? 'local-supervised',
            capabilities: ['task-delegation', 'tool-introspection', 'approvals'],
            enabled: Boolean(p.liveExecutionEnabled),
            registered: true,
            source: 'registered',
          }));
        const extra = [
          {
            id: 'acp-bridge',
            label: 'ACP (Agent Client Protocol)',
            adapter: 'acp',
            command: null,
            endpoint: 'stdio / local-port',
            isolation: 'local-supervised',
            capabilities: ['tool-introspection', 'task-delegation', 'approvals'],
            enabled: true,
            registered: false,
            source: 'protocol',
          },
          {
            id: 'ui-bridge-desktop',
            label: 'Apps Desktop Fechados (UI Bridge)',
            adapter: 'ui-bridge',
            command: null,
            endpoint: 'window-capture',
            isolation: 'local-supervised',
            capabilities: ['screen-read', 'permission-detect', 'response-capture'],
            enabled: true,
            registered: false,
            source: 'protocol',
          },
        ];
        deps.writeJson(res, { ok: true, agents: [...customRegistered, ...defaults, ...extra] }, 200);
        return true;
      }

      if (
        (pathname === '/api/external-agents/probe' || pathname === '/api/external-agents/connect') &&
        req.method === 'POST'
      ) {
        const body = asRecord(await deps.readJsonBody(req));
        const isConnectAction = pathname === '/api/external-agents/connect';
        const agentId = typeof body?.agentId === 'string' ? body.agentId.trim() : '';
        const label = typeof body?.label === 'string' ? body.label.trim() : agentId;
        const command = typeof body?.command === 'string' && body.command.trim() ? body.command.trim() : null;
        const rawArgs = Array.isArray(body?.args)
          ? body.args.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          : null;
        const endpoint = typeof body?.endpoint === 'string' && body.endpoint.trim() ? body.endpoint.trim() : null;
        const adapter = typeof body?.adapter === 'string' ? body.adapter.trim().toLowerCase() : 'cli';
        const isolationRaw = typeof body?.isolation === 'string' ? body.isolation.trim().toLowerCase() : 'local-supervised';
        const isolation: 'local-supervised' | 'wsl' | 'docker' =
          isolationRaw === 'wsl' || isolationRaw === 'docker' ? isolationRaw : 'local-supervised';
        const wslDistro = typeof body?.wslDistro === 'string' && body.wslDistro.trim() ? body.wslDistro.trim() : null;
        const dockerImage = typeof body?.dockerImage === 'string' && body.dockerImage.trim() ? body.dockerImage.trim() : null;
        const root = typeof body?.root === 'string' && body.root.trim() ? body.root.trim() : null;
        const promptModeRaw = typeof body?.promptMode === 'string' ? body.promptMode.trim().toLowerCase() : 'stdin';
        const promptMode: 'stdin' | 'arg' | 'json' =
          promptModeRaw === 'arg' || promptModeRaw === 'json' ? promptModeRaw : 'stdin';
        const consent = body?.consent !== false;
        const approvalGranted = isConnectAction ? body?.approvalGranted === true : false;
        const enableLive = isConnectAction ? body?.enableLive !== false : false;
        const startedAt = Date.now();

        if (!agentId) {
          deps.writeJson(res, { ok: false, error: 'agentId is required.' }, 400);
          return true;
        }

        if (!command && !endpoint && (adapter === 'ui-bridge' || adapter === 'acp')) {
          deps.writeJson(
            res,
            {
              ok: true,
              status: 'preview',
              agentId,
              latencyMs: Date.now() - startedAt,
              accepted: [],
              rejected: [],
              chain: null,
              receipt: null,
              summary:
                adapter === 'ui-bridge'
                  ? 'UI Bridge local pronto para acoplar aplicativos desktop por captura supervisionada de janela.'
                  : 'Informe um comando CLI ou endpoint HTTP/ACP/MCP para negociar o transporte ao vivo.',
            },
            200,
          );
          return true;
        }

        const connectService = new ExternalAgentConnectService({
          gateway: getSharedExternalAgentGateway(),
        });
        const result = await connectService.connect({
          id: agentId,
          label,
          command,
          args: rawArgs,
          endpoint,
          root,
          promptMode,
          isolation,
          wslDistro,
          dockerImage,
          timeoutMs: 6000,
          consent,
          approvalGranted,
          enableLive,
        });
        const latencyMs = Date.now() - startedAt;
        const primary = result.accepted[0] ?? null;
        const resolvedPath = primary?.metadata?.path ?? endpoint ?? null;
        const summary =
          result.status === 'registered'
            ? `Acoplado via ${primary?.kind?.toUpperCase() ?? adapter.toUpperCase()}${resolvedPath ? ` (${resolvedPath})` : ''} em ${latencyMs}ms.`
            : result.status === 'preview'
              ? `Transporte ${primary?.kind?.toUpperCase() ?? adapter.toUpperCase()} verificado${resolvedPath ? ` em ${resolvedPath}` : ''} (${latencyMs}ms). Pronto para aprovar e acoplar.`
              : result.error ?? 'Nenhum transporte alcançável para este agente.';

        deps.writeJson(
          res,
          {
            ok: result.status === 'registered' || result.status === 'preview',
            status: result.status,
            agentId,
            latencyMs,
            resolvedPath,
            accepted: result.accepted,
            rejected: result.rejected,
            chain: result.chain,
            receipt: result.receipt,
            summary,
            error: result.error,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/marketplace/skills' && req.method === 'GET') {
        const roots = [
          { dir: path.resolve(process.cwd(), 'skills'), group: 'system' as const },
          { dir: path.resolve(process.cwd(), 'skill-library'), group: 'system' as const },
          { dir: path.resolve(process.cwd(), 'data', 'skills'), group: 'personal' as const },
        ];
        const discovered: Array<Record<string, unknown>> = [];
        const seenIds = new Set<string>();

        const readSkillFile = (filePath: string, slug: string, group: 'personal' | 'system') => {
          const id = `skill:${slug}`;
          if (seenIds.has(id)) return;
          seenIds.add(id);
          let raw = '';
          try {
            raw = fs.readFileSync(filePath, 'utf8');
          } catch {
            return;
          }
          let name = slug
            .split(/[-_]+/)
            .filter(Boolean)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ');
          let description = `Habilidade nativa ${name}.`;
          const fmMatch = raw.startsWith('---') ? raw.indexOf('\n---', 3) : -1;
          if (fmMatch > 3) {
            const fmLines = raw.slice(3, fmMatch).split('\n');
            for (const line of fmLines) {
              const colon = line.indexOf(':');
              if (colon <= 0) continue;
              const k = line.slice(0, colon).trim().toLowerCase();
              const v = line.slice(colon + 1).trim().replace(/^["']|["']$/g, '');
              if (k === 'name' && v) name = v;
              if (k === 'description' && v) description = v;
            }
          }
          discovered.push({
            id,
            name,
            description,
            category: 'skills',
            section: 'core',
            brandIcon: slug,
            installed: true,
            author: 'Zavorth',
            filterGroup: group,
            instructions: raw.slice(0, 4000),
          });
        };

        for (const root of roots) {
          if (!fs.existsSync(root.dir)) continue;
          let entries: fs.Dirent[] = [];
          try {
            entries = fs.readdirSync(root.dir, { withFileTypes: true });
          } catch {
            continue;
          }
          for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const directSkill = path.join(root.dir, entry.name, 'SKILL.md');
            if (fs.existsSync(directSkill)) {
              readSkillFile(directSkill, entry.name, root.group);
              continue;
            }
            // Check 1 level deeper (e.g. skill-library/<category>/<skill>/SKILL.md)
            try {
              const nested = fs.readdirSync(path.join(root.dir, entry.name), { withFileTypes: true });
              for (const sub of nested) {
                if (!sub.isDirectory()) continue;
                const nestedSkill = path.join(root.dir, entry.name, sub.name, 'SKILL.md');
                if (fs.existsSync(nestedSkill)) {
                  readSkillFile(nestedSkill, sub.name, root.group);
                }
              }
            } catch (error) { logger.debug('skip unreadable subfolder', error); }
          }
        }

        deps.writeJson(
          res,
          {
            ok: true,
            total: discovered.length,
            skills: discovered,
            // Contract alias: desktop marketplace consumers read `entries`.
            entries: discovered,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/marketplace/custom' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const description = typeof body?.description === 'string' ? body.description.trim() : '';
        const kind = typeof body?.kind === 'string' ? body.kind.trim().toLowerCase() : 'mcp';
        const transportRaw = typeof body?.transport === 'string' ? body.transport.trim().toLowerCase() : 'stdio';
        const transport =
          transportRaw === 'streamable-http' || transportRaw === 'sse' ? transportRaw : 'stdio';
        const commandOrSource =
          typeof body?.commandOrSource === 'string'
            ? body.commandOrSource.trim()
            : typeof body?.command === 'string'
              ? body.command.trim()
              : '';
        const urlValue = typeof body?.url === 'string' ? body.url.trim() : '';
        const args = Array.isArray(body?.args)
          ? body.args.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          : [];
        const envRecord = asRecord(body?.env);
        const env: Record<string, string> = {};
        if (envRecord) {
          for (const [k, v] of Object.entries(envRecord)) {
            if (typeof v === 'string' && k.trim()) {
              env[k.trim()] = v;
            }
          }
        }

        if (!name) {
          deps.writeJson(res, { ok: false, error: 'name is required.' }, 400);
          return true;
        }

        const slug =
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || `custom-${Date.now()}`;

        if (kind === 'mcp') {
          let resolvedCommand = commandOrSource;
          let resolvedArgs = args;
          if (transport === 'stdio' && resolvedArgs.length === 0 && resolvedCommand.includes(' ')) {
            const parts = resolvedCommand.split(' ').filter(Boolean);
            resolvedCommand = parts[0] || resolvedCommand;
            resolvedArgs = parts.slice(1);
          }

          const guard = new McpSecurityGuard();
          let risk: {
            riskLevel: 'low' | 'medium' | 'high' | 'critical';
            riskScore: number;
            reasons: string[];
            recommendations: string[];
            requiresApproval: boolean;
            blocked: boolean;
            summary: string;
          };
          if (transport === 'stdio') {
            risk = guard.assess({
              id: slug,
              command: resolvedCommand,
              args: resolvedArgs,
              env,
              source: 'user',
            });
          } else {
            const targetUrl = urlValue || commandOrSource;
            let ssrfError: string | null = null;
            try {
              await assertPublicHttpTargetAllowed(targetUrl, {
                allowHttp: true,
                serviceName: 'McpInstall',
              });
            } catch (err: unknown) {
              ssrfError = err instanceof Error ? err.message : String(err);
            }
            risk = ssrfError
              ? {
                  riskLevel: 'critical',
                  riskScore: 100,
                  reasons: [ssrfError],
                  recommendations: ['Use a public HTTPS endpoint or approve local target explicitly.'],
                  requiresApproval: true,
                  blocked: true,
                  summary: ssrfError,
                }
              : {
                  riskLevel: 'low',
                  riskScore: 10,
                  reasons: [],
                  recommendations: [],
                  requiresApproval: false,
                  blocked: false,
                  summary: 'Remote HTTP MCP server assessed.',
                };
          }

          if (risk.blocked && body?.confirmRisk !== true) {
            deps.writeJson(res, { ok: false, blocked: true, risk, error: risk.summary }, 403);
            return true;
          }

          const writer = new McpManifestWriterService();
          const entry =
            transport === 'stdio'
              ? {
                  id: slug,
                  enabled: true,
                  transport: 'stdio' as const,
                  command: resolvedCommand,
                  args: resolvedArgs,
                  ...(Object.keys(env).length > 0 ? { env } : {}),
                }
              : {
                  id: slug,
                  enabled: true,
                  transport,
                  url: urlValue || commandOrSource,
                };
          const writeRes = writer.writeEntry(entry);
          if (!writeRes.ok) {
            deps.writeJson(res, { ok: false, error: writeRes.error, risk }, 400);
            return true;
          }
          deps.writeJson(res, { ok: true, id: writeRes.id, mode: writeRes.mode, risk }, 200);
          return true;
        }

        if (kind === 'skill') {
          const markdown = [
            '---',
            `name: ${name}`,
            `description: ${description || `Custom skill ${name}`}`,
            '---',
            '',
            `# ${name}`,
            '',
            description || 'Operational instructions for this skill.',
            '',
            commandOrSource ? `## Reference\n\n${commandOrSource}\n` : '',
          ].join('\n');
          const unsafeIssue = findUnsafeSkillTextIssue(markdown);
          if (unsafeIssue && body?.confirmRisk !== true) {
            deps.writeJson(
              res,
              { ok: false, blocked: true, error: unsafeIssue.message, code: unsafeIssue.code },
              403,
            );
            return true;
          }

          const skillDir = path.resolve(process.cwd(), 'data', 'skills', slug);
          let rollbackBackupPath: string | null = null;
          if (fs.existsSync(skillDir)) {
            rollbackBackupPath = new SkillRollback().createBackup(
              skillDir,
              slug,
              `pre-overwrite-${Date.now()}`,
            );
          }
          fs.mkdirSync(skillDir, { recursive: true });
          const skillFile = path.join(skillDir, 'SKILL.md');
          fs.writeFileSync(skillFile, markdown, 'utf8');
          deps.writeJson(
            res,
            { ok: true, id: `skill:${slug}`, path: skillFile, rollbackBackupPath },
            200,
          );
          return true;
        }

        const pluginHazard = findUnsafeSkillTextIssue(`${name}\n${description}\n${commandOrSource}`);
        if (pluginHazard && body?.confirmRisk !== true) {
          deps.writeJson(
            res,
            { ok: false, blocked: true, error: pluginHazard.message, code: pluginHazard.code },
            403,
          );
          return true;
        }

        const customPluginsPath = path.resolve(process.cwd(), 'data', 'runtime', 'custom-plugins.json');
        fs.mkdirSync(path.dirname(customPluginsPath), { recursive: true });
        let existingPlugins: Array<Record<string, unknown>> = [];
        if (fs.existsSync(customPluginsPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(customPluginsPath, 'utf8'));
            if (Array.isArray(parsed)) existingPlugins = parsed as Array<Record<string, unknown>>;
          } catch {
            existingPlugins = [];
          }
        }
        const record = {
          id: `custom-plugin-${slug}`,
          name,
          description: description || 'Custom plugin extension',
          commandOrSource,
          createdAt: new Date().toISOString(),
        };
        const updated = [...existingPlugins.filter((p) => p.id !== record.id), record];
        fs.writeFileSync(customPluginsPath, JSON.stringify(updated, null, 2), 'utf8');
        deps.writeJson(res, { ok: true, id: record.id }, 200);
        return true;
      }

      if (pathname === '/api/templates/catalog' && req.method === 'GET') {
        const templates = new TemplatesService({ env: process.env });
        deps.writeJson(res, { ok: true, entries: templates.listCatalog() }, 200);
        return true;
      }

      if (pathname === '/api/templates/detail' && req.method === 'GET') {
        const id = new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('id') ?? '';
        const templates = new TemplatesService({ env: process.env });
        const def = templates.getTemplate(id);
        if (!def) {
          deps.writeJson(res, { ok: false, error: 'Template not found.' }, 404);
          return true;
        }
        deps.writeJson(res, { ok: true, template: def }, 200);
        return true;
      }

      if (pathname === '/api/templates/add/plan' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const id = typeof body?.id === 'string' ? body.id.trim() : '';
        const templates = new TemplatesService({ env: process.env });
        const plan = await templates.buildPlan(id, templateSelectionFromBody(body));
        if (!plan) {
          deps.writeJson(res, { ok: false, error: 'Template not found.' }, 404);
          return true;
        }
        deps.writeJson(res, { ok: true, plan }, 200);
        return true;
      }

      if (pathname === '/api/templates/add/apply' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const id = typeof body?.id === 'string' ? body.id.trim() : '';
        const templates = new TemplatesService({ env: process.env });
        const result = await templates.apply({
          id,
          agentName: typeof body?.agentName === 'string' ? body.agentName : undefined,
          planIntegrity: typeof body?.planIntegrity === 'string' ? body.planIntegrity : undefined,
          confirmRisk: body?.confirmRisk === true,
          selection: templateSelectionFromBody(body),
        });
        deps.writeJson(res, { ok: result.ok, result }, result.ok ? 200 : 400);
        return true;
      }

      if (pathname === '/api/marketplace/tool-permissions' && req.method === 'GET') {
        const policyService = new McpToolPolicyFileService();
        const doc = policyService.readPolicy();
        const permissions: Record<string, Record<string, 'allow' | 'approval' | 'deny'>> = {};
        for (const allowed of doc.allowlist) {
          const sep = allowed.indexOf(':');
          const serverId = sep > 0 ? allowed.slice(0, sep) : 'mcp';
          const toolId = sep > 0 ? allowed.slice(sep + 1) : allowed;
          permissions[serverId] = { ...(permissions[serverId] || {}), [toolId]: 'allow' };
        }
        for (const [toolKey, entry] of Object.entries(doc.tools || {})) {
          const sep = toolKey.indexOf(':');
          const serverId = sep > 0 ? toolKey.slice(0, sep) : 'mcp';
          const toolId = sep > 0 ? toolKey.slice(sep + 1) : toolKey;
          const mapped: 'allow' | 'approval' | 'deny' =
            entry.status === 'approved'
              ? 'allow'
              : entry.status === 'blocked'
                ? 'deny'
                : 'approval';
          permissions[serverId] = { ...(permissions[serverId] || {}), [toolId]: mapped };
        }
        deps.writeJson(res, { ok: true, profile: doc.profile, permissions }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/tool-permissions' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const itemId = typeof body?.itemId === 'string' ? body.itemId.trim() : '';
        const toolId = typeof body?.toolId === 'string' ? body.toolId.trim() : '';
        const state =
          body?.state === 'allow' || body?.state === 'approval' || body?.state === 'deny'
            ? body.state
            : null;
        if (!itemId || !toolId || !state) {
          deps.writeJson(res, { ok: false, error: 'itemId, toolId, and state (allow|approval|deny) are required.' }, 400);
          return true;
        }
        const fullKey = `${itemId}:${toolId}`;
        const policyService = new McpToolPolicyFileService();
        const current = policyService.readPolicy();
        const nextAllowlist =
          state === 'allow'
            ? Array.from(new Set([...current.allowlist, fullKey]))
            : current.allowlist.filter((entry) => entry !== fullKey);
        const existingTool = current.tools?.[fullKey];
        const nextTools = {
          ...(current.tools || {}),
          [fullKey]: {
            fingerprint: existingTool?.fingerprint || 'manual-policy',
            status:
              state === 'allow'
                ? ('approved' as const)
                : state === 'deny'
                  ? ('blocked' as const)
                  : ('pending_approval' as const),
            lastSeenAt: new Date().toISOString(),
          },
        };
        policyService.savePolicy({
          ...current,
          allowlist: nextAllowlist,
          tools: nextTools,
        });
        deps.writeJson(res, { ok: true, itemId, toolId, state }, 200);
        return true;
      }

      if (pathname === '/api/marketplace/mcp/probe' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const transportRaw = typeof body?.transport === 'string' ? body.transport.trim().toLowerCase() : 'stdio';
        const transport =
          transportRaw === 'streamable-http' || transportRaw === 'sse' ? transportRaw : 'stdio';
        const command = typeof body?.command === 'string' ? body.command.trim() : '';
        const urlValue = typeof body?.url === 'string' ? body.url.trim() : '';
        const args = Array.isArray(body?.args)
          ? body.args.filter((a): a is string => typeof a === 'string')
          : [];
        const startedAt = Date.now();

        if (transport === 'stdio') {
          if (!command) {
            deps.writeJson(res, { ok: false, error: 'Enter the MCP server command (e.g. npx).' }, 400);
            return true;
          }
          const guard = new McpSecurityGuard();
          const risk = guard.assess({ id: 'probe', command, args, source: 'user' });
          deps.writeJson(
            res,
            {
              ok: !risk.blocked,
              reachable: !risk.blocked,
              latencyMs: Date.now() - startedAt,
              risk,
              summary: risk.blocked
                ? risk.summary
                : `stdio command validated (${risk.riskLevel}, score ${risk.riskScore}/100).`,
            },
            200,
          );
          return true;
        }

        if (!urlValue) {
          deps.writeJson(res, { ok: false, error: 'Enter the HTTP/SSE URL of the MCP server.' }, 400);
          return true;
        }
        const probe = new McpTransportProbe();
        const detail = await probe.probe({ kind: 'mcp', endpoint: urlValue }, 5000);
        deps.writeJson(
          res,
          {
            ok: detail.status === 'ok',
            reachable: detail.status === 'ok',
            latencyMs: Date.now() - startedAt,
            detail,
            summary:
              detail.status === 'ok'
                ? `MCP server responded successfully (${Date.now() - startedAt}ms).`
                : detail.error || 'MCP server unreachable at the specified endpoint.',
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/marketplace/ingest' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const mode =
          body?.mode === 'url' || body?.mode === 'json' || body?.mode === 'folder'
            ? body.mode
            : 'url';
        const value = typeof body?.value === 'string' ? body.value.trim() : '';
        if (!value) {
          deps.writeJson(res, { ok: false, error: 'Provide a URL, JSON payload, or local folder path to analyze.' }, 400);
          return true;
        }

        if (mode === 'url') {
          try {
            await assertPublicHttpTargetAllowed(value, {
              allowHttp: true,
              serviceName: 'MarketplaceIngest',
            });
          } catch (err: unknown) {
            deps.writeJson(
              res,
              {
                ok: false,
                blocked: true,
                error: err instanceof Error ? err.message : 'Blocked target URL.',
              },
              403,
            );
            return true;
          }

          const scraper = new SkillWebScraper({ requestTimeoutMs: 12_000 });
          const scraped = await scraper.scrape(value);
          if (!scraped.success || !scraped.skill) {
            deps.writeJson(
              res,
              { ok: false, error: scraped.error || 'Could not extract skill metadata from this URL.' },
              400,
            );
            return true;
          }

          const combinedText = `${scraped.skill.name}\n${scraped.skill.description}\n${scraped.rawContent || ''}`;
          const textHazard = findUnsafeSkillTextIssue(combinedText);
          let blockedInstallTarget = false;
          const unsafeInstallReasons: string[] = [];
          for (const candidateUrl of scraped.skill.installUrls) {
            if (!candidateUrl.url.startsWith('http://') && !candidateUrl.url.startsWith('https://')) {
              continue;
            }
            try {
              await assertPublicHttpTargetAllowed(candidateUrl.url, {
                allowHttp: false,
                serviceName: 'MarketplaceIngest installUrl',
              });
            } catch (err: unknown) {
              blockedInstallTarget = true;
              unsafeInstallReasons.push(err instanceof Error ? err.message : String(err));
            }
          }

          const scoring = new SkillRiskScoringService().assessImport({
            sourceTrust: 'review',
            sourceAllowed: true,
            scanIssues: textHazard
              ? [
                  {
                    severity: 'error',
                    code: textHazard.code,
                    filePath: value,
                    relativePath: 'remote-page',
                    message: textHazard.message,
                  },
                ]
              : [],
            license: null,
            licenseConfidence: 'low',
            licensePolicy: new LicensePolicyService().evaluateClassification({
              license: null,
              confidence: 'low',
            }),
            importableFileCount: 1,
            skippedFileCount: 0,
          });
          const blocked = Boolean(textHazard) || blockedInstallTarget || scoring.level === 'blocked';
          deps.writeJson(
            res,
            {
              ok: true,
              mode: 'url',
              items: [
                {
                  kind: 'skill',
                  name: scraped.skill.name,
                  description: scraped.skill.description,
                  author: scraped.skill.author,
                  sourceUrl: scraped.skill.sourceUrl,
                  installUrls: scraped.skill.installUrls,
                  riskLevel: blocked ? 'critical' : scoring.level,
                  riskScore: blocked ? 100 : scoring.score,
                  blocked,
                  reasons: [...scoring.reasons, ...unsafeInstallReasons],
                },
              ],
            },
            200,
          );
          return true;
        }

        if (mode === 'json') {
          let parsed: unknown;
          try {
            parsed = JSON.parse(value);
          } catch {
            deps.writeJson(res, { ok: false, error: 'Invalid JSON syntax. Verify braces and commas and retry.' }, 400);
            return true;
          }
          const rec = asRecord(parsed);
          const mcpServers = asRecord(rec?.mcpServers);
          if (mcpServers) {
            const guard = new McpSecurityGuard();
            const items = await Promise.all(
              Object.entries(mcpServers).map(async ([serverId, rawCfg]) => {
                const cfg = asRecord(rawCfg) || {};
                const command = typeof cfg.command === 'string' ? cfg.command : '';
                const targetUrl = typeof cfg.url === 'string' ? cfg.url : '';
                const args = Array.isArray(cfg.args)
                  ? cfg.args.filter((a): a is string => typeof a === 'string')
                  : [];
                const transport = targetUrl ? 'streamable-http' : 'stdio';
                let risk: {
                  riskLevel: 'low' | 'medium' | 'high' | 'critical';
                  riskScore: number;
                  blocked: boolean;
                  reasons?: string[];
                };
                if (command) {
                  const assessed = guard.assess({ id: serverId, command, args, source: 'manifest_import' });
                  risk = {
                    riskLevel: assessed.riskLevel,
                    riskScore: assessed.riskScore,
                    blocked: assessed.blocked,
                    reasons: assessed.reasons,
                  };
                } else if (targetUrl) {
                  try {
                    await assertPublicHttpTargetAllowed(targetUrl, {
                      allowHttp: true,
                      serviceName: 'McpManifestIngest',
                    });
                    risk = { riskLevel: 'low', riskScore: 10, blocked: false };
                  } catch (err: unknown) {
                    risk = {
                      riskLevel: 'critical',
                      riskScore: 100,
                      blocked: true,
                      reasons: [err instanceof Error ? err.message : String(err)],
                    };
                  }
                } else {
                  risk = { riskLevel: 'high', riskScore: 75, blocked: true, reasons: ['Missing command or url.'] };
                }
                return {
                  kind: 'mcp',
                  name: serverId,
                  description: targetUrl
                    ? `Remote MCP (${targetUrl})`
                    : `Local MCP (${command} ${args.join(' ')})`,
                  transport,
                  command,
                  args,
                  url: targetUrl,
                  riskLevel: risk.riskLevel,
                  riskScore: risk.riskScore,
                  blocked: risk.blocked,
                };
              }),
            );
            deps.writeJson(res, { ok: true, mode: 'json', format: 'mcpServers', items }, 200);
            return true;
          }

          const importer = new ZavorthCapabilityImportService();
          const snapshot = importer.buildSnapshot({ rawJson: value, includeItems: true });
          deps.writeJson(
            res,
            {
              ok: snapshot.issues.every((i) => i.severity !== 'blocked' && i.severity !== 'error'),
              mode: 'json',
              format: 'capability-manifest',
              items: snapshot.items.map((item) => ({
                kind: item.kind,
                name: item.label || item.id,
                description: item.summary || '',
                riskLevel: item.governance.risk,
              })),
              issues: snapshot.issues,
              receipts: snapshot.receipts,
            },
            200,
          );
          return true;
        }

        // folder mode
        const resolvedDir = path.resolve(value);
        if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
          deps.writeJson(res, { ok: false, error: 'Local folder not found or inaccessible.' }, 400);
          return true;
        }
        const discovered: Array<Record<string, unknown>> = [];
        const skillMd = path.join(resolvedDir, 'SKILL.md');
        if (fs.existsSync(skillMd)) {
          const scan = new SkillContentScannerService().scanSkillDirectory(resolvedDir);
          const assessment = new SkillRiskScoringService().assessImport({
            sourceTrust: 'review',
            sourceAllowed: true,
            scanIssues: scan.issues,
            license: null,
            licenseConfidence: 'low',
            licensePolicy: new LicensePolicyService().evaluateClassification({
              license: null,
              confidence: 'low',
            }),
            importableFileCount: scan.importableFiles.length,
            skippedFileCount: scan.skippedFiles.length,
          });
          const blocked = !scan.safeToImport || assessment.level === 'blocked';
          discovered.push({
            kind: 'skill',
            name: path.basename(resolvedDir),
            description: `Local skill detected at ${skillMd}`,
            sourcePath: skillMd,
            riskLevel: blocked ? 'critical' : assessment.level,
            riskScore: assessment.score,
            blocked,
            reasons: assessment.reasons,
          });
        }
        const mcpGuard = new McpSecurityGuard();
        for (const mcpFile of ['.mcp.json', 'mcp.json']) {
          const full = path.join(resolvedDir, mcpFile);
          if (fs.existsSync(full)) {
            let maxScore = 15;
            let worstLevel: 'low' | 'medium' | 'high' | 'critical' = 'low';
            let anyBlocked = false;
            try {
              const rawMcp = asRecord(JSON.parse(fs.readFileSync(full, 'utf8')));
              const servers = asRecord(rawMcp?.mcpServers);
              if (servers) {
                for (const [srvId, srvRaw] of Object.entries(servers)) {
                  const cfg = asRecord(srvRaw);
                  const cmd = typeof cfg?.command === 'string' ? cfg.command : '';
                  const srvArgs = Array.isArray(cfg?.args)
                    ? cfg.args.filter((a): a is string => typeof a === 'string')
                    : [];
                  if (cmd) {
                    const risk = mcpGuard.assess({ id: srvId, command: cmd, args: srvArgs, source: 'manifest_import' });
                    if (risk.riskScore > maxScore) maxScore = risk.riskScore;
                    if (risk.blocked) {
                      anyBlocked = true;
                      worstLevel = 'critical';
                    } else if (risk.riskLevel === 'high') {
                      worstLevel = 'high';
                    } else if (risk.riskLevel === 'medium' && worstLevel === 'low') {
                      worstLevel = 'medium';
                    }
                  }
                }
              }
            } catch {
              anyBlocked = true;
              maxScore = 100;
              worstLevel = 'critical';
            }
            discovered.push({
              kind: 'mcp',
              name: `${path.basename(resolvedDir)} (${mcpFile})`,
              description: `MCP manifest detected at ${full}`,
              sourcePath: full,
              riskLevel: worstLevel,
              riskScore: maxScore,
              blocked: anyBlocked,
            });
          }
        }
        const pkgJson = path.join(resolvedDir, 'package.json');
        const hasPluginManifest = ['zavorth.plugin.json', 'plugin.json', 'manifest.json'].some((f) =>
          fs.existsSync(path.join(resolvedDir, f)),
        );
        if (hasPluginManifest || fs.existsSync(pkgJson)) {
          if (hasPluginManifest) {
            const bundleValidation = validatePluginBundleDirectory(resolvedDir);
            const blocked = !bundleValidation.valid;
            discovered.push({
              kind: 'plugin',
              name: bundleValidation.manifest?.name || path.basename(resolvedDir),
              description: `Plugin bundle validated (${bundleValidation.issues.length} issue(s)) at ${bundleValidation.manifestPath || resolvedDir}`,
              sourcePath: bundleValidation.manifestPath || pkgJson,
              riskLevel: blocked ? 'critical' : 'low',
              riskScore: blocked ? 100 : 15,
              blocked,
              reasons: bundleValidation.issues.map((issue) => `${issue.code}: ${issue.message}`),
            });
          } else {
            const pkgRaw = fs.readFileSync(pkgJson, 'utf8');
            const pkgHazard = findUnsafeSkillTextIssue(pkgRaw);
            discovered.push({
              kind: 'plugin',
              name: path.basename(resolvedDir),
              description: `Package/Plugin manifest missing zavorth.plugin.json (${pkgJson})`,
              sourcePath: pkgJson,
              riskLevel: pkgHazard ? 'critical' : 'medium',
              riskScore: pkgHazard ? 100 : 40,
              blocked: Boolean(pkgHazard),
              reasons: pkgHazard
                ? [pkgHazard.message]
                : ['Missing zavorth.plugin.json manifest; manual review recommended.'],
            });
          }
        }
        deps.writeJson(res, { ok: true, mode: 'folder', items: discovered }, 200);
        return true;
      }

      if (pathname === '/api/channels/status' && req.method === 'GET') {
        const authCredsPath = path.resolve(process.cwd(), 'data', 'baileys-auth', 'creds.json');
        const hasBaileysSession = fs.existsSync(authCredsPath) && fs.statSync(authCredsPath).size > 10;
        const gateways = defaultChannelGatewayRegistry.listGateways();
        const gatewayById = new Map(gateways.map((gw) => [gw.id.toLowerCase(), gw]));

        const channelEnvChecks: Readonly<Record<string, readonly string[]>> = {
          telegram: ['TELEGRAM_BOT_TOKEN'],
          whatsapp: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_ENABLED'],
          discord: ['DISCORD_BOT_TOKEN', 'DISCORD_TOKEN', 'DISCORD_BRIDGE_ENABLED'],
          slack: ['SLACK_BOT_TOKEN'],
          instagram: ['INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_ENABLED'],
          signal: ['SIGNAL_CLI_HTTP_URL', 'SIGNAL_ACCOUNT_PHONE'],
          teams: ['TEAMS_APP_ID'],
          email: ['EMAIL_IMAP_HOST', 'EMAIL_SMTP_HOST'],
          imessage: ['IMESSAGE_NODE_ID', 'IMESSAGE_ENABLED'],
          x: ['X_BEARER_TOKEN'],
          twilio: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
          matrix: ['MATRIX_ACCESS_TOKEN', 'MATRIX_BASE_URL'],
          'google-chat': ['GOOGLE_CHAT_WEBHOOK_URL'],
          mattermost: ['MATTERMOST_WEBHOOK_URL'],
          line: ['LINE_CHANNEL_ACCESS_TOKEN'],
          feishu: ['FEISHU_WEBHOOK_URL'],
          twitch: ['TWITCH_OAUTH_TOKEN', 'TWITCH_CHANNEL'],
          'nextcloud-talk': ['NEXTCLOUD_TALK_WEBHOOK_URL'],
          'home-assistant': ['HOME_ASSISTANT_URL', 'HOME_ASSISTANT_TOKEN'],
          ntfy: ['NTFY_TOPIC_URL'],
          irc: ['IRC_SERVER', 'IRC_NICK'],
          qq: ['QQ_APP_ID', 'QQ_WEBHOOK_URL'],
          zalo: ['ZALO_ACCESS_TOKEN'],
          wecom: ['WECOM_WEBHOOK_URL'],
          weixin: ['WEIXIN_APP_ID', 'WEIXIN_WEBHOOK_URL'],
          yuanbao: ['YUANBAO_API_KEY', 'YUANBAO_WEBHOOK_URL'],
          sms: ['SMS_PROVIDER_TOKEN'],
          'voice-call': ['VOICE_CALL_WEBHOOK_URL', 'TWILIO_ACCOUNT_SID'],
          'synology-chat': ['SYNOLOGY_CHAT_WEBHOOK_URL'],
          clickclack: ['CLICKCLACK_WEBHOOK_URL'],
          nostr: ['NOSTR_PRIVATE_KEY', 'NOSTR_RELAYS'],
          a2a: ['A2A_ADVERTISED_URL', 'A2A_INBOUND_TOKEN'],
        };

        const channels = Object.entries(channelEnvChecks).map(([id, envKeys]) => {
          const gw = gatewayById.get(id);
          const hasEnv = envKeys.some((key) => Boolean(String(process.env[key] || '').trim()));
          const connected = (id === 'whatsapp' && hasBaileysSession) || Boolean(gw?.resolveConfigured()) || hasEnv;
          return {
            id,
            registered: Boolean(gw) || defaultChannelGatewayRegistry.hasPlatformDescriptor(id),
            configured: connected,
            status: connected ? 'connected' : 'disconnected',
          };
        });

        deps.writeJson(res, { ok: true, channels }, 200);
        return true;
      }

      if (pathname === '/api/channels/configure' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const channelId = typeof body?.channelId === 'string' ? body.channelId.trim().toLowerCase() : '';
        const enabled = typeof body?.enabled === 'boolean' ? body.enabled : true;
        const envVars = asRecord(body?.envVars);

        if (!channelId) {
          deps.writeJson(res, { ok: false, error: 'channelId is required.' }, 400);
          return true;
        }

        const updatedKeys: string[] = [];
        if (envVars) {
          for (const [rawKey, rawVal] of Object.entries(envVars)) {
            const key = rawKey.trim().toUpperCase();
            if (!key || typeof rawVal !== 'string') continue;
            const isValidEnvKey = [...key].every(
              (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === '_',
            );
            if (!isValidEnvKey) continue;
            const trimmedVal = rawVal.trim();
            if (trimmedVal) {
              process.env[key] = trimmedVal;
              updatedKeys.push(key);
            } else if (!enabled) {
              delete process.env[key];
            }
          }
        }

        deps.writeJson(
          res,
          {
            ok: true,
            channelId,
            enabled,
            status: enabled ? 'connected' : 'disconnected',
            updatedKeys,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/channels/whatsapp/status' && req.method === 'GET') {
        const authCredsPath = path.resolve(process.cwd(), 'data', 'baileys-auth', 'creds.json');
        const hasSavedSession = fs.existsSync(authCredsPath) && fs.statSync(authCredsPath).size > 10;
        deps.writeJson(
          res,
          {
            ok: true,
            status: hasSavedSession ? 'connected' : 'disconnected',
            hasSavedSession,
            modes: ['baileys-qr', 'pairing-code', 'cloud-api'],
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/channels/whatsapp/qr' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const mode = body?.mode === 'pairing-code' ? 'pairing-code' : 'baileys-qr';
        const challenge = getChannelPairingService().issuePairingChallenge(60_000);
        deps.writeJson(
          res,
          {
            ok: true,
            mode,
            code: challenge.code,
            qrData: `zavorth:whatsapp:pair:${challenge.code}`,
            expiresAt: challenge.expiresAt,
            ttlSeconds: challenge.ttlSeconds,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/channels/pairing/code' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const rawTtl = typeof body?.ttlMs === 'number' && Number.isFinite(body.ttlMs) ? body.ttlMs : 60_000;
        const challenge = getChannelPairingService().issuePairingChallenge(rawTtl);
        deps.writeJson(res, { ok: true, ...challenge }, 200);
        return true;
      }

      if (pathname === '/api/channels/pairing/pending' && req.method === 'GET') {
        const channelId = url.searchParams.get('channelId') ?? undefined;
        const requests = getChannelPairingService().listPendingRequests(channelId);
        deps.writeJson(res, { ok: true, requests }, 200);
        return true;
      }

      const channelPairingDecisionMatch = pathname.match(
        /^\/api\/channels\/pairing\/requests\/([^/]+)\/decision$/,
      );
      if (channelPairingDecisionMatch && req.method === 'POST') {
        let requestId = '';
        try {
          requestId = decodeURIComponent(channelPairingDecisionMatch[1] ?? '').trim();
        } catch {
          requestId = '';
        }
        const body = asRecord(await deps.readJsonBody(req));
        const bodyRequestId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
        const decision = body?.decision === 'approved' || body?.decision === 'rejected' ? body.decision : null;
        if (!requestId || !decision) {
          deps.writeJson(res, { ok: false, error: 'requestId and decision (approved|rejected) are required.' }, 400);
          return true;
        }
        if (bodyRequestId && bodyRequestId !== requestId) {
          deps.writeJson(res, { ok: false, error: 'requestId in body does not match the request path.' }, 400);
          return true;
        }
        const updated = getChannelPairingService().decidePendingRequest(requestId, decision);
        if (!updated) {
          deps.writeJson(res, { ok: false, error: 'Pairing request not found.' }, 404);
          return true;
        }
        deps.writeJson(res, { ok: true, request: updated }, 200);
        return true;
      }

      if (pathname === '/api/approval-action-cards' && req.method === 'GET') {
        const sensitiveActionFlowUx = service.buildSensitiveActionFlowUxProjection(url);
        const visualReceipts = service.buildVisualReceiptsProjection(url);
        const activeMissionUx = service.buildActiveMissionUxProjection({
          runtimeSnapshot: {},
          sensitiveActionFlowUx,
          visualReceipts,
          providerSelectionUx: {},
          providerPreference: {},
        });
        const approvalActionCardsUx = service.buildApprovalActionCardsUxProjection({
          runtimeSnapshot: {},
          sensitiveActionFlowUx,
          visualReceipts,
          activeMissionUx,
        });
        const cards = Array.isArray(approvalActionCardsUx.cards) ? approvalActionCardsUx.cards : [];
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: approvalActionCardsUx.generatedAt,
            // Flat contract alias: desktop consumers read `cards`/`approvals`.
            cards,
            approvalActionCardsUx,
            safety: approvalActionCardsUx.zavorthControlProjection,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/active-mission' && req.method === 'GET') {
        const sensitiveActionFlowUx = service.buildSensitiveActionFlowUxProjection(url);
        const visualReceipts = service.buildVisualReceiptsProjection(url);
        const providerSelectionUx = await service.buildProviderSelectionProjection(url);
        const providerPreference = await service.buildProviderPreferenceProjection();
        const activeMissionUx = service.buildActiveMissionUxProjection({
          runtimeSnapshot: {},
          sensitiveActionFlowUx,
          visualReceipts,
          providerSelectionUx,
          providerPreference,
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: activeMissionUx.generatedAt,
            activeMissionUx,
            safety: activeMissionUx.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/sensitive-action-flow' && req.method === 'GET') {
        const sensitiveActionFlowUx = service.buildSensitiveActionFlowUxProjection(url);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: sensitiveActionFlowUx.generatedAt,
            sensitiveActionFlowUx,
            safety: asRecord(asRecord(sensitiveActionFlowUx.card)?.safety) || {
              zavorthControlCanExecute: false,
              rawSecretsSerialized: false,
            },
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/readiness' && req.method === 'GET') {
        const userId = String(url.searchParams.get('userId') || 'zavorthControl-operator');
        const sessionId = String(url.searchParams.get('sessionId') || 'zavorthControl-runtime-readiness');
        const readiness = await new ZavorthRuntimeReadinessService().buildSnapshot({
          userId,
          sessionId,
          workspaceHint: config.projectRoot,
        });
        const runtimeReadinessUx = new ZavorthRuntimeReadinessUxService().buildSnapshot(readiness);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: runtimeReadinessUx.generatedAt,
            runtimeReadinessUx,
            readiness: url.searchParams.get('detail') === 'technical' ? readiness : undefined,
            safety: runtimeReadinessUx.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/readiness/fixes' && req.method === 'GET') {
        const userId = String(url.searchParams.get('userId') || 'zavorthControl-operator');
        const sessionId = String(url.searchParams.get('sessionId') || 'zavorthControl-runtime-guided-fixes');
        const readiness = await new ZavorthRuntimeReadinessService().buildSnapshot({
          userId,
          sessionId,
          workspaceHint: config.projectRoot,
        });
        const runtimeGuidedFixes = new ZavorthRuntimeGuidedFixesService().buildSnapshot(readiness);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: runtimeGuidedFixes.generatedAt,
            runtimeGuidedFixes,
            safety: runtimeGuidedFixes.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/ready-to-go' && req.method === 'GET') {
        const refreshProviders = url.searchParams.get('refreshProviders') === 'true';
        const readyToGo = await new ZavorthReadyToGoService().buildSnapshot({
          refreshProviders,
          includeAdvancedProviders: url.searchParams.get('advanced') === 'true',
          userId: String(url.searchParams.get('userId') || 'zavorthControl-operator'),
          sessionId: String(url.searchParams.get('sessionId') || 'zavorthControl-ready-to-go'),
          workspaceHint: config.projectRoot,
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: refreshProviders,
            generatedAt: readyToGo.generatedAt,
            readyToGo,
            safety: readyToGo.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/stay-online' && req.method === 'GET') {
        const refreshProviders = url.searchParams.get('refreshProviders') === 'true';
        const stayOnline = await new ZavorthStayOnlineService().buildSnapshot({
          refreshProviders,
          writeSnapshot: url.searchParams.get('write') === 'true',
          intervalMs: Number(url.searchParams.get('intervalMs') || 0) || undefined,
          userId: String(url.searchParams.get('userId') || 'zavorthControl-operator'),
          sessionId: String(url.searchParams.get('sessionId') || 'zavorthControl-stay-online'),
          workspaceHint: config.projectRoot,
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: refreshProviders,
            generatedAt: stayOnline.generatedAt,
            stayOnline,
            safety: stayOnline.safety,
          },
          200,
        );
        return true;
      }

      const handledCanonical = await handleDesktopCanonicalApiRoutes(req, res, url, {
        dataDir: resolveZavorthDataDir(process.cwd()),
        workspaceRoot: process.cwd(),
        readJsonBody: deps.readJsonBody,
        writeJson: deps.writeJson,
      });
      if (handledCanonical) {
        return true;
      }

      if (pathname === '/api/studio/media/adapters' && req.method === 'GET') {
        const g = globalThis as unknown as { __zavorthMediaService?: MultimodalMediaGenerationService };
        if (!g.__zavorthMediaService) g.__zavorthMediaService = createConfiguredMultimodalMediaService();
        const adapters = g.__zavorthMediaService.listAdapters().map((a) => ({
          id: a.id,
          label: a.label,
          supportedModalities: a.supportedModalities,
          isLocal: a.isLocal,
        }));
        deps.writeJson(res, { ok: true, adapters }, 200);
        return true;
      }

      if (pathname === '/api/studio/media/generate' && req.method === 'POST') {
        const g = globalThis as unknown as { __zavorthMediaService?: MultimodalMediaGenerationService };
        if (!g.__zavorthMediaService) g.__zavorthMediaService = createConfiguredMultimodalMediaService();
        const body = asRecord(await deps.readJsonBody(req));
        try {
          const artifact = await g.__zavorthMediaService.generate(body ?? {});
          deps.writeJson(res, { ok: artifact.status !== 'degraded', artifact }, 200);
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          deps.writeJson(res, { ok: false, error: message }, 400);
        }
        return true;
      }

      if (pathname === '/api/retrieval/link-preview' && req.method === 'POST') {
        const g = globalThis as unknown as { __zavorthLinkService?: LinkUnderstandingService };
        if (!g.__zavorthLinkService) g.__zavorthLinkService = new LinkUnderstandingService();
        const body = asRecord(await deps.readJsonBody(req));
        try {
          const preview = await g.__zavorthLinkService.inspect(body ?? {});
          deps.writeJson(res, preview, 200);
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          deps.writeJson(res, { ok: false, error: message }, 400);
        }
        return true;
      }

      if (pathname === '/api/retrieval/captures' && req.method === 'GET') {
        const g = globalThis as unknown as { __zavorthLinkService?: LinkUnderstandingService };
        if (!g.__zavorthLinkService) g.__zavorthLinkService = new LinkUnderstandingService();
        deps.writeJson(res, { ok: true, captures: g.__zavorthLinkService.listRecentCaptures() }, 200);
        return true;
      }

      if (pathname === '/api/observability/trajectory' && (req.method === 'GET' || req.method === 'POST')) {
        const g = globalThis as unknown as { __zavorthTrajectoryService?: ExecutionTrajectoryService };
        if (!g.__zavorthTrajectoryService) g.__zavorthTrajectoryService = new ExecutionTrajectoryService();
        if (req.method === 'POST') {
          const body = asRecord(await deps.readJsonBody(req));
          const sessionId = typeof body?.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : 'default';
          const label = typeof body?.label === 'string' && body.label.trim() ? body.label.trim() : 'Step';
          const kindRaw = typeof body?.kind === 'string' ? body.kind.trim() : 'tool';
          const kind = (['plan', 'tool', 'agent', 'approval', 'artifact'].includes(kindRaw)
            ? kindRaw
            : 'tool') as 'plan' | 'tool' | 'agent' | 'approval' | 'artifact';
          const node = g.__zavorthTrajectoryService.recordStep({ sessionId, kind, label });
          deps.writeJson(res, { ok: true, node }, 200);
          return true;
        }
        const sessionId = url.searchParams.get('sessionId') || undefined;
        deps.writeJson(
          res,
          {
            ok: true,
            nodes: g.__zavorthTrajectoryService.getTrajectory(sessionId),
            sessionCards: g.__zavorthTrajectoryService.listSessionCards(),
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/transcription/sessions' && (req.method === 'GET' || req.method === 'POST')) {
        const g = globalThis as unknown as { __zavorthTranscriptionService?: UnifiedRealtimeTranscriptionService };
        if (!g.__zavorthTranscriptionService) {
          g.__zavorthTranscriptionService = new UnifiedRealtimeTranscriptionService();
        }
        if (req.method === 'POST') {
          const body = asRecord(await deps.readJsonBody(req));
          if (body?.action === 'stop' && typeof body?.sessionId === 'string') {
            const stopped = g.__zavorthTranscriptionService.stopSession(body.sessionId);
            deps.writeJson(res, { ok: Boolean(stopped), session: stopped }, 200);
            return true;
          }
          const session = g.__zavorthTranscriptionService.startSession(body ?? {});
          deps.writeJson(res, { ok: true, session }, 200);
          return true;
        }
        deps.writeJson(res, { ok: true, sessions: g.__zavorthTranscriptionService.listSessions() }, 200);
        return true;
      }

      if (pathname === '/api/runtime/bot-screen' && (req.method === 'GET' || req.method === 'POST')) {
        const globalStore = globalThis as unknown as {
          __zavorthBotScreenLease?: {
            holder: 'nobody' | 'agent' | 'human';
            activeUrl: string | null;
            updatedAt: string;
          };
        };
        if (!globalStore.__zavorthBotScreenLease) {
          globalStore.__zavorthBotScreenLease = {
            holder: 'nobody',
            activeUrl: null,
            updatedAt: new Date().toISOString(),
          };
        }
        if (req.method === 'POST') {
          const body = asRecord(await deps.readJsonBody(req));
          const action = typeof body?.action === 'string' ? body.action.trim().toLowerCase() : '';
          if (action === 'takeover') {
            globalStore.__zavorthBotScreenLease = {
              holder: 'human',
              activeUrl: globalStore.__zavorthBotScreenLease.activeUrl,
              updatedAt: new Date().toISOString(),
            };
            deps.writeJson(
              res,
              {
                ok: true,
                ...globalStore.__zavorthBotScreenLease,
                summary: 'Operator took control of the live bot screen.',
              },
              200,
            );
            return true;
          }
          if (action === 'handback') {
            globalStore.__zavorthBotScreenLease = {
              holder: 'agent',
              activeUrl: globalStore.__zavorthBotScreenLease.activeUrl,
              updatedAt: new Date().toISOString(),
            };
            deps.writeJson(
              res,
              {
                ok: true,
                ...globalStore.__zavorthBotScreenLease,
                summary: 'Control handed back to the autonomous agent.',
              },
              200,
            );
            return true;
          }
        }
        deps.writeJson(res, { ok: true, ...globalStore.__zavorthBotScreenLease }, 200);
        return true;
      }

      if (pathname === '/api/runtime/external-agent-onboarding' && req.method === 'GET') {
        const onboarding = new ZavorthExternalAgentOnboardingService().buildSnapshot({
          consent: url.searchParams.get('consent') === 'true',
          pathHint: url.searchParams.get('path'),
          approximatePathHint: url.searchParams.get('approxPath') || url.searchParams.get('approximatePath'),
          commandHint: url.searchParams.get('command') || url.searchParams.get('cli'),
          endpointHint: url.searchParams.get('endpoint') || url.searchParams.get('url'),
          requestedBy: url.searchParams.get('requestedBy') || 'zavorthControl-operator',
          maxDepth: Number(url.searchParams.get('maxDepth') || 0) || null,
          writeSnapshot: url.searchParams.get('write') === 'true',
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: onboarding.generatedAt,
            onboarding,
            safety: onboarding.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/external-agent-onboarding' && req.method === 'POST') {
        const body = await deps.readJsonBody(req);
        const onboarding = new ZavorthExternalAgentOnboardingService().buildSnapshot({
          consent: body?.consent === true || body?.readOnlyConsent === true,
          pathHint: String(body?.path || body?.pathHint || '').trim() || null,
          approximatePathHint: String(body?.approxPath || body?.approximatePath || body?.approximatePathHint || '').trim() || null,
          commandHint: String(body?.command || body?.cli || body?.commandHint || '').trim() || null,
          endpointHint: String(body?.endpoint || body?.url || body?.endpointHint || '').trim() || null,
          requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
          maxDepth: Number(body?.maxDepth || 0) || null,
          writeSnapshot: body?.write === true,
        });
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: onboarding.generatedAt,
            onboarding,
            safety: onboarding.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/external-agents' && req.method === 'GET') {
        const gateway = getSharedExternalAgentGateway();
        const registry = gateway.buildRegistrySnapshot();
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: registry.generatedAt,
            registry,
            safety: registry.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/runtime/external-agents' && req.method === 'POST') {
        const body = await deps.readJsonBody(req);
        const gateway = getSharedExternalAgentGateway();
        const action = String(body?.action || body?.kind || '').trim().toLowerCase();
        const approvalRequested = isExternalAgentApiApprovalRequested(body);
        const apiApprovalAccepted = isExternalAgentApiApprovalAccepted(req, body);
        const apiApprovalSafety = {
          apiApprovalAccepted,
          bodyApprovalIgnored: approvalRequested && !apiApprovalAccepted,
          approvalRequiresHeaderToken: true,
        };
        if (action === 'register') {
          const receipt = gateway.registerProfile({
            id: String(body?.id || '').trim() || null,
            label: String(body?.label || '').trim() || null,
            adapter: normalizeExternalAgentAdapter(body?.adapter),
            root: String(body?.root || body?.cwd || '').trim() || null,
            command: String(body?.command || body?.cmd || '').trim() || null,
            args: Array.isArray(body?.args) ? body.args.map((entry: unknown) => String(entry)) : [],
            endpoint: String(body?.endpoint || body?.url || '').trim() || null,
            promptMode: normalizeExternalAgentPromptMode(body?.promptMode),
            enableLive: body?.enableLive === true && apiApprovalAccepted,
            allowRemoteNetwork: body?.allowRemoteNetwork === true && apiApprovalAccepted,
            isolation: normalizeExternalAgentIsolation(body?.isolation || body?.sandbox),
            dockerImage: String(body?.dockerImage || body?.sandboxImage || '').trim() || null,
            wslDistro: String(body?.wslDistro || '').trim() || null,
            workspaceMount: String(body?.workspaceMount || body?.mount || '').trim() || null,
            sandboxWorkdir: String(body?.sandboxWorkdir || body?.containerWorkdir || '').trim() || null,
            network: normalizeExternalAgentNetwork(body?.network),
            readOnlyRoot: body?.readOnlyRoot === true,
            requireStrongIsolation: body?.requireStrongIsolation === true,
            approvalGranted: apiApprovalAccepted,
            requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
            source: 'api',
          });
          deps.writeJson(
            res,
            {
              ok: true,
              live: receipt.execution.liveExecutionPerformed,
              receipt,
              safety: { ...receipt.safety, ...apiApprovalSafety },
            },
            200,
          );
          return true;
        }
        if (action === 'run' || action === 'invoke') {
          const receipt = await gateway.invoke({
            profileId: String(body?.id || body?.profileId || '').trim(),
            prompt: String(body?.prompt || body?.message || '').trim(),
            approvalGranted: apiApprovalAccepted,
            dryRun: body?.dryRun === true || !apiApprovalAccepted,
            timeoutMs: Number(body?.timeoutMs || 0) || null,
            requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
          });
          deps.writeJson(
            res,
            {
              ok: true,
              live: receipt.execution.liveExecutionPerformed,
              receipt,
              safety: { ...receipt.safety, ...apiApprovalSafety },
            },
            200,
          );
          return true;
        }
        deps.writeJson(res, { ok: false, error: 'unknown_external_agent_gateway_action' }, 400);
        return true;
      }

      if (pathname === '/api/runtime/capability-mesh' && req.method === 'GET') {
        const mesh = new ZavorthCapabilityMeshService();
        const snapshot = mesh.buildSnapshot({
          requestText: url.searchParams.get('request') || url.searchParams.get('intent') || '',
          requestedBy: url.searchParams.get('requestedBy') || 'zavorthControl-operator',
          channel: 'zavorthControl',
          preferExternal: url.searchParams.get('preferExternal') === 'true',
          allowExternalAgents: url.searchParams.get('allowExternalAgents') !== 'false',
          allowSkillCreation: url.searchParams.get('allowSkillCreation') !== 'false',
          allowExternalAdaptation: url.searchParams.get('allowExternalAdaptation') !== 'false',
          maxCandidates: Number(url.searchParams.get('maxCandidates') || 0) || null,
        });
        deps.writeJson(res, { ok: true, live: false, generatedAt: snapshot.generatedAt, capabilityMesh: snapshot, safety: snapshot.safety }, 200);
        return true;
      }

      if (pathname === '/api/runtime/capability-mesh' && req.method === 'POST') {
        const body = await deps.readJsonBody(req);
        const mesh = new ZavorthCapabilityMeshService();
        const snapshot = mesh.buildSnapshot({
          requestText: String(body?.request || body?.intent || body?.prompt || '').trim(),
          requestedBy: String(body?.requestedBy || 'zavorthControl-operator').trim(),
          channel: String(body?.channel || 'zavorthControl').trim(),
          preferExternal: body?.preferExternal === true,
          allowExternalAgents: body?.allowExternalAgents !== false,
          allowSkillCreation: body?.allowSkillCreation !== false,
          allowExternalAdaptation: body?.allowExternalAdaptation !== false,
          maxCandidates: Number(body?.maxCandidates || 0) || null,
        });
        deps.writeJson(res, { ok: true, live: false, generatedAt: snapshot.generatedAt, capabilityMesh: snapshot, safety: snapshot.safety }, 200);
        return true;
      }

      if (pathname === '/api/providers/readiness' && req.method === 'GET') {
        if (service.isProviderLiveProbeRequested(url)) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'provider_live_probe_requires_explicit_operator_cli_or_approved_api',
              detail: 'ZavorthControl exposes readiness/projection only. Live provider probes do not run on a normal Control render.',
            },
            403,
          );
          return true;
        }
        const providerCockpit = await service.buildProviderCockpitProjection(url);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: providerCockpit.generatedAt,
            providerCockpit,
            safety: providerCockpit.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/providers/model-catalog' && req.method === 'GET') {
        if (service.isProviderLiveProbeRequested(url)) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'provider_model_catalog_live_probe_requires_explicit_operator_cli_or_approved_api',
              detail: 'zavorthControl renders the provider/model catalog without hidden live calls. Live proof must be triggered explicitly by the operator.',
            },
            403,
          );
          return true;
        }
        const providerModelCatalog = await service.buildProviderModelCatalogProjection(url);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: providerModelCatalog.generatedAt,
            providerModelCatalog,
            safety: providerModelCatalog.safety,
          },
          200,
        );
        return true;
      }

      if (pathname === '/api/providers/activation' && req.method === 'GET') {
        if (service.isProviderLiveProbeRequested(url)) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'provider_activation_live_probe_requires_explicit_operator_cli_or_approved_api',
              detail: 'zavorthControl renders provider activation without hidden live calls. Live proof must be explicitly triggered by the operator.',
            },
            403,
          );
          return true;
        }
        const providerActivation = await service.buildProviderActivationProjection(url);
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: providerActivation.generatedAt,
            providerActivation,
            safety: providerActivation.safety,
          },
          200,
        );
        return true;
      }

  return false;
}
