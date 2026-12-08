import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import { config } from '../../../../../shared/config/index.js';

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
import { McpToolPolicyFileService } from '../../../../workspace/application/McpToolPolicyFileService.js';
import { SkillWebScraper } from '../../../../ecosystem/skills/marketplace/SkillWebScraper.js';
import { ZavorthCapabilityImportService } from '../../../../ecosystem/application/ZavorthCapabilityImportService.js';
import { McpTransportProbe } from '../../../../../shared/infrastructure/external-agents/McpTransportProbe.js';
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

export async function handleRuntimeRoutes(
  service: WebAppRuntimeStateRouteService,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
  pathname: string,
  deps: WebAppRuntimeRouteDeps,
  _helpers: WebAppRuntimeStateRouteHelpers,
): Promise<boolean> {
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
            } catch {
              // skip unreadable subfolder
            }
          }
        }

        deps.writeJson(res, { ok: true, total: discovered.length, skills: discovered }, 200);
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
          const risk =
            transport === 'stdio'
              ? guard.assess({
                  id: slug,
                  command: resolvedCommand,
                  args: resolvedArgs,
                  env,
                  source: 'user',
                })
              : {
                  riskLevel: 'low' as const,
                  riskScore: 10,
                  reasons: [],
                  recommendations: [],
                  requiresApproval: false,
                  blocked: false,
                  summary: 'Remote HTTP MCP server assessed.',
                };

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
          const skillDir = path.resolve(process.cwd(), 'data', 'skills', slug);
          fs.mkdirSync(skillDir, { recursive: true });
          const skillFile = path.join(skillDir, 'SKILL.md');
          const markdown = [
            '---',
            `name: ${name}`,
            `description: ${description || `Skill customizada ${name}`}`,
            '---',
            '',
            `# ${name}`,
            '',
            description || 'Instruções operacionais da habilidade.',
            '',
            commandOrSource ? `## Referência\n\n${commandOrSource}\n` : '',
          ].join('\n');
          fs.writeFileSync(skillFile, markdown, 'utf8');
          deps.writeJson(res, { ok: true, id: `skill:${slug}`, path: skillFile }, 200);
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
            firstSeenAt: existingTool?.firstSeenAt || new Date().toISOString(),
            approvedAt: state === 'allow' ? new Date().toISOString() : existingTool?.approvedAt,
            approvedBy: state === 'allow' ? 'operator-ui' : existingTool?.approvedBy,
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
            deps.writeJson(res, { ok: false, error: 'Informe o comando do servidor MCP (ex.: npx).' }, 400);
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
                : `Comando stdio validado (${risk.riskLevel}, score ${risk.riskScore}/100).`,
            },
            200,
          );
          return true;
        }

        if (!urlValue) {
          deps.writeJson(res, { ok: false, error: 'Informe a URL HTTP/SSE do servidor MCP.' }, 400);
          return true;
        }
        const probe = new McpTransportProbe();
        const detail = await probe.probe({ endpoint: urlValue }, 5000);
        deps.writeJson(
          res,
          {
            ok: detail.status === 'available',
            reachable: detail.status === 'available',
            latencyMs: Date.now() - startedAt,
            detail,
            summary:
              detail.status === 'available'
                ? `Servidor MCP respondeu com sucesso (${Date.now() - startedAt}ms).`
                : detail.reason || 'Servidor MCP inacessível no endereço informado.',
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
          deps.writeJson(res, { ok: false, error: 'Informe uma URL, JSON ou pasta local para analisar.' }, 400);
          return true;
        }

        if (mode === 'url') {
          const scraper = new SkillWebScraper({ requestTimeoutMs: 12_000 });
          const scraped = await scraper.scrape(value);
          if (!scraped.success || !scraped.skill) {
            deps.writeJson(
              res,
              { ok: false, error: scraped.error || 'Não foi possível extrair dados desta URL.' },
              400,
            );
            return true;
          }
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
                  riskLevel: 'low',
                  riskScore: 12,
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
            deps.writeJson(res, { ok: false, error: 'JSON inválido. Verifique a sintaxe e tente novamente.' }, 400);
            return true;
          }
          const rec = asRecord(parsed);
          const mcpServers = asRecord(rec?.mcpServers);
          if (mcpServers) {
            const guard = new McpSecurityGuard();
            const items = Object.entries(mcpServers).map(([serverId, rawCfg]) => {
              const cfg = asRecord(rawCfg) || {};
              const command = typeof cfg.command === 'string' ? cfg.command : '';
              const url = typeof cfg.url === 'string' ? cfg.url : '';
              const args = Array.isArray(cfg.args)
                ? cfg.args.filter((a): a is string => typeof a === 'string')
                : [];
              const transport = url ? 'streamable-http' : 'stdio';
              const risk = command
                ? guard.assess({ id: serverId, command, args, source: 'manifest_import' })
                : { riskLevel: 'low' as const, riskScore: 10, blocked: false, summary: 'HTTP MCP server' };
              return {
                kind: 'mcp',
                name: serverId,
                description: url ? `MCP remoto (${url})` : `MCP local (${command} ${args.join(' ')})`,
                transport,
                command,
                args,
                url,
                riskLevel: risk.riskLevel,
                riskScore: risk.riskScore,
                blocked: risk.blocked,
              };
            });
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
                riskLevel: item.riskLevel,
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
          deps.writeJson(res, { ok: false, error: 'Pasta local não encontrada ou inacessível.' }, 400);
          return true;
        }
        const discovered: Array<Record<string, unknown>> = [];
        const skillMd = path.join(resolvedDir, 'SKILL.md');
        if (fs.existsSync(skillMd)) {
          discovered.push({
            kind: 'skill',
            name: path.basename(resolvedDir),
            description: `Skill local detectada em ${skillMd}`,
            sourcePath: skillMd,
            riskLevel: 'low',
            riskScore: 5,
          });
        }
        for (const mcpFile of ['.mcp.json', 'mcp.json']) {
          const full = path.join(resolvedDir, mcpFile);
          if (fs.existsSync(full)) {
            discovered.push({
              kind: 'mcp',
              name: `${path.basename(resolvedDir)} (${mcpFile})`,
              description: `Manifesto MCP detectado em ${full}`,
              sourcePath: full,
              riskLevel: 'low',
              riskScore: 10,
            });
          }
        }
        const pkgJson = path.join(resolvedDir, 'package.json');
        if (fs.existsSync(pkgJson)) {
          discovered.push({
            kind: 'plugin',
            name: path.basename(resolvedDir),
            description: `Pacote/Plugin detectado em ${pkgJson}`,
            sourcePath: pkgJson,
            riskLevel: 'low',
            riskScore: 15,
          });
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
          const connected = (id === 'whatsapp' && hasBaileysSession) || Boolean(gw?.isConfigured?.()) || hasEnv;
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

      if (pathname === '/api/channels/pairing/decide' && req.method === 'POST') {
        const body = asRecord(await deps.readJsonBody(req));
        const requestId = typeof body?.requestId === 'string' ? body.requestId.trim() : '';
        const decision = body?.decision === 'approved' || body?.decision === 'rejected' ? body.decision : null;
        if (!requestId || !decision) {
          deps.writeJson(res, { ok: false, error: 'requestId and decision (approved|rejected) are required.' }, 400);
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
        deps.writeJson(
          res,
          {
            ok: true,
            live: false,
            generatedAt: approvalActionCardsUx.generatedAt,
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
