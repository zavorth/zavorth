#!/usr/bin/env node
/**
 * Live Electron acceptance harness for F2/F3 native surfaces.
 *
 * Composes a real WebAppService + Gateway HTTP/WebSocket host, launches the
 * built Electron application through the current desktop package, verifies
 * live Dynamic Island, Quick Entry, Companion, Pet Overlay, and Wake Indicator
 * IPC surfaces over CDP, and guarantees 0 lingering electron.exe
 * processes on exit.
 *
 * Commands:
 *   node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs
 *   node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs --real-provider
 *   node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs --approvals-only
 *   node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs --approvals-only --hold-for-nvda
 *   node apps/zavorth-desktop/scripts/verify-f3-live-electron.mjs --approvals-only --host-only
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import {
  collectApprovalCardDiagnostics,
  prepareApprovalCardScenarios,
  verifyApprovalCardStates,
} from './approval-card-live-acceptance.mjs';

const require = createRequire(import.meta.url);
if (typeof globalThis.require !== 'function') {
  globalThis.require = require;
}
const WebSocket = require('ws');

const selfFilePath = fileURLToPath(import.meta.url);
if (process.env.ZAVORTH_VERIFY_TSX_READY !== '1') {
  const repoRootForTsconfig = path.resolve(path.dirname(selfFilePath), '../../..');
  const rootTsconfig = path.resolve(repoRootForTsconfig, 'tsconfig.json');
  // Path aliases (@zavorth/config/*) live in tsconfig.base.json since the
  // tsconfig split; tsx resolves paths from the file TSX_TSCONFIG_PATH names,
  // so prefer the base config when it exists.
  const baseTsconfig = path.resolve(repoRootForTsconfig, 'tsconfig.base.json');
  const effectiveTsconfig = fs.existsSync(baseTsconfig) ? baseTsconfig : rootTsconfig;
  try {
    execFileSync(
      process.execPath,
      [...process.execArgv, '--import', 'tsx', selfFilePath, ...process.argv.slice(2)],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          ZAVORTH_VERIFY_TSX_READY: '1',
          TSX_TSCONFIG_PATH: process.env.TSX_TSCONFIG_PATH || effectiveTsconfig,
        },
      },
    );
    process.exit(0);
  } catch (err) {
    const code = typeof err === 'object' && err && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 1;
    process.exit(code);
  }
}

const scriptsDir = path.dirname(selfFilePath);
const desktopRoot = path.resolve(scriptsDir, '..');
const repoRoot = path.resolve(desktopRoot, '../..');

const electronBinary = require(path.join(desktopRoot, 'node_modules', 'electron'));
const mainEntry = path.join(desktopRoot, 'dist-electron', 'main.js');
const distIndex = path.join(desktopRoot, 'dist', 'index.html');
const approvalsOnly = process.argv.includes('--approvals-only');
const hostOnly = process.argv.includes('--host-only');
const studioOnly = process.argv.includes('--studio-only');
const holdForNvda = process.argv.includes('--hold-for-nvda');
const templatesOnly = process.argv.includes('--templates-only');
const useRealProvider = process.argv.includes('--real-provider');
const realProviderModel = process.env.ZAVORTH_LIVE_REAL_MODEL?.trim() || 'gemini-2.5-flash';
const realProviderApiKeyEnv = [
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
].find((name) => Boolean(process.env[name]?.trim()));
if (useRealProvider && approvalsOnly) {
  throw new Error('--real-provider requires the complete Codex and conversation acceptance scenario');
}
if (useRealProvider && !realProviderApiKeyEnv) {
  throw new Error(
    '--real-provider requires GEMINI_API_KEY, GOOGLE_API_KEY, or GOOGLE_GENERATIVE_AI_API_KEY',
  );
}
if ((hostOnly || holdForNvda) && !approvalsOnly) {
  throw new Error('--host-only and --hold-for-nvda require --approvals-only');
}
if (hostOnly && holdForNvda) {
  throw new Error('--host-only cannot be combined with --hold-for-nvda');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function listZavorthTestElectronPids(activeUserDataDir = '') {
  if (process.platform !== 'win32') return [];
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$procs = Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\"",
    'foreach ($p in $procs) {',
    '  $cmd = [string]$p.CommandLine',
    '  if (-not $cmd) { continue }',
    "  $isZavorthTest = ($cmd -match 'zavorth-.*live-electron-')",
    activeUserDataDir
      ? `  if (-not $isZavorthTest) { $isZavorthTest = ($cmd -match [regex]::Escape('${activeUserDataDir.replace(/'/g, "''")}')) }`
      : '',
    '  if (-not $isZavorthTest) { continue }',
    '  $p.ProcessId',
    '}',
  ]
    .filter(Boolean)
    .join('; ');
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
      encoding: 'utf8',
    });
    return out
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

function killPidTree(pid) {
  if (!pid || !Number.isFinite(pid)) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    }
  } catch {
    // Ignore taskkill errors for already-exited trees.
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Already exited.
  }
}

async function startRealWebAppGatewayHost(userDataDir) {
  const authModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'security', 'application', 'ZavorthControlAuthService.ts'),
  ).href;
  const webAppModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'surface', 'application', 'WebAppService.ts'),
  ).href;
  const configModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'shared', 'config', 'index.ts'),
  ).href;
  const cockpitModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'gateway', 'zavorth-gateway-control-socket', 'controlSocketCockpitManage.ts'),
  ).href;
  const providerFactoryModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'providers', 'infrastructure', 'adapters', 'ProviderFactory.ts'),
  ).href;
  const personalizationModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'application', 'services', 'FirstRunPersonalizationService.ts'),
  ).href;
  const approvalModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'gateway', 'application', 'GatewayConversationApprovalService.ts'),
  ).href;
  const onboardingRoutesModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'gateway', 'application', 'ZavorthControlUnifiedOnboardingRoutes.ts'),
  ).href;
  const surfaceRegistryModUrl = pathToFileURL(
    path.join(repoRoot, 'src', 'domain', 'surface', 'application', 'surface-affordance', 'SurfaceProfileRegistry.ts'),
  ).href;

  const dbPath = path.join(userDataDir, 'conversations.sqlite');
  const isolatedHome = path.join(userDataDir, '.zavorth-home');
  const isolatedWorkspace = path.join(userDataDir, 'workspace');
  fs.mkdirSync(isolatedHome, { recursive: true });
  fs.mkdirSync(isolatedWorkspace, { recursive: true });
  process.env.ZAVORTH_HOME = isolatedHome;
  process.env.ZAVORTH_PROJECT_ROOT = isolatedWorkspace;
  process.env.ZAVORTH_GATEWAY_CONVERSATIONS_DB = dbPath;
  process.env.ZAVORTH_GATEWAY_SESSION_GROUPS_FILE = path.join(userDataDir, 'session-groups.json');
  process.env.ZAVORTH_GATEWAY_LOCAL_OWNER_MODE = 'true';
  process.env.ZAVORTH_NO_RESPAWN = '1';
  process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
  process.env.ZAVORTH_LOOPBACK_LIVE_KEY = 'loopback-live-acceptance-key';

  // Local OpenAI-compatible HTTP LLM server on loopback for real grounded Codex, artifact synthesis, and attachment evaluation.
  const llmServer = http.createServer(async (req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'zavorth-loopback-live' }] }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let parsedBody = {};
    try {
      parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      parsedBody = {};
    }
    const messages = Array.isArray(parsedBody.messages) ? parsedBody.messages : [];
    const sysText = messages.filter((m) => m.role === 'system').map((m) => String(m.content || '')).join('\n');
    const userText = messages.filter((m) => m.role === 'user').map((m) => String(m.content || '')).join('\n');
    const allText = `${sysText}\n${userText}`;

    let reply = 'Grounded response referencing Zavorth live Codex source grounding text [1].';
    if (allText.includes('ZAVORTH_LIVE_ATTACHMENT_SECRET_77')) {
      reply = 'Verified recipient attachment live-acceptance.txt with secret marker ZAVORTH_LIVE_ATTACHMENT_SECRET_77.';
    } else if (sysText.includes('Zavorth Studio Universal Visual Engine')) {
      reply = [
        '<!doctype html>',
        '<html lang="en">',
        '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">',
        '<title>Live Studio Acceptance</title></head>',
        '<body style="margin:0;background:#0f1117;color:#f5f5f4;font-family:system-ui;padding:24px">',
        '<h1 data-zv-id="live-studio-heading">Live Studio Acceptance</h1>',
        '<p>Generated by the live Electron acceptance loopback model.</p>',
        '<button data-zv-id="live-studio-refresh" type="button">Refresh</button>',
        '</body></html>',
      ].join('');
    } else if (sysText.toLowerCase().includes('podcast') || allText.toLowerCase().includes('"turns"')) {
      reply = JSON.stringify({
        title: 'Live Electron Codex Audio Overview',
        turns: [
          {
            speakerId: 'spk-host',
            speakerName: 'Elena',
            text: 'Zavorth live Codex source grounding text is stored in SQLite and CAS.',
          },
          {
            speakerId: 'spk-specialist',
            speakerName: 'Lucas',
            text: 'Audio synthesis produces real RIFF WAVE audio bytes cleanly.',
          },
        ],
      });
    } else if (allText.toLowerCase().includes('mindmap') || allText.toLowerCase().includes('mind_map')) {
      reply = 'mindmap\n  root((LiveCodex))\n    Source["Zavorth live Codex source grounding text [1]"]';
    } else if (allText.toLowerCase().includes('slide_deck') || sysText.toLowerCase().includes('slide')) {
      reply = '# Slide 1: Grounded Architecture [1]\n- Zavorth live Codex source grounding text';
    } else if (allText.toLowerCase().includes('flashcards')) {
      reply = 'Q: What does the Codex source document state? [1]\nA: Zavorth live Codex source grounding text.';
    } else if (allText.toLowerCase().includes('quiz')) {
      reply = '1. What is the key statement in Live Acceptance Source? [1]\n- A) Zavorth live Codex source grounding text';
    } else if (allText.toLowerCase().includes('data_table')) {
      reply = '| Topic | Grounding Fact |\n| --- | --- |\n| Live Source | Zavorth live Codex source grounding text [1] |';
    } else if (userText.includes('Artifact Title:') || allText.toLowerCase().includes('report')) {
      reply = '# Live Codex Grounded Report\n\n- Zavorth live Codex source grounding text [1#L1-L1].';
    } else if (userText.includes('Question:')) {
      reply = 'According to Live Acceptance Source, the archival release key is EMBER-QUARTZ-619 and exactly 17 signed checkpoints are retained [1].';
    }

    if (parsedBody.stream === true) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const id = `chatcmpl-live-${Date.now()}`;
      const model = parsedBody.model || 'zavorth-loopback-live';
      res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: { role: 'assistant', content: reply }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
      res.end('data: [DONE]\n\n');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        id: `chatcmpl-live-${Date.now()}`,
        object: 'chat.completion',
        model: parsedBody.model || 'zavorth-loopback-live',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: reply },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 32, completion_tokens: 24, total_tokens: 56 },
      }),
    );
  });
  if (!useRealProvider) {
    await new Promise((resolve) => llmServer.listen(0, '127.0.0.1', resolve));
  }
  const llmPort = useRealProvider ? null : llmServer.address().port;

  const { config } = await import(configModUrl);
  config.zavorthHome = isolatedHome;
  config.projectRoot = isolatedWorkspace;
  const { ProviderFactory } = await import(providerFactoryModUrl);
  const providerId = useRealProvider
    ? `live-electron-gemini-${Date.now()}`
    : `live-electron-loopback-${Date.now()}`;
  const providerModel = useRealProvider ? realProviderModel : 'zavorth-loopback-live';
  const registered = ProviderFactory.registerEphemeralCustomProvider({
    id: providerId,
    name: useRealProvider ? 'Live Electron Gemini Provider' : 'Live Electron Loopback Provider',
    baseUrl: useRealProvider
      ? 'https://generativelanguage.googleapis.com/v1beta/openai'
      : `http://127.0.0.1:${llmPort}/v1`,
    apiKeyEnv: useRealProvider ? realProviderApiKeyEnv : 'ZAVORTH_LOOPBACK_LIVE_KEY',
    defaultModel: providerModel,
    models: [providerModel],
  });
  assert.equal(registered, true, 'Live acceptance provider registration must succeed');
  config.llmProvider = providerId;
  process.env.ZAVORTH_LLM_PROVIDER = providerId;
  process.env.ZAVORTH_MODEL_ID = providerModel;

  const { ZavorthControlAuthService } = await import(authModUrl);
  const { WebAppService } = await import(webAppModUrl);
  const { GatewayCockpitControlHandler } = await import(cockpitModUrl);
  const { FirstRunPersonalizationService } = await import(personalizationModUrl);
  const { ApprovalAmbiguousOutcomeError, ApprovalPreExecutionError } = await import(approvalModUrl);
  const { handleControlUnifiedOnboardingRoutes } = await import(onboardingRoutesModUrl);
  const { registerSurfaceProfile, resetSurfaceProfileRegistryForTests } = await import(surfaceRegistryModUrl);
  new FirstRunPersonalizationService({ projectRoot: isolatedWorkspace }).applyAnswers(
    { userName: 'Operator', preferredAddress: 'Operator' },
    { completeBootstrap: true },
  );

  const auth = new ZavorthControlAuthService();
  const token = String(auth.token || '').trim() || 'zavorth-live-electron-acceptance-token';
  const webApp = new WebAppService(auth);
  webApp.attachRuntime({
    webUserId: 'desktop-acceptance-operator',
    projectRoot: isolatedWorkspace,
    taskManager: {
      getRecentTasks: () => [],
      getRecentTasksByChat: () => [],
      getTask: (taskId) => {
        throw new Error(`Unknown task ${taskId}`);
      },
    },
    permissionService: {
      listRequests: async () => [],
    },
    permissionController: {
      resolvePermissionReference: async (ref) => {
        throw new Error(`Unknown permission ${ref}`);
      },
      shortPermissionId: () => 'perm-short',
      handlePermissionCallback: async () => {},
      handleApproval: async () => {},
      handleRejection: async () => {},
      formatPermissionCreatedMessage: () => 'Permission required',
    },
    workflowRunService: {
      listRuns: () => [],
    },
    parser: {
      parse: (rawMessage) => ({
        command_type: 'chat',
        command_args: rawMessage,
        normalized_message: rawMessage,
        explicit_executor: null,
      }),
    },
    taskOrchestrationController: {
      handleTaskMessage: async () => ({ id: 'task-1', status: 'completed' }),
    },
    workflowController: {
      handleWorkflow: async () => {},
    },
  });
  webApp.start();

  const server = http.createServer((req, res) => {
    const origin = req.headers.host || '127.0.0.1';
    const url = new URL(req.url || '/', `http://${origin}`);
    void (async () => {
      const handledByWebApp = await webApp.handleRequest(req, res, url, url.pathname);
      if (handledByWebApp || res.writableEnded) return;

      const runtimeContext = webApp.composition.runtimeContextBridge;
      const handledByOnboarding = await handleControlUnifiedOnboardingRoutes({
        req,
        res,
        url,
        pathname: url.pathname,
        deps: {
          readJsonBody: runtimeContext.readJsonBody.bind(runtimeContext),
          writeJson: runtimeContext.writeJson.bind(runtimeContext),
        },
      });
      if (handledByOnboarding || res.writableEnded) return;

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    })().catch((error) => {
      if (!res.writableEnded) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      }
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const handled = webApp.handleUpgrade(req, socket, head);
    if (!handled) {
      socket.destroy();
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    port,
    token,
    dbPath,
    providerMode: useRealProvider ? 'real-gemini' : 'deterministic-loopback',
    providerModel,
    httpUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/api/domain/surface/web/gateway/ws`,
    seedTranscriptForRewind: (sessionKey) => {
      const cockpit = new GatewayCockpitControlHandler({ dbPath });
      try {
        const userEntry = cockpit.sessionBranches.appendMessage(sessionKey, {
          role: 'user',
          content: 'Initial prompt for rewind verification',
        });
        const assistantEntry = cockpit.sessionBranches.appendMessage(sessionKey, {
          role: 'assistant',
          content: 'Assistant reply before rewind',
          parentId: userEntry.id,
        });
        return { userEntryId: userEntry.id, assistantEntryId: assistantEntry.id };
      } finally {
        cockpit.close();
      }
    },
    requestApproval: (conversationId, action, actionPayload, executionOutcome) => {
      const deps = webApp.composition.routeDepsFactory.buildGatewayControlSocketDeps();
      const approvalService = deps.conversationApprovalService;
      if (!approvalService) {
        throw new Error('WebAppService composition did not expose conversationApprovalService');
      }
      const executeAuthorizedAction = executionOutcome === 'failed'
        ? async () => {
            throw new ApprovalPreExecutionError('Live acceptance pre-execution failure.');
          }
        : executionOutcome === 'unknown'
          ? async () => {
              throw new ApprovalAmbiguousOutcomeError('Live acceptance ambiguous outcome.');
            }
          : undefined;
      return approvalService.requestApproval(
        {
          userId: 'desktop-acceptance-operator',
          orgId: 'org-personal',
          orgRole: 'owner',
          roles: [],
        },
        {
          conversationId,
          messageId: `msg-approval-${Date.now()}`,
          action,
          actionPayload,
          requestedBy: 'agent-ops',
          requestedTo: 'desktop-acceptance-operator',
          ...(executeAuthorizedAction ? { executeAuthorizedAction } : {}),
        },
      );
    },
    setDesktopProjectionDegraded: (degraded) => {
      if (!degraded) {
        resetSurfaceProfileRegistryForTests();
        return;
      }
      registerSurfaceProfile({
        id: 'desktop',
        channel: 'desktop',
        label: 'Desktop degraded acceptance',
        preset: 'chat-basic',
        overrides: { renderTarget: 'web' },
      });
    },
    close: async () => {
      resetSurfaceProfileRegistryForTests();
      webApp.stop();
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      await Promise.race([
        new Promise((resolve) => server.close(() => resolve())),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
      if (llmServer.listening) {
        if (typeof llmServer.closeAllConnections === 'function') {
          llmServer.closeAllConnections();
        }
        await Promise.race([
          new Promise((resolve) => llmServer.close(() => resolve())),
          new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);
      }
    },
  };
}

function httpGetJson(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs, agent: false, headers: { Connection: 'close' } }, (res) => {
      if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP timeout for ${url}`));
    });
    req.on('error', reject);
  });
}

async function waitForCdpReady(cdpPort, timeoutMs = 60000, requireIsland = true, stderrChunks = null) {
  const deadline = Date.now() + timeoutMs;
  let versionInfo = null;
  let lastError = null;
  let lastSeenTargets = [];
  let lastDiagnosticAt = 0;
  while (Date.now() < deadline) {
    try {
      if (!versionInfo) {
        versionInfo = await httpGetJson(`http://127.0.0.1:${cdpPort}/json/version`);
      }
      const targets = await httpGetJson(`http://127.0.0.1:${cdpPort}/json/list`);
      lastSeenTargets = Array.isArray(targets)
        ? targets.map((target) => ({ type: target?.type, url: String(target?.url || '') }))
        : [];
      const pages = Array.isArray(targets) ? targets.filter((target) => target?.type === 'page') : [];
      if (!requireIsland && pages.length > 0) {
        return versionInfo;
      }
      if (
        pages.some((target) => !String(target.url || '').includes('surface=')) &&
        pages.some((target) => String(target.url || '').includes('surface=island'))
      ) {
        return versionInfo;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (Date.now() - lastDiagnosticAt >= 15000) {
      lastDiagnosticAt = Date.now();
      const line = `[cdp:wait] port=${cdpPort} requireIsland=${requireIsland} versionReady=${Boolean(versionInfo)} targets=${JSON.stringify(lastSeenTargets)} lastError=${String(lastError)}\n`;
      stderrChunks?.push(line);
      console.error('[verify-f3]', line.trim());
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(
    `Timed out waiting for Electron CDP on port ${cdpPort} (requireIsland=${requireIsland}, versionReady=${Boolean(versionInfo)}, targets=${JSON.stringify(lastSeenTargets)}, lastError=${String(lastError)})`,
  );
}

async function verifyLiveGatewayConnection(mainPage) {
  const gatewayState = await mainPage.evaluate(async () => {
    const deadline = Date.now() + 15000;
    let state = await window.zavorthDesktop.ipcInvoke('gateway:get-state');
    while (state !== 'connected' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      state = await window.zavorthDesktop.ipcInvoke('gateway:get-state');
    }
    const sessionsRpc = await window.zavorthDesktop.ipcInvoke('gateway:call', {
      method: 'session.list',
      params: {},
    });
    const codicesRpc = await window.zavorthDesktop.ipcInvoke('gateway:call', {
      method: 'codex.list',
      params: {},
    });
    return { state, sessionsRpc, codicesRpc };
  });
  assert.equal(gatewayState.state, 'connected', 'Electron Gateway IPC client must report connected state');
  const rawSessions = gatewayState.sessionsRpc?.sessions;
  const sessionEntries = Array.isArray(rawSessions)
    ? rawSessions
    : Array.isArray(rawSessions?.entries)
      ? rawSessions.entries
      : null;
  assert.equal(
    Array.isArray(sessionEntries),
    true,
    `gateway:call(session.list) must return session entries array (sessions[] or sessions.entries[]) over live WebSocket, got: ${JSON.stringify(gatewayState.sessionsRpc)}`,
  );
  assert.equal(
    Array.isArray(gatewayState.codicesRpc?.codices),
    true,
    'gateway:call(codex.list) must return { codices: [...] } over live WebSocket',
  );
  return {
    state: gatewayState.state,
    sessionCount: sessionEntries.length,
    codexCount: gatewayState.codicesRpc.codices.length,
  };
}

async function waitForBrowserPage(browser, urlSubstring, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const page = browser
      .contexts()
      .flatMap((ctx) => ctx.pages())
      .find((p) => p.url().includes(urlSubstring));
    if (page) return page;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

async function waitForLocatorText(locator, predicate, label, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  let lastText = '';
  while (Date.now() < deadline) {
    lastText = (await locator.innerText().catch(() => '')).trim();
    if (predicate(lastText)) {
      return lastText;
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  throw new Error(`Timed out waiting for ${label}; last value="${lastText}"`);
}

async function waitForMainBrowserPage(browser, timeoutMs = 40000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const page = browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => !candidate.url().includes('surface='));
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return null;
}

function rendererSurface(page) {
  try {
    return new URL(page.url()).searchParams.get('surface') || 'main';
  } catch {
    return 'unknown';
  }
}

async function captureRendererSnapshot(page, reason, stderrChunks) {
  if (page.isClosed()) return;
  const surface = rendererSurface(page);
  try {
    let timeout;
    const snapshot = await Promise.race([
      page.evaluate(() => ({
        url: location.href,
        readyState: document.readyState,
        rootLength: document.getElementById('root')?.innerHTML.length ?? -1,
        bodyText: document.body?.innerText?.slice(0, 500) || '',
        islandMount: Boolean(document.getElementById('island-mount')),
        skipDialog: Boolean(document.querySelector('[aria-label="Skip"]')),
        introSeen: localStorage.getItem('zavorth-intro-reveal-seen-v1'),
        desktopBridge: Boolean(window.zavorthDesktop),
        skipIntro: window.zavorthDesktop?.skipIntro,
        scripts: [...document.scripts].map((script) => script.src || `inline:${script.textContent?.length || 0}`),
      })),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Renderer snapshot timed out after 5000 ms.')), 5000);
      }),
    ]).finally(() => clearTimeout(timeout));
    const line = `[renderer:${surface}:snapshot:${reason}] ${JSON.stringify(snapshot)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
  } catch (error) {
    const line = `[renderer:${surface}:snapshot:${reason}] ${String(error)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
  }
}

function attachRendererDiagnostics(browser, stderrChunks) {
  const attached = new WeakSet();
  const record = (page, kind, value) => {
    const line = `[renderer:${rendererSurface(page)}:${kind}] ${String(value)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
  };
  const attach = (page) => {
    if (attached.has(page)) return;
    attached.add(page);
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        record(page, `console:${message.type()}`, message.text());
      }
    });
    page.on('pageerror', (error) => record(page, 'pageerror', error?.stack || error));
    page.on('crash', () => record(page, 'crash', 'Renderer process crashed.'));
    page.on('requestfailed', (request) => {
      record(page, 'requestfailed', `${request.method()} ${request.url()} ${request.failure()?.errorText || ''}`);
    });
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) record(page, 'navigated', frame.url());
    });
    page.on('domcontentloaded', () => {
      void captureRendererSnapshot(page, 'domcontentloaded', stderrChunks);
    });
    void captureRendererSnapshot(page, 'attached', stderrChunks);
  };
  for (const context of browser.contexts()) {
    context.on('page', attach);
    for (const page of context.pages()) attach(page);
  }
}

async function verifyLiveFindBar(mainPage) {
  await mainPage.bringToFront();
  if ((await mainPage.locator('[data-testid="titlebar-find-in-page"]').count()) === 0) {
    const returnToWorkspace = mainPage.locator('#workspace-main-content header button').first();
    assert.equal(
      await returnToWorkspace.count(),
      1,
      'FindBar acceptance must be able to leave the auto-opened onboarding surface through its real navigation control',
    );
    await returnToWorkspace.evaluate((element) => {
      if (element instanceof HTMLElement) element.click();
    });
  }
  await mainPage.waitForSelector('[data-testid="titlebar-find-in-page"]', { state: 'attached', timeout: 10000 });
  await mainPage.locator('[data-testid="titlebar-find-in-page"]').evaluate((el) => {
    if (el instanceof HTMLElement) {
      el.click();
    }
  });
  await mainPage.waitForSelector('[data-testid="desktop-find-bar"]', { state: 'visible', timeout: 5000 });
  await mainPage.waitForFunction(
    () => {
      const el = document.querySelector('[data-testid="find-bar-input"]');
      return el instanceof HTMLInputElement && !el.inert && !el.disabled;
    },
    null,
    { timeout: 5000 },
  );

  const input = mainPage.locator('[data-testid="find-bar-input"]');
  const count = mainPage.locator('[data-testid="find-bar-count"]');
  const nextBtn = mainPage.locator('[data-testid="find-bar-next"]');
  const prevBtn = mainPage.locator('[data-testid="find-bar-prev"]');
  const closeBtn = mainPage.locator('[data-testid="find-bar-close"]');

  await input.evaluate((el) => {
    if (el instanceof HTMLElement) el.focus();
  });
  await input.fill('__ZAVORTH_MISSING_FIND_SENTINEL__');
  const missLabel = await waitForLocatorText(
    count,
    (text) => text === '0/0',
    'FindBar missing sentinel count 0/0',
  );
  assert.equal(missLabel, '0/0', 'FindBar must report 0/0 without matching its own input');

  await mainPage.evaluate(() => {
    const existing = document.getElementById('zavorth-findbar-probe');
    if (existing) existing.remove();
    const probe = document.createElement('div');
    probe.id = 'zavorth-findbar-probe';
    probe.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:9999;font-size:12px;';
    probe.textContent = 'ZAVORTH_FINDBAR_PROBE_TOKEN ZAVORTH_FINDBAR_PROBE_TOKEN ZAVORTH_FINDBAR_PROBE_TOKEN';
    // Find is scoped to the active reading surface; a document-wide probe would
    // prove the old native behavior and miss the transcript the user is in.
    (document.querySelector('[data-find-scope]') ?? document.body).appendChild(probe);
  });

  await input.fill('ZAVORTH_FINDBAR_PROBE_TOKEN');
  const initialHit = await waitForLocatorText(
    count,
    (text) => /^1\/[2-9]\d*$/.test(text),
    'FindBar initial match count',
  );
  assert.equal(await nextBtn.isEnabled(), true, 'FindBar next button must be enabled when matches exist');
  assert.equal(await prevBtn.isEnabled(), true, 'FindBar prev button must be enabled when matches exist');

  await nextBtn.evaluate((el) => {
    if (el instanceof HTMLElement) el.click();
  });
  const nextHit = await waitForLocatorText(
    count,
    (text) => /^2\/[2-9]\d*$/.test(text),
    'FindBar next match ordinal',
  );
  await prevBtn.evaluate((el) => {
    if (el instanceof HTMLElement) el.click();
  });
  const prevHit = await waitForLocatorText(
    count,
    (text) => /^1\/[2-9]\d*$/.test(text),
    'FindBar previous match ordinal',
  );

  // Rapidly replace the query to exercise async found-in-page + input.inert boundary.
  const inertSettled = await mainPage.evaluate(async () => {
    const el = document.querySelector('[data-testid="find-bar-input"]');
    if (!(el instanceof HTMLInputElement)) {
      throw new Error('Missing find-bar-input element');
    }
    const setReactInputValue = (target, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(target, value);
      target.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const rapidQueries = ['ZAVORTH_FINDBAR', 'ZAVORTH_FINDBAR_PROBE', '__ZAVORTH_RAPID_MISS__'];
    let observedInert = el.inert;
    for (const q of rapidQueries) {
      setReactInputValue(el, q);
      if (el.inert) observedInert = true;
      await new Promise((r) => setTimeout(r, 25));
    }
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && el.inert) {
      observedInert = true;
      await new Promise((r) => setTimeout(r, 25));
    }
    return { observedInert, settledInert: el.inert };
  });
  assert.equal(inertSettled.settledInert, false, 'FindBar input.inert must settle to false after rapid query replacement');
  const rapidMissLabel = await waitForLocatorText(
    count,
    (text) => text === '0/0',
    'FindBar rapid miss settled count 0/0',
  );

  await mainPage.evaluate(() => {
    document.getElementById('zavorth-findbar-probe')?.remove();
  });
  await closeBtn.evaluate((el) => {
    if (el instanceof HTMLElement) el.click();
  });
  await mainPage.waitForSelector('[data-testid="desktop-find-bar"]', { state: 'detached', timeout: 5000 });

  return {
    missLabel,
    initialHit,
    nextHit,
    prevHit,
    rapidMissLabel,
    settledInert: inertSettled.settledInert,
    observedInert: inertSettled.observedInert,
  };
}

async function verifyLivePtyAndBackendPool(mainPage) {
  const result = await mainPage.evaluate(async () => {
    const api = window.zavorthDesktop;
    const originalLimits = await api.ipcInvoke('zavorth:system:pool-limits-get');
    const clampedLimits = await api.ipcInvoke('zavorth:system:pool-limits-set', {
      maxBackends: 2,
      idleMs: 120000,
    });

    // Spawn 2 concurrent real terminal sessions to saturate the contested maxBackends=2 pool,
    // plus a 3rd overlapping spawn that MUST be rejected cleanly by BackendPoolManager.
    const start1 = await api.ipcInvoke('zavorth:terminal:start', { cols: 80, rows: 24 });
    const start2 = await api.ipcInvoke('zavorth:terminal:start', { cols: 80, rows: 24 });
    let contestedLimitError = null;
    try {
      await api.ipcInvoke('zavorth:terminal:start', { cols: 80, rows: 24 });
    } catch (err) {
      contestedLimitError = err instanceof Error ? err.message : String(err);
    }

    const sessionId = start1?.sessionId;
    const secondSessionId = start2?.sessionId;
    if (!sessionId || typeof sessionId !== 'string' || !secondSessionId || typeof secondSessionId !== 'string') {
      throw new Error('terminal:start did not return valid sessionIds');
    }

    const chunks = [];
    let exitCodeObserved = null;
    const unsubscribe = api.ipcOn(`zavorth:terminal:data:${sessionId}`, (data) => {
      if (typeof data === 'string') {
        chunks.push(data);
      }
    });
    const unsubscribeExit = api.ipcOn(`zavorth:terminal:exit:${sessionId}`, (code) => {
      exitCodeObserved = code;
    });

    try {
      const statusSaturated = await api.ipcInvoke('zavorth:terminal:pool-status');
      const promptDeadline = Date.now() + 8000;
      while (chunks.length === 0 && exitCodeObserved === null && Date.now() < promptDeadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const marker = 'ZAVORTH_PTY_LIVE_OK';
      await api.ipcInvoke('zavorth:terminal:write', {
        sessionId,
        data: `echo ${marker}\r\n`,
      });

      const stripAnsi = (value) =>
        value
          .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
          .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '');

      const deadline = Date.now() + 25000;
      let outputMatched = false;
      let retryCount = 0;
      let nextRetryAt = Date.now() + 6000;
      while (Date.now() < deadline && exitCodeObserved === null) {
        const plain = stripAnsi(chunks.join(''));
        if (plain.includes(marker)) {
          outputMatched = true;
          break;
        }
        if (retryCount < 2 && Date.now() >= nextRetryAt) {
          retryCount += 1;
          nextRetryAt = Date.now() + 6000;
          await api.ipcInvoke('zavorth:terminal:write', {
            sessionId,
            data: `\r\necho ${marker}\r\n`,
          });
        }
        await new Promise((r) => setTimeout(r, 100));
      }

      // Close session 2 and verify slot recovery allows spawning a replacement session cleanly.
      await api.ipcInvoke('zavorth:terminal:close', { sessionId: secondSessionId });
      await new Promise((r) => setTimeout(r, 150));
      const statusAfterOneClose = await api.ipcInvoke('zavorth:terminal:pool-status');
      const start3 = await api.ipcInvoke('zavorth:terminal:start', { cols: 80, rows: 24 });
      await api.ipcInvoke('zavorth:terminal:close', { sessionId: start3.sessionId });
      await api.ipcInvoke('zavorth:terminal:close', { sessionId });
      await new Promise((r) => setTimeout(r, 200));
      const statusAfterClose = await api.ipcInvoke('zavorth:terminal:pool-status');

      return {
        originalLimits,
        clampedLimits,
        sessionId,
        secondSessionId,
        replacedSessionId: start3.sessionId,
        contestedLimitError,
        shell: start1.shell,
        transport: start1.transport ?? 'pty',
        degraded: start1.degraded,
        statusSaturated,
        statusAfterOneClose,
        outputMatched,
        chunkCount: chunks.length,
        exitCodeObserved,
        rawOutputTail: stripAnsi(chunks.join('')).slice(-400),
        statusAfterClose,
      };
    } finally {
      unsubscribe();
      unsubscribeExit();
      await api.ipcInvoke('zavorth:terminal:close', { sessionId }).catch(() => {});
      await api.ipcInvoke('zavorth:terminal:close', { sessionId: secondSessionId }).catch(() => {});
      await api.ipcInvoke('zavorth:system:pool-limits-set', originalLimits);
    }
  });

  assert.equal(result.clampedLimits.maxBackends, 2, 'Pool limits maxBackends=2 must apply cleanly');
  assert.equal(result.statusSaturated.activeCount, 2, 'Saturated terminal pool must track 2 concurrent active sessions');
  assert.ok(
    result.contestedLimitError && result.contestedLimitError.includes('terminal.pool_limit_reached'),
    `Contested 3rd terminal start must fail with terminal.pool_limit_reached, got: ${result.contestedLimitError}`,
  );
  assert.equal(result.statusAfterOneClose.activeCount, 1, 'Closing 1 of 2 sessions must free slot immediately');
  assert.ok(result.replacedSessionId, 'Replacement terminal must succeed after slot release');
  assert.equal(
    result.outputMatched,
    true,
    `PTY write/read must roundtrip live marker output (shell=${result.shell}, transport=${result.transport}, degraded=${result.degraded}, chunks=${result.chunkCount}, exit=${result.exitCodeObserved}, tail=${JSON.stringify(result.rawOutputTail)})`,
  );
  assert.equal(result.statusAfterClose.sessionIds.includes(result.sessionId), false, 'Terminal pool must remove closed sessionId');
  assert.equal(result.statusAfterClose.activeCount, 0, 'Terminal pool activeCount must return to 0 after closing all sessions');

  return {
    shell: result.shell,
    transport: result.transport,
    clampedMaxBackends: result.clampedLimits.maxBackends,
    contestedLimitError: result.contestedLimitError,
    outputMatched: result.outputMatched,
    activeCountAfterClose: result.statusAfterClose.activeCount,
  };
}

async function verifyLiveProfileBackendPool(mainPage) {
  const result = await mainPage.evaluate(async () => {
    const api = window.zavorthDesktop;
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ids = {
      remote: `live-remote-${suffix}`,
      alpha: `live-alpha-${suffix}`,
      saturated: `live-saturated-${suffix}`,
      beta: `live-beta-${suffix}`,
    };
    const originalLimits = await api.ipcInvoke('zavorth:system:pool-limits-get');
    const upsert = async (profileId, kind, managedLocal = false) => {
      const url = kind === 'remote'
        ? 'wss://gateway.example.invalid:443/'
        : 'ws://127.0.0.1:0/';
      const response = await api.ipcInvoke('zavorth:profile:upsert', {
        id: profileId,
        label: profileId,
        url,
        kind,
        ...(managedLocal ? { managedLocal: true } : {}),
      });
      if (!response?.ok) throw new Error(`Failed to register ${profileId}: ${JSON.stringify(response)}`);
    };
    const ensure = (profileId, priority = 'foreground', timeoutMs) =>
      api.ipcInvoke('zavorth:profile:ensure-backend', {
        profileId,
        priority,
        ...(timeoutMs ? { timeoutMs } : {}),
      });
    const stop = (profileId) => api.ipcInvoke('zavorth:profile:stop', { profileId });
    const status = () => api.ipcInvoke('zavorth:system:pool-status');

    try {
      await api.ipcInvoke('zavorth:system:pool-limits-set', { maxBackends: 2, idleMs: 120000 });
      await upsert(ids.remote, 'remote');
      await upsert(ids.alpha, 'local', true);
      await upsert(ids.saturated, 'local', true);
      await upsert(ids.beta, 'local', true);

      const remote = await ensure(ids.remote);
      const alpha = await ensure(ids.alpha, 'background');
      const backgroundTimeout = await ensure(ids.saturated, 'background', 50);
      const backgroundBackoff = await ensure(ids.saturated, 'background', 50);
      const beta = await ensure(ids.beta, 'foreground');
      const contestedStatus = await status();

      await new Promise((resolve) => setTimeout(resolve, 100));
      const touched = await api.ipcInvoke('zavorth:profile:touch', {
        scope: `conn:local::${ids.beta}`,
      });
      await api.ipcInvoke('zavorth:system:pool-limits-set', { maxBackends: 1, idleMs: 120000 });
      const lruDeadline = Date.now() + 10000;
      let lruStatus = await status();
      while (
        (lruStatus.keys.includes(`conn:local::${ids.alpha}`) || lruStatus.activeSlots !== 1) &&
        Date.now() < lruDeadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        lruStatus = await status();
      }

      await stop(ids.beta);
      const afterExitStatus = await status();
      return {
        ids,
        remote,
        alpha,
        backgroundTimeout,
        backgroundBackoff,
        beta,
        contestedStatus,
        touched,
        lruStatus,
        afterExitStatus,
      };
    } finally {
      await Promise.all(Object.values(ids).map((profileId) => stop(profileId).catch(() => {})));
      await api.ipcInvoke('zavorth:system:pool-limits-set', originalLimits);
    }
  });

  assert.equal(result.remote?.ok, true, 'Remote profile ensure must succeed');
  assert.equal(result.remote?.mode, 'remote-descriptor', 'Remote profile must remain a process-less descriptor');
  assert.equal(result.alpha?.ok, true, `Background profile worker must start: ${JSON.stringify(result.alpha)}`);
  assert.equal(result.alpha?.mode, 'local-process', 'Alpha must be a real local worker');
  assert.ok(Number.isInteger(result.alpha?.pid) && result.alpha.pid > 0, 'Alpha must expose its real worker PID');
  assert.match(result.alpha?.url ?? '', /^ws:\/\/127\.0\.0\.1:\d+\/$/, 'Alpha must expose its ready worker WebSocket URL');
  assert.equal(result.backgroundTimeout?.errorCode, 'pool.slot_timeout', 'Second background request must time out behind the reserved foreground slot');
  assert.equal(result.backgroundBackoff?.errorCode, 'pool.background_backoff', 'Repeated background request must honor retry backoff');
  assert.equal(result.beta?.ok, true, `Foreground worker must claim the reserved slot: ${JSON.stringify(result.beta)}`);
  assert.ok(Number.isInteger(result.beta?.pid) && result.beta.pid > 0, 'Beta must expose its real worker PID');
  assert.equal(result.contestedStatus.activeSlots, 2, 'Foreground/background contention must occupy exactly two real slots');
  assert.equal(result.contestedStatus.spawnedCount, 2, 'Pool must track two spawned profile workers');
  assert.equal(result.contestedStatus.descriptorCount >= 1, true, 'Remote descriptor must not consume a local process slot');
  assert.equal(result.touched?.touched, 1, 'Keepalive touch must reach the exact beta worker');
  assert.equal(result.lruStatus.keys.includes(`conn:local::${result.ids.alpha}`), false, 'LRU must evict stale alpha and release its worker');
  assert.equal(result.lruStatus.keys.includes(`conn:local::${result.ids.beta}`), true, 'LRU must preserve keepalive-fresh beta');
  assert.equal(result.lruStatus.keys.includes(`conn:remote::${result.ids.remote}`), true, 'LRU must preserve the process-less remote descriptor');
  assert.equal(result.lruStatus.activeSlots, 1, 'LRU eviction must release alpha slot');
  assert.equal(result.afterExitStatus.keys.includes(`conn:local::${result.ids.beta}`), false, 'Worker exit must remove beta from pool status');
  assert.equal(result.afterExitStatus.activeSlots, 0, 'Worker exit must release the final active slot');

  return {
    remoteDescriptor: result.remote.mode,
    alphaPid: result.alpha.pid,
    betaPid: result.beta.pid,
    backgroundTimeout: result.backgroundTimeout.errorCode,
    backgroundBackoff: result.backgroundBackoff.errorCode,
    contestedActiveSlots: result.contestedStatus.activeSlots,
    descriptorCount: result.contestedStatus.descriptorCount,
    lruEvictedAlpha: !result.lruStatus.keys.includes(`conn:local::${result.ids.alpha}`),
    keepalivePreservedBeta: result.lruStatus.keys.includes(`conn:local::${result.ids.beta}`),
    activeSlotsAfterExit: result.afterExitStatus.activeSlots,
  };
}

async function verifyLiveCodexRpc(mainPage) {
  const codexOutcome = await mainPage.evaluate(async () => {
    const api = window.zavorthDesktop;
    const created = await api.ipcInvoke('gateway:call', {
      method: 'codex.create',
      params: {
        title: 'Live Electron Codex',
        description: 'Live Gateway WS verification',
        scopeMode: 'strict_sources',
        tone: 'executive',
        language: 'en',
      },
    });
    const codexId = created?.codex?.id;
    const listed = await api.ipcInvoke('gateway:call', { method: 'codex.list', params: {} });

    let emptyQueryError = null;
    try {
      await api.ipcInvoke('gateway:call', {
        method: 'codex.query',
        params: { codexId, query: 'Verify strict no-source error' },
      });
    } catch (err) {
      emptyQueryError = err instanceof Error ? err.message : String(err);
    }

    const addedSource = await api.ipcInvoke('gateway:call', {
      method: 'codex.sources.add',
      params: {
        codexId,
        title: 'Live Acceptance Source',
        content: 'Zavorth live Codex source grounding text.\nSQLite WAL and CAS SHA-256 preserve workspace artifacts.\nThe archival release key is EMBER-QUARTZ-619 and exactly 17 signed checkpoints are retained.',
      },
    });

    const answerRes = await api.ipcInvoke('gateway:call', {
      method: 'codex.query',
      params: {
        codexId,
        query: 'Question: Using only Live Acceptance Source, state the exact archival release key and the exact number of signed checkpoints retained. Cite the source.',
      },
    });

    const updatedScope = await api.ipcInvoke('gateway:call', {
      method: 'codex.update',
      params: { codexId, scopeMode: 'sources_and_agent_web' },
    });

    const artifactTypes = [
      'report',
      'slide_deck',
      'mind_map',
      'flashcards',
      'quiz',
      'data_table',
      'audio_overview',
    ];
    const synthesizedArtifacts = [];
    for (const artifactType of artifactTypes) {
      const res = await api.ipcInvoke('gateway:call', {
        method: 'codex.artifacts.synthesize',
        params: { codexId, artifactType, duration: 'short', language: 'en', requireLlm: true },
      });
      synthesizedArtifacts.push({
        artifactType,
        id: res?.artifact?.id ?? null,
        hasContent: Boolean(res?.artifact?.content?.trim()),
        evidenceCount: Array.isArray(res?.artifact?.sourceEvidenceIds) ? res.artifact.sourceEvidenceIds.length : 0,
      });
    }

    const audioArtifact = synthesizedArtifacts.find((a) => a.artifactType === 'audio_overview');
    const fetchedAudio = audioArtifact?.id
      ? await api.ipcInvoke('gateway:call', {
          method: 'codex.artifacts.get',
          params: { codexId, artifactId: audioArtifact.id },
        })
      : null;

    const refetchedCodex = await api.ipcInvoke('gateway:call', {
      method: 'codex.get',
      params: { codexId },
    });

    const deleted = await api.ipcInvoke('gateway:call', {
      method: 'codex.delete',
      params: { codexId },
    });

    return {
      created,
      listed,
      emptyQueryError,
      addedSource,
      answerRes,
      updatedScope,
      synthesizedArtifacts,
      fetchedAudio,
      refetchedArtifactCount: Array.isArray(refetchedCodex?.artifacts) ? refetchedCodex.artifacts.length : 0,
      refetchedSourceCount: Array.isArray(refetchedCodex?.sources) ? refetchedCodex.sources.length : 0,
      deleted,
    };
  });

  const createdId = codexOutcome.created?.codex?.id;
  const sourceId = codexOutcome.addedSource?.source?.id;
  assert.ok(createdId, 'codex.create must return a created workspace id');
  assert.equal(
    Array.isArray(codexOutcome.listed?.codices) && codexOutcome.listed.codices.some((c) => c.id === createdId),
    true,
    'codex.list must include the created workspace',
  );
  assert.ok(codexOutcome.emptyQueryError, 'codex.query without active sources must return an honest backend error');
  assert.ok(sourceId, 'codex.sources.add must persist a real source');

  const assistantMsg = codexOutcome.answerRes?.assistantMessage;
  assert.ok(assistantMsg?.content?.trim(), 'codex.query with active source MUST return a real non-empty grounded LLM answer');
  const citations = Array.isArray(assistantMsg?.citations) ? assistantMsg.citations : [];
  assert.ok(citations.length >= 1, `codex.query MUST return >= 1 citation linking to source, got ${citations.length}`);
  assert.equal(
    citations.some((c) => c.sourceId === sourceId || c.sourceTitle === 'Live Acceptance Source'),
    true,
    'codex.query citations must link directly to Live Acceptance Source',
  );
  if (useRealProvider) {
    assert.ok(
      assistantMsg.content.includes('EMBER-QUARTZ-619') && /\b17\b/.test(assistantMsg.content),
      `Real provider must comprehend both controlled Codex source facts, got: ${assistantMsg.content}`,
    );
  }
  assert.equal(codexOutcome.updatedScope?.codex?.scopeMode, 'sources_and_agent_web', 'codex.update must persist scopeMode switch');

  assert.equal(codexOutcome.synthesizedArtifacts.length, 7, 'All 7 Codex artifact types must synthesize cleanly');
  for (const art of codexOutcome.synthesizedArtifacts) {
    assert.ok(art.id && art.hasContent, `Artifact ${art.artifactType} must synthesize non-empty content`);
    assert.ok(art.evidenceCount >= 1, `Artifact ${art.artifactType} must link source evidence`);
  }

  const audioBase64 = codexOutcome.fetchedAudio?.audioBase64;
  assert.ok(typeof audioBase64 === 'string' && audioBase64.length > 44, 'codex.artifacts.get(audio_overview) must return non-empty audioBase64');
  const audioBytes = Buffer.from(audioBase64, 'base64');
  assert.equal(audioBytes.subarray(0, 4).toString('ascii'), 'RIFF', 'Audio bytes must start with RIFF header');
  assert.equal(audioBytes.subarray(8, 12).toString('ascii'), 'WAVE', 'Audio bytes must contain WAVE format header');
  assert.equal(codexOutcome.refetchedArtifactCount, 7, 'codex.get must persist all 7 synthesized artifacts');
  assert.equal(codexOutcome.refetchedSourceCount, 1, 'codex.get must persist active source');
  assert.equal(codexOutcome.deleted?.deleted, true, 'codex.delete must remove the temporary workspace');

  return {
    createdId,
    emptyQueryError: codexOutcome.emptyQueryError,
    citationCount: citations.length,
    groundedAnswer: assistantMsg.content,
    groundedCitations: citations,
    synthesizedCount: codexOutcome.synthesizedArtifacts.length,
    audioBytes: audioBytes.byteLength,
    audioHeader: audioBytes.subarray(0, 4).toString('ascii'),
    deleted: codexOutcome.deleted?.deleted === true,
  };
}

function sendPhysicalAltSpaceWin32() {
  if (process.platform !== 'win32') return false;
  const script = [
    "$code = '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);'",
    "$kb = Add-Type -MemberDefinition $code -Name 'Win32Keybd' -Namespace 'ZavorthVerify' -PassThru",
    '$kb::keybd_event(0xA4, 0, 0, [UIntPtr]::Zero)',
    'Start-Sleep -Milliseconds 40',
    '$kb::keybd_event(0x20, 0, 0, [UIntPtr]::Zero)',
    'Start-Sleep -Milliseconds 40',
    '$kb::keybd_event(0x20, 0, 2, [UIntPtr]::Zero)',
    'Start-Sleep -Milliseconds 40',
    '$kb::keybd_event(0xA4, 0, 2, [UIntPtr]::Zero)',
  ].join('; ');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function openAuthenticatedGatewayWs(host, queryOrHeaders = {}) {
  const isHeadersOnly = !queryOrHeaders.query;
  const headers = queryOrHeaders.headers ?? (isHeadersOnly ? queryOrHeaders : undefined);
  let targetUrl = host.wsUrl;
  if (!headers || headers.Authorization === undefined) {
    // Device-token or explicit-header WS connection
  }
  const hasAuthHeader = headers && (headers.Authorization || headers['x-zavorth-device-token']);
  if (!hasAuthHeader) {
    const ticketRes = await fetch(`${host.httpUrl}/api/auth/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${host.token}` },
    });
    assert.equal(ticketRes.status, 200, `Ticket request failed with HTTP ${ticketRes.status}`);
    const { ticket } = await ticketRes.json();
    const u = new URL(host.wsUrl);
    u.searchParams.set('ticket', ticket);
    if (queryOrHeaders.query) {
      for (const [k, v] of Object.entries(queryOrHeaders.query)) {
        u.searchParams.set(k, String(v));
      }
    }
    targetUrl = u.toString();
  } else if (queryOrHeaders.query) {
    const u = new URL(host.wsUrl);
    for (const [k, v] of Object.entries(queryOrHeaders.query)) {
      u.searchParams.set(k, String(v));
    }
    targetUrl = u.toString();
  }

  const ws = new WebSocket(targetUrl, headers ? { headers } : undefined);
  let closeInfo = null;
  const closeWaiters = [];
  ws.on('close', (code, reason) => {
    closeInfo = { code, reason: String(reason || '') };
    while (closeWaiters.length > 0) closeWaiters.shift()(closeInfo);
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Gateway WS connect timeout (${targetUrl})`)), 90000);
    const onMsg = (raw) => {
      const frame = JSON.parse(String(raw));
      if (frame.type === 'ready') {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve();
      }
    };
    ws.on('message', onMsg);
    ws.once('unexpected-response', (_req, res) => {
      clearTimeout(timer);
      reject(new Error(`HTTP ${res.statusCode ?? 0}`));
    });
    ws.once('error', (err) => {
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });

  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = `live-rpc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const cleanup = () => {
        clearTimeout(timer);
        ws.off('message', onMessage);
        ws.off('close', onClose);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`RPC timeout for ${method}`));
      }, 90000);
      const onClose = (code) => {
        cleanup();
        reject(new Error(`Gateway WS closed (${code}) during ${method}`));
      };
      const onMessage = (raw) => {
        const frame = JSON.parse(String(raw));
        if (frame.type === 'response' && frame.id === id) {
          cleanup();
          if (frame.ok === true) resolve(frame.result);
          else {
            const err = new Error(frame.error?.message || `RPC ${method} failed`);
            err.code = frame.error?.code;
            reject(err);
          }
        }
      };
      ws.on('message', onMessage);
      ws.once('close', onClose);
      ws.send(JSON.stringify({ id, method, params }));
    });

  return {
    ws,
    rpc,
    close: () => {
      try {
        ws.close();
      } catch {
        // Ignore already closed.
      }
    },
    waitForClose: (timeoutMs = 5000) => {
      if (closeInfo) return Promise.resolve(closeInfo);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for WS close')), timeoutMs);
        closeWaiters.push((info) => {
          clearTimeout(timer);
          resolve(info);
        });
      });
    },
  };
}

async function verifyLiveCockpitRpc(mainPage, host) {
  // Exercise canonical Cockpit 2.1-2.5 end-to-end against real WebAppService owners over authenticated WS:
  const cockpitSessionId = `live-cockpit-session-${Date.now()}`;
  const adminWs = await openAuthenticatedGatewayWs(host, {
    headers: { Authorization: `Bearer ${host.token}` },
    query: { sessionId: cockpitSessionId, replay: 'none' },
  });

  let outcomeSummary;
  try {
    // 2.1 Canonical session creation + real chat.send + session.rewind + branch persistence
    await adminWs.rpc('session.create', { sessionId: cockpitSessionId, replayMode: 'none' });
    await adminWs.rpc('chat.send', { sessionId: cockpitSessionId, message: '/status cockpit turn one' });
    await adminWs.rpc('chat.send', { sessionId: cockpitSessionId, message: '/status cockpit turn two' });
    const historyBefore = await adminWs.rpc('chat.history', { sessionId: cockpitSessionId });
    const msgsBefore =
      historyBefore?.session?.transcript ??
      historyBefore?.session?.messages ??
      historyBefore?.messages ??
      [];
    const secondTurn = msgsBefore.find((m) => String(m.content || '').includes('cockpit turn two'));
    assert.ok(secondTurn?.id, 'Real chat.send transcript must contain second turn for canonical rewind');

    const rewindResult = await adminWs.rpc('session.rewind', {
      sessionKey: cockpitSessionId,
      entryId: secondTurn.id,
      label: 'Live Electron canonical rewind',
    });
    assert.equal(rewindResult?.ok, true, 'session.rewind must succeed on real canonical transcript');
    assert.equal(rewindResult?.rewoundToEntryId, secondTurn.id, 'session.rewind must return target entryId');

    const branchesRes = await adminWs.rpc('session.branches.list', { sessionKey: cockpitSessionId });
    assert.ok(Array.isArray(branchesRes?.branches) && branchesRes.branches.length >= 1, 'session.branches.list must expose persisted branches');

    // 2.2 Device pairing + token rotation + scoped WS authentication + live 4001 disconnect on revoke
    const reqRes = await adminWs.rpc('device.pair.request', {
      deviceId: 'dev-live-electron-1',
      publicKey: 'pk-live-electron-1',
      platform: 'win32',
      role: 'operator',
      scopes: ['operator.read', 'operator.write'],
    });
    await adminWs.rpc('device.pair.approve', { requestId: String(reqRes.requestId) });

    const bootstrapWs = await openAuthenticatedGatewayWs(host, {
      headers: { Authorization: `Bearer ${host.token}` },
      query: { sessionId: cockpitSessionId, callerDeviceId: 'dev-live-electron-1', replay: 'none' },
    });
    const rotated = await bootstrapWs.rpc('device.token.rotate', {
      deviceId: 'dev-live-electron-1',
      role: 'operator',
      scopes: ['operator.read'],
    });
    const deviceToken = String(rotated?.token || '');
    assert.ok(deviceToken.length > 10, 'device.token.rotate must issue in-band token');
    bootstrapWs.close();

    // Verify invalid device token fails closed at HTTP 401
    await assert.rejects(
      () =>
        openAuthenticatedGatewayWs(host, {
          headers: {
            'x-zavorth-device-id': 'dev-live-electron-1',
            'x-zavorth-device-token': 'invalid-device-token',
            'x-zavorth-device-role': 'operator',
            'x-zavorth-device-scopes': 'operator.read',
          },
        }),
      /HTTP 401/,
    );

    // Connect real read-only device socket without control token
    const deviceWs = await openAuthenticatedGatewayWs(host, {
      headers: {
        'x-zavorth-device-id': 'dev-live-electron-1',
        'x-zavorth-device-token': deviceToken,
        'x-zavorth-device-role': 'operator',
        'x-zavorth-device-scopes': 'operator.read',
      },
      query: { sessionId: cockpitSessionId, replay: 'none' },
    });
    const devPairs = await deviceWs.rpc('device.pair.list', {});
    assert.equal(Array.isArray(devPairs?.paired), true, 'Authenticated read-only device WS must read pair list');

    let scopeDeniedCode = null;
    try {
      await deviceWs.rpc('board.update', { sessionKey: cockpitSessionId, title: 'Unauthorized' });
    } catch (err) {
      scopeDeniedCode = err.code ?? err.message;
    }
    assert.equal(scopeDeniedCode, 'caller_missing_scope', 'Read-only device token must be denied board.update');

    await adminWs.rpc('device.token.revoke', { deviceId: 'dev-live-electron-1', role: 'operator' });
    const closeInfo = await deviceWs.waitForClose(5000);
    assert.equal(closeInfo.code, 4001, 'Revoked device WS must disconnect immediately with code 4001');

    // 2.5 Workboard bound to real canonical session + declared board.action + revision_conflict
    const initialBoard = await adminWs.rpc('board.get', { sessionKey: cockpitSessionId });
    const updatedBoard = await adminWs.rpc('board.update', {
      sessionKey: cockpitSessionId,
      title: 'Live Electron Board',
      ops: [
        {
          type: 'upsert',
          item: {
            id: 'cockpit-item-1',
            title: 'Verify live Cockpit SQLite',
            status: 'in_progress',
            priority: 'high',
          },
        },
        { type: 'declare_actions', actions: ['session.patch'] },
      ],
    });
    assert.equal(updatedBoard?.title, 'Live Electron Board', 'board.update must persist title in SQLite');

    let revisionConflictCode = null;
    try {
      await adminWs.rpc('board.action', {
        sessionKey: cockpitSessionId,
        action: 'grant',
        expectedRevision: 999,
      });
    } catch (err) {
      revisionConflictCode = err.code ?? err.message;
    }
    assert.equal(revisionConflictCode, 'revision_conflict', 'board.action must enforce expectedRevision concurrency control');

    const grantRes = await adminWs.rpc('board.action', {
      sessionKey: cockpitSessionId,
      action: 'grant',
      expectedRevision: updatedBoard.revision,
    });
    const patchRes = await adminWs.rpc('board.action', {
      sessionKey: cockpitSessionId,
      action: 'session.patch',
      expectedRevision: grantRes.board?.revision ?? updatedBoard.revision + 1,
      params: { label: 'Cockpit Live Patched Label' },
    });
    assert.equal(patchRes?.ok, true, 'board.action(session.patch) must succeed after capability grant');

    // 2.3 & 2.4 Update admission denial & Meeting status through Electron Renderer IPC
    const ipcOutcome = await mainPage.evaluate(async () => {
      const api = window.zavorthDesktop;
      const updateStatus = await api.ipcInvoke('gateway:call', { method: 'update.status', params: {} });
      let updateRunError = null;
      try {
        await api.ipcInvoke('gateway:call', { method: 'update.run', params: { channel: 'stable' } });
      } catch (err) {
        updateRunError = err instanceof Error ? err.message : String(err);
      }
      const meetingStatus = await api.ipcInvoke('gateway:call', { method: 'meeting.status', params: {} });
      let meetingJoinError = null;
      if (!meetingStatus?.runtimeReady) {
        try {
          await api.ipcInvoke('gateway:call', {
            method: 'meeting.join',
            params: {
              meetingUrl: 'https://meet.google.com/abc-defg-hij',
              mode: 'agent',
            },
          });
        } catch (err) {
          meetingJoinError = err instanceof Error ? err.message : String(err);
        }
      }
      return { updateStatus, updateRunError, meetingStatus, meetingJoinError };
    });

    assert.ok(ipcOutcome.updateStatus?.channel, 'update.status must return channel status');
    assert.ok(
      ipcOutcome.updateRunError && ipcOutcome.updateRunError.includes('ZAVORTH_NO_RESPAWN'),
      `update.run must return admission denial error when ZAVORTH_NO_RESPAWN=1, got: ${ipcOutcome.updateRunError}`,
    );
    assert.equal(typeof ipcOutcome.meetingStatus?.runtimeReady, 'boolean', 'meeting.status must report runtimeReady boolean');
    assert.equal(typeof ipcOutcome.meetingStatus?.activeCount, 'number', 'meeting.status must report numeric activeCount');
    assert.equal(
      ipcOutcome.meetingStatus.runtimeReady,
      false,
      'Meeting status must fail closed while canonical adapter/runtime artifacts are unavailable',
    );
    assert.ok(
      ipcOutcome.meetingJoinError?.includes('meeting_runtime_unavailable'),
      `Unavailable canonical Meeting join must preserve meeting_runtime_unavailable, got: ${ipcOutcome.meetingJoinError}`,
    );
    assert.equal(ipcOutcome.meetingStatus.activeCount, 0, 'Unavailable Meeting runtime must not create an active session');

    outcomeSummary = {
      sessionId: cockpitSessionId,
      boardRevision: patchRes?.board?.revision ?? updatedBoard.revision,
      rewoundToEntryId: rewindResult.rewoundToEntryId,
      deviceRevokedCloseCode: closeInfo.code,
      scopeDeniedCode,
      revisionConflictCode,
      updateChannel: ipcOutcome.updateStatus.channel,
      updateRunError: ipcOutcome.updateRunError,
      meetingRuntimeReady: ipcOutcome.meetingStatus.runtimeReady,
      meetingUnavailableCode: ipcOutcome.meetingJoinError,
      hasInitialBoard: Boolean(initialBoard),
    };
  } finally {
    adminWs.close();
  }

  return outcomeSummary;
}

async function verifyLiveConversationsApprovalsUploads(mainPage, host) {
  const payloadText = 'ZAVORTH_LIVE_ATTACHMENT_SECRET_77\nLive Electron upload body for recipient analysis.';
  const chunkBase64 = Buffer.from(payloadText, 'utf8').toString('base64');

  // 1. Attachments over Electron IPC -> Gateway WS (upload.start / upload.chunk / upload.complete)
  const uploadOutcome = await mainPage.evaluate(async ({ base64Data, byteLength }) => {
    const api = window.zavorthDesktop;
    const started = await api.ipcInvoke('gateway:call', {
      method: 'upload.start',
      params: {
        name: 'live-acceptance.txt',
        mimeType: 'text/plain',
        totalBytes: byteLength,
      },
    });
    const chunked = await api.ipcInvoke('gateway:call', {
      method: 'upload.chunk',
      params: {
        uploadId: started.uploadId,
        chunkBase64: base64Data,
      },
    });
    const completed = await api.ipcInvoke('gateway:call', {
      method: 'upload.complete',
      params: {
        uploadId: started.uploadId,
      },
    });
    return { started, chunked, completed };
  }, { base64Data: chunkBase64, byteLength: Buffer.byteLength(payloadText, 'utf8') });

  assert.ok(uploadOutcome.started?.uploadId, 'upload.start must return uploadId');
  assert.equal(uploadOutcome.chunked?.uploadedBytes, Buffer.byteLength(payloadText, 'utf8'), 'upload.chunk must accumulate uploadedBytes');
  assert.equal(uploadOutcome.completed?.ok, true, 'upload.complete must succeed');
  assert.ok(uploadOutcome.completed?.filePath && fs.existsSync(uploadOutcome.completed.filePath), 'upload.complete must finalize file on disk');

  // 2. Conversations, Recipient Attachment Consumption & Approvals over authenticated WebAppService Gateway WS
  const client = await openAuthenticatedGatewayWs(host, {
    query: { replay: 'none' },
  });
  const rpc = client.rpc;

  let convCreateAndSend;
  let approvalResults;
  let recipientConsumedAttachment = false;
  let recipientAssistantText = '';
  try {
    const created = await rpc('conversation.create', {
      name: 'live-electron-acceptance',
      visibility: 'public',
    });
    const conversationId = created?.conversation?.id;
    const sent = await rpc('conversation.send', {
      conversationId,
      clientId: `live-client-${Date.now()}`,
      body: 'Read the uploaded live-acceptance.txt attachment. In your response, name the file and quote its exact secret marker to demonstrate comprehension.',
      attachments: [
        {
          name: 'live-acceptance.txt',
          type: 'text/plain',
          mimeType: 'text/plain',
          size: uploadOutcome.completed.byteSize,
          uploadReceipt: {
            uploadId: uploadOutcome.completed.uploadId,
            filePath: uploadOutcome.completed.filePath,
            byteSize: uploadOutcome.completed.byteSize,
            sha256: uploadOutcome.completed.sha256,
            mimeType: uploadOutcome.completed.mimeType,
          },
        },
      ],
    });
    convCreateAndSend = { conversationId, created, sent };

    assert.ok(convCreateAndSend.conversationId, 'conversation.create must return conversation.id');
    assert.equal(convCreateAndSend.sent?.conversationId, convCreateAndSend.conversationId, 'conversation.send must return canonical receipt');

    // Verify recipient session history actually resolved & consumed the uploaded attachment content
    const history = await rpc('chat.history', {
      sessionId: convCreateAndSend.sent?.result?.sessionId || conversationId,
    });
    const messages = Array.isArray(sent?.result?.snapshot?.messages) && sent.result.snapshot.messages.length > 0
      ? sent.result.snapshot.messages
      : (history?.session?.messages ?? history?.messages ?? []);
    recipientAssistantText = messages
      .filter((m) => m.role === 'assistant')
      .map((m) => String(m.content || ''))
      .join('\n');
    recipientConsumedAttachment =
      recipientAssistantText.includes('live-acceptance.txt') &&
      recipientAssistantText.includes('ZAVORTH_LIVE_ATTACHMENT_SECRET_77');
    assert.equal(
      recipientConsumedAttachment,
      true,
      `Recipient conversation assistant must resolve & analyze uploaded attachment content, got: ${recipientAssistantText.slice(0, 300)}`,
    );

    const approveReq = host.requestApproval(
      convCreateAndSend.conversationId,
      'conversation.send',
      { conversationId: convCreateAndSend.conversationId, body: 'Approved live action execution' },
    );
    const rejectReq = host.requestApproval(
      convCreateAndSend.conversationId,
      'conversation.send',
      { conversationId: convCreateAndSend.conversationId, body: 'Rejected live action' },
    );

    const approved = await rpc('conversation.approval.decide', {
      approvalId: approveReq.id,
      decision: 'approve',
    });
    const rejected = await rpc('conversation.approval.decide', {
      approvalId: rejectReq.id,
      decision: 'reject',
    });
    approvalResults = { approved, rejected };
  } finally {
    client.close();
  }

  assert.equal(approvalResults.approved?.approval?.status, 'approved', 'Approved decision must persist approved status');
  assert.equal(approvalResults.approved?.approval?.executionStatus, 'succeeded', 'Approved action must transition executionStatus to succeeded');
  assert.ok(approvalResults.approved?.approval?.executedAt !== null, 'Approved action must record executedAt');
  assert.equal(approvalResults.rejected?.approval?.status, 'rejected', 'Rejected decision must persist rejected status');
  assert.equal(approvalResults.rejected?.approval?.executionStatus, 'not_started', 'Rejected action must leave executionStatus not_started');

  return {
    uploadId: uploadOutcome.completed.uploadId,
    uploadBytes: uploadOutcome.completed.byteSize,
    recipientConsumedAttachment,
    recipientAssistantText,
    conversationId: convCreateAndSend.conversationId,
    sentStatus: convCreateAndSend.sent?.status ?? 'accepted',
    approvedExecutionStatus: approvalResults.approved.approval.executionStatus,
    rejectedStatus: approvalResults.rejected.approval.status,
  };
}

async function captureRawCdpTargetSnapshot(target, reason, stderrChunks) {
  if (!target?.webSocketDebuggerUrl) return;
  let ws = null;
  try {
    ws = new WebSocket(target.webSocketDebuggerUrl);
    const rawSnapshot = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws?.terminate();
        reject(new Error('Raw CDP renderer snapshot timed out after 5000 ms.'));
      }, 5000);
      const finish = (callback, value) => {
        clearTimeout(timer);
        ws?.removeListener('message', onMessage);
        ws?.removeListener('error', onError);
        ws?.removeListener('close', onClose);
        callback(value);
      };
      const onError = (error) => finish(reject, error instanceof Error ? error : new Error(String(error)));
      const onClose = () => finish(reject, new Error('Raw CDP renderer WebSocket closed.'));
      const onMessage = (raw) => {
        const frame = JSON.parse(String(raw));
        if (frame.id !== 1) return;
        const exception = frame.exceptionDetails || frame.result?.exceptionDetails;
        if (exception) {
          finish(reject, new Error(exception.exception?.description || exception.text || 'Raw CDP evaluate exception'));
          return;
        }
        finish(resolve, frame.result?.result?.value);
      };
      ws.once('open', () => {
        const expression = `JSON.stringify({
          url: location.href,
          readyState: document.readyState,
          rootLength: document.getElementById('root')?.innerHTML.length ?? -1,
          bodyText: document.body?.innerText?.slice(0, 500) || '',
          islandMount: Boolean(document.getElementById('island-mount')),
          skipDialog: Boolean(document.querySelector('[aria-label="Skip"]')),
          introSeen: localStorage.getItem('zavorth-intro-reveal-seen-v1'),
          desktopBridge: Boolean(window.zavorthDesktop),
          skipIntro: window.zavorthDesktop?.skipIntro,
          scripts: [...document.scripts].map((script) => script.src || ('inline:' + (script.textContent?.length || 0)))
        })`;
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      });
      ws.on('message', onMessage);
      ws.once('error', onError);
      ws.once('close', onClose);
    });
    const line = `[renderer:raw:snapshot:${reason}] ${String(rawSnapshot)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
    return JSON.parse(String(rawSnapshot));
  } catch (error) {
    const line = `[renderer:raw:snapshot:${reason}] ${String(error)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
    return null;
  } finally {
    ws?.close();
  }
}

async function launchElectronSession({ cdpPort, userDataDir, host, stderrChunks }) {
  const osHome = path.join(userDataDir, 'os-home');
  fs.mkdirSync(osHome, { recursive: true });
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    HOME: osHome,
    USERPROFILE: osHome,
    ZAVORTH_FORCE_DIST: '1',
    ZAVORTH_GATEWAY_URL: host.wsUrl,
    ZAVORTH_GATEWAY_BASE_URL: host.httpUrl,
    ZAVORTH_GATEWAY_TOKEN: host.token,
    ZAVORTH_GATEWAY_PORT: String(host.port),
    ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS: '40',
    ZAVORTH_DESKTOP_DIAGNOSTICS: '1',
    ZAVORTH_SKIP_INTRO: '1',
  };

  let electronExited = false;
  const fakeAudioWav = process.env.ZAVORTH_FAKE_AUDIO_WAV?.trim();
  const electronProc = spawn(
    electronBinary,
    [
      mainEntry,
      '--disable-gpu',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      ...(fakeAudioWav
        ? [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${fakeAudioWav}`,
          ]
        : []),
    ],
    {
      cwd: desktopRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  electronProc.once('exit', (code, signal) => {
    electronExited = true;
    const line = `[main:exit] code=${String(code)} signal=${String(signal)}\n`;
    stderrChunks.push(line);
    console.error('[verify-f3]', line.trim());
  });
  electronProc.stdout.on('data', (chunk) => stderrChunks.push(`[main:stdout] ${String(chunk)}`));
  electronProc.stderr.on('data', (chunk) => stderrChunks.push(`[main:stderr] ${String(chunk)}`));

  console.error('[verify-f3] waiting for CDP on port', cdpPort);
  let browser = null;
  try {
    const cdpInfo = await waitForCdpReady(cdpPort, 240000, false, stderrChunks);
    assert.ok(cdpInfo, `Timed out waiting for Electron CDP version on port ${cdpPort}`);

    const pageDeadline = Date.now() + 90000;
    let pageReady = false;
    while (Date.now() < pageDeadline) {
      const targets = await httpGetJson(`http://127.0.0.1:${cdpPort}/json/list`, 15000).catch(() => null);
      if (Array.isArray(targets) && targets.some((target) => target.type === 'page')) {
        pageReady = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!pageReady) {
      console.error('[verify-f3] CDP page target did not appear before connect');
    }

    browser = await chromium.connectOverCDP(
      cdpInfo?.webSocketDebuggerUrl || `http://127.0.0.1:${cdpPort}`,
      { timeout: 180000 },
    );
    attachRendererDiagnostics(browser, stderrChunks);

    return {
      electronProc,
      isExited: () => electronExited,
      browser,
    };
  } catch (err) {
    await stopElectronSession({
      electronProc,
      isExited: () => electronExited,
      browser,
      mainPage: null,
      userDataDir,
    });
    throw err;
  }
}

async function stopElectronSession({ electronProc, isExited, browser, mainPage, userDataDir }) {
  if (mainPage) {
    await Promise.race([
      mainPage.evaluate(() => window.close()).catch(() => {}),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  }
  if (electronProc && !isExited()) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      electronProc.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  if (browser) {
    await Promise.race([
      browser.close().catch(() => {}),
      new Promise((r) => setTimeout(r, 2000)),
    ]);
  }
  if (electronProc && !isExited()) {
    try {
      electronProc.kill('SIGTERM');
    } catch {
      // Already exited.
    }
    await new Promise((r) => setTimeout(r, 250));
    if (electronProc.pid && !isExited()) {
      killPidTree(electronProc.pid);
    }
  }
  // Electron child processes (gpu/utility/renderer) exit after the main
  // process under load; poll long enough for the cascade to actually reap
  // instead of asserting on slow kernel cleanup. The gate stays zero.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const residual = listZavorthTestElectronPids(userDataDir);
    if (residual.length === 0) break;
    for (const pid of residual) {
      killPidTree(pid);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return listZavorthTestElectronPids(userDataDir);
}

async function main() {
  if (!hostOnly) {
    assert.ok(fs.existsSync(electronBinary), `Missing Electron binary at ${electronBinary}`);
    assert.ok(fs.existsSync(mainEntry), `Missing built dist-electron/main.js at ${mainEntry}`);
    assert.ok(fs.existsSync(distIndex), `Missing built dist/index.html at ${distIndex}`);

    for (const stalePid of listZavorthTestElectronPids()) {
      killPidTree(stalePid);
    }
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-live-electron-'));
  const host = await startRealWebAppGatewayHost(userDataDir);

  let activeSession = null;
  let activeMainPage = null;
  let mainError = null;
  let cleanedUp = false;
  const stderrChunks = [];

  const cleanupAll = async () => {
    if (cleanedUp) return;
    cleanedUp = true;

    if (activeSession) {
      await stopElectronSession({
        ...activeSession,
        mainPage: activeMainPage,
        userDataDir,
      });
      activeSession = null;
      activeMainPage = null;
    }

    await host.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    } catch {
      // Windows may hold Chromium temp profile locks briefly after exit.
    }

    const remaining = listZavorthTestElectronPids(userDataDir);
    console.log(`RESIDUAL_ELECTRON_COUNT=${remaining.length}`);
    if (remaining.length > 0 && !mainError) {
      throw new Error(`Lingering Zavorth test electron.exe processes after cleanup: ${remaining.join(', ')}`);
    }
  };

  const onSignal = (signal) => {
    mainError = new Error(`Interrupted by ${signal}`);
    void cleanupAll().finally(() => process.exit(1));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  process.once('SIGHUP', onSignal);

  try {
    const authRes = await fetch(`${host.httpUrl}/api/auth/status`);
    assert.equal(authRes.status, 200, 'WebAppService /api/auth/status must respond 200');
    const authJson = await authRes.json();
    assert.equal(authJson.ok, true, 'WebAppService /api/auth/status must return ok:true');

    if (approvalsOnly) {
      const onboardingRes = await fetch(
        `${host.httpUrl}/api/onboarding/unified?subjectId=local-user&workspaceId=default`,
      );
      assert.equal(onboardingRes.status, 200, 'Unified onboarding route must respond 200 before Electron launch');
      const onboardingJson = await onboardingRes.json();
      assert.equal(onboardingJson.success, true, 'Unified onboarding route must return a valid snapshot');
      assert.ok(onboardingJson.snapshot, 'Unified onboarding route must expose its snapshot');
      let onboardingSnapshot = onboardingJson.snapshot;
      if (!onboardingSnapshot.startedAt && onboardingSnapshot.status !== 'ready') {
        const startRes = await fetch(`${host.httpUrl}/api/onboarding/unified`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'start',
            actionId: 'live-electron-approval-start',
            expectedRevision: onboardingSnapshot.revision,
            surface: 'desktop',
            locale: 'en',
          }),
        });
        assert.equal(startRes.status, 200, 'Unified onboarding start must succeed before Electron launch');
        const startJson = await startRes.json();
        assert.equal(startJson.success, true, 'Unified onboarding start must return a valid snapshot');
        onboardingSnapshot = startJson.snapshot;
      }
      assert.ok(
        onboardingSnapshot.startedAt || onboardingSnapshot.status === 'ready',
        'Approvals acceptance must launch as an already-started Desktop',
      );
    }

    const approvalScenarios = approvalsOnly
      ? await prepareApprovalCardScenarios(host, openAuthenticatedGatewayWs)
      : null;

    if (hostOnly) {
      const smokeClient = await openAuthenticatedGatewayWs(host, { query: { replay: 'none' } });
      try {
        const approvalIds = [];
        for (const conversationId of [
          approvalScenarios.mainConversationId,
          approvalScenarios.degradedConversationId,
        ]) {
          const listed = await smokeClient.rpc('conversation.approval.list', {
            conversationId,
            surface: 'desktop',
          });
          approvalIds.push(...listed.approvals.map((approval) => approval.id));
        }
        const expectedIds = [
          approvalScenarios.pendingId,
          approvalScenarios.decidedId,
          approvalScenarios.failedId,
          approvalScenarios.uncertainId,
          approvalScenarios.degradedId,
        ];
        assert.deepEqual(
          [...approvalIds].sort(),
          [...expectedIds].sort(),
          'Host smoke must expose all five real approvals through the desktop surface',
        );
        const decided = await smokeClient.rpc('conversation.approval.decide', {
          approvalId: approvalScenarios.decidedId,
          decision: 'approve',
          idempotencyKey: `approval:org-personal:${approvalScenarios.decidedId}`,
        });
        assert.equal(decided.approval?.status, 'approved', 'Host smoke must approve the decided scenario');
        assert.equal(
          decided.approval?.executionStatus,
          'succeeded',
          'Host smoke must execute the approved conversation action',
        );
        console.log(JSON.stringify({
          ok: true,
          mode: 'host-only',
          approvalCount: approvalIds.length,
          decidedExecutionStatus: decided.approval.executionStatus,
        }));
        return;
      } finally {
        smokeClient.close();
      }
    }

    if (approvalsOnly) {
      const evidenceDir = process.env.ZAVORTH_APPROVAL_EVIDENCE_DIR?.trim()
        ? path.resolve(process.env.ZAVORTH_APPROVAL_EVIDENCE_DIR.trim())
        : fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-approval-evidence-'));
      console.error('[verify-f3] approval evidence directory:', evidenceDir);

      activeSession = await launchElectronSession({
        cdpPort: await getFreePort(),
        userDataDir,
        host,
        stderrChunks,
      });
      activeMainPage = await waitForMainBrowserPage(activeSession.browser);
      assert.ok(activeMainPage, 'Approvals-only Main Electron BrowserWindow did not open');
      const approvalDiagnostics = collectApprovalCardDiagnostics(activeMainPage);
      await activeMainPage.waitForLoadState('domcontentloaded');

      const gatewaySummary = await verifyLiveGatewayConnection(activeMainPage);
      const approvalsSummary = await verifyApprovalCardStates(
        activeMainPage,
        host,
        approvalScenarios,
        evidenceDir,
        approvalDiagnostics,
        { holdForNvda },
      );
      console.log(JSON.stringify({
        ...approvalsSummary,
        mode: 'approvals-only',
        webAppAuthStatus: authJson.ok,
        gatewaySummary,
        evidenceDir,
      }, null, 2));
      return;
    }

    // =========================================================================
    // LAUNCH 1: Intro auto-play stays suppressed; All Native Surfaces, Find,
    //           Contested Pool/PTY, Codex, Cockpit, Uploads/Attachments +
    //           Enqueues Due Outbox Row for Restart Recovery
    // =========================================================================
    const cdpPort1 = await getFreePort();
    activeSession = await launchElectronSession({
      cdpPort: cdpPort1,
      userDataDir,
      host,
      stderrChunks,
    });

    const pagesDeadline = Date.now() + 40000;
    let pages1 = [];
    while (Date.now() < pagesDeadline) {
      pages1 = activeSession.browser.contexts().flatMap((ctx) => ctx.pages());
      const hasMain = pages1.some((p) => !p.url().includes('surface='));
      const hasIsland = pages1.some((p) => p.url().includes('surface=island'));
      if (hasMain && hasIsland) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    activeMainPage = pages1.find((p) => !p.url().includes('surface='));
    const islandPage = pages1.find((p) => p.url().includes('surface=island'));
    assert.ok(activeMainPage, 'Main Electron BrowserWindow did not open');
    assert.ok(islandPage, 'Dedicated Dynamic Island BrowserWindow did not open');
    activeMainPage.on('console', (message) => {
      if (message.type() === 'error' || message.text().startsWith('[verify-f3:')) {
        stderrChunks.push(`[renderer:${message.type()}] ${message.text()}\n`);
      }
    });
    activeMainPage.on('pageerror', (error) => stderrChunks.push(`[renderer:pageerror] ${String(error)}\n`));

    await activeMainPage.waitForLoadState('domcontentloaded');
    await islandPage.waitForLoadState('domcontentloaded');
    try {
      await islandPage.waitForSelector('#island-mount', { state: 'attached', timeout: 120000 });
    } catch (error) {
      await captureRendererSnapshot(islandPage, 'island-mount-timeout', stderrChunks);
      const targets = await httpGetJson(`http://127.0.0.1:${cdpPort1}/json/list`);
      const islandTarget = Array.isArray(targets)
        ? targets.find((target) => target?.type === 'page' && String(target.url || '').includes('surface=island'))
        : null;
      await captureRawCdpTargetSnapshot(islandTarget, 'island-mount-timeout-raw', stderrChunks);
      throw error;
    }

    const bridgeSummary = await activeMainPage.evaluate(async () => {
      const api = window.zavorthDesktop;
      return {
        hasIsland: Boolean(api?.island),
        hasQuickEntry: Boolean(api?.quickEntry),
        hasCompanion: Boolean(api?.companion),
        hasPetOverlay: Boolean(api?.petOverlay),
        hasIntroReveal: Boolean(api?.introReveal),
        hasWakeIndicator: Boolean(api?.wakeIndicator),
        wakeState: await api?.wakeIndicator?.getState?.(),
        companionState: await api?.companion?.getState?.(),
      };
    });
    assert.equal(bridgeSummary.hasIsland, true);
    assert.equal(bridgeSummary.hasQuickEntry, true);
    assert.equal(bridgeSummary.hasCompanion, true);
    assert.equal(bridgeSummary.hasPetOverlay, true);
    assert.equal(bridgeSummary.hasIntroReveal, true);
    assert.equal(bridgeSummary.hasWakeIndicator, true);
    assert.equal(bridgeSummary.wakeState, 'hidden');

    // Ensure Gateway is connected & Quick Entry reflects connected state before opening Quick Entry
    const gatewaySummary = await verifyLiveGatewayConnection(activeMainPage);

    // Stage results consumed by the final summary below. Declared here so
    // the templatesOnly/RPC blocks assign into outer scope instead of
    // shadowing block-local consts the summary cannot reach.
    let islandBehavior = null;
    let quickEntrySubmitted = false;
    let quickEntryReceipt = null;
    let physicalAltSpaceToggled = false;
    let companionOpenState = null;
    let companionVoiceEvidence = null;
    let findBarSummary = null;
    let ptySummary = null;
    let profilePoolSummary = null;
    let codexSummary = null;
    let conversationsSummary = null;
    let cockpitSummary = null;

    // --templates-only skips Quick Entry/Companion/Island and the RPC stages,
    // going straight to the TemplatesScreenshot capture below.
    if (!templatesOnly) {
    // Quick Entry interactive input + target selection + submit flow
    const quickOpenResult = await activeMainPage.evaluate(async () => {
      return await window.zavorthDesktop.ipcInvoke('surface:open', {
        id: 'surface-quick-entry',
        type: 'quick-entry',
        width: 640,
        height: 168,
        transparent: true,
        alwaysOnTop: true,
        focusable: true,
      });
    });
    assert.equal(quickOpenResult?.ok, true, 'Quick Entry native BrowserWindow must open cleanly');
    const quickPage = await waitForBrowserPage(activeSession.browser, 'surface=quick-entry', 10000);
    assert.ok(quickPage, 'Quick Entry dedicated BrowserWindow target must exist');
    quickPage.on('console', (message) => {
      if (message.type() === 'error' || message.text().startsWith('[verify-f3:')) {
        stderrChunks.push(`[quick-renderer:${message.type()}] ${message.text()}\n`);
      }
    });
    quickPage.on('pageerror', (error) => stderrChunks.push(`[quick-renderer:pageerror] ${String(error)}\n`));
    await quickPage.waitForSelector('[data-testid="quick-entry-input"]', { state: 'attached', timeout: 10000 });
    await quickPage.waitForSelector('[data-testid="quick-entry-target-select"]', { state: 'attached', timeout: 10000 });
    await quickPage.waitForSelector('[data-testid="quick-entry-submit-button"]', { state: 'attached', timeout: 10000 });
    await quickPage.waitForFunction(
      () => {
        const sel = document.querySelector('[data-testid="quick-entry-target-select"]');
        const inp = document.querySelector('[data-testid="quick-entry-input"]');
        return sel instanceof HTMLSelectElement && !sel.disabled && inp instanceof HTMLInputElement && !inp.disabled;
      },
      null,
      { timeout: 10000 },
    );
    const quickEntrySessionsBefore = await activeMainPage.evaluate(async () =>
      await window.zavorthDesktop.ipcInvoke('gateway:call', { method: 'session.list', params: {} }),
    );
    // `session.list` answers with `{ sessionId, sessions, gatewaySessionTools }`
    // where `sessions` is a snapshot object (`{ entries }`), not an array. Older
    // builds returned a plain array. Normalize both shapes so the receipt check
    // never invents an empty candidate set.
    const collectSessionIds = (payload) => {
      const ids = new Set();
      const add = (value) => {
        if (typeof value === 'string' && value.trim().length > 0) {
          ids.add(value.trim());
        }
      };
      add(payload?.sessionId);
      add(payload?.session?.sessionId);
      add(payload?.gatewaySessionTools?.history?.sessionId);
      const addList = (list) => {
        const items = Array.isArray(list)
          ? list
          : Array.isArray(list?.entries)
            ? list.entries
            : [];
        for (const item of items) {
          add(item?.id);
          add(item?.sessionId);
        }
      };
      addList(payload?.sessions);
      addList(payload?.gatewaySessionTools?.sessions);
      addList(payload?.gatewaySessionTools?.history?.sessions);
      return ids;
    };
    const transcriptLists = (payload) => [
      payload?.gatewaySessionTools?.history?.transcript,
      payload?.session?.transcript,
      payload?.session?.messages,
      payload?.transcript,
      payload?.messages,
    ].filter((list) => Array.isArray(list));
    // `chat.history` does not guarantee attachment placement across versions.
    // Walk the whole payload and collect every audio-shaped object so the
    // acceptance records the real byte size instead of trusting metadata text.
    const collectAudioAttachments = (payload) => {
      const found = [];
      const seen = new Set();
      const visit = (value) => {
        if (!value || typeof value !== 'object' || seen.has(value)) return;
        seen.add(value);
        if (Array.isArray(value)) {
          for (const child of value) visit(child);
          return;
        }
        const mimeType = String(value.mimeType ?? value.type ?? '');
        if (/^audio\//i.test(mimeType)) {
          const size = Number(value.size ?? value.sizeBytes ?? value.byteSize ?? 0);
          const content = typeof value.content === 'string' ? value.content : '';
          found.push({
            mimeType,
            name: typeof value.name === 'string' ? value.name : null,
            size: Number.isFinite(size) ? size : 0,
            contentChars: content.length,
            hasContent: content.length > 0 || typeof value.localPath === 'string',
            uploadId: typeof value.uploadId === 'string' ? value.uploadId : null,
          });
        }
        for (const child of Object.values(value)) visit(child);
      };
      visit(payload);
      return found;
    };
    const countQuickEntryMessages = (payload) =>
      transcriptLists(payload).reduce(
        (total, list) =>
          total + list.filter((message) => String(message?.content ?? '').includes(quickEntryMarker)).length,
        0,
      );
    const quickEntrySessionIdsBefore = collectSessionIds(quickEntrySessionsBefore);
    const quickEntryMarker = `ZAVORTH_QUICK_ENTRY_${Date.now()}`;
    // A bare marker makes a real model return an empty turn, which the host
    // correctly reports as a rejected turn and retries. Keep the unique receipt
    // marker but ask for a visible reply so the acceptance measures delivery,
    // not an intentionally content-free prompt.
    const quickEntryPrompt = `${quickEntryMarker} Reply with the single word: received.`;
    await quickPage.bringToFront();
    await quickPage.locator('[data-testid="quick-entry-target-select"]').selectOption('new');
    await quickPage.locator('[data-testid="quick-entry-input"]').fill(quickEntryPrompt);
    const quickBtnDisabled = await quickPage.locator('[data-testid="quick-entry-submit-button"]').isDisabled();
    assert.equal(quickBtnDisabled, false, 'Quick Entry submit must be enabled for a connected non-empty prompt');
    await quickPage.locator('[data-testid="quick-entry-submit-button"]').evaluate((element) => {
      if (!(element instanceof HTMLButtonElement)) throw new Error('Quick Entry submit control is not a button');
      element.click();
    });
    quickEntryReceipt = null;
    const receiptDeadline = Date.now() + 30000;
    let lastSessionIds = [];
    let lastSessionsPayload = null;
    while (Date.now() < receiptDeadline && !quickEntryReceipt) {
      const sessionsAfter = await activeMainPage.evaluate(async () =>
        await window.zavorthDesktop.ipcInvoke('gateway:call', { method: 'session.list', params: {} }),
      );
      lastSessionsPayload = sessionsAfter;
      const idsAfter = collectSessionIds(sessionsAfter);
      const created = [...idsAfter].filter((id) => !quickEntrySessionIdsBefore.has(id));
      const candidates = (created.length > 0 ? created : [...idsAfter]).slice(0, 6);
      lastSessionIds = candidates;

      let historyMatches = countQuickEntryMessages(sessionsAfter);
      let receiptSessionId =
        sessionsAfter?.gatewaySessionTools?.history?.sessionId ?? sessionsAfter?.sessionId ?? null;
      if (historyMatches === 0) {
        for (const currentSessionId of candidates) {
          const history = await activeMainPage.evaluate(
            async (sessionId) => await window.zavorthDesktop.ipcInvoke('gateway:call', {
              method: 'chat.history',
              params: { sessionId },
            }),
            currentSessionId,
          );
          historyMatches = countQuickEntryMessages(history);
          if (historyMatches > 0) {
            receiptSessionId = currentSessionId;
            break;
          }
        }
      }
      if (historyMatches > 0) {
        quickEntryReceipt = { sessionId: receiptSessionId, historyMatches };
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const quickEntryFailureState = quickEntryReceipt ? null : await quickPage.evaluate(() => ({
      draft: document.querySelector('[data-testid="quick-entry-input"]')?.value ?? null,
      target: document.querySelector('[data-testid="quick-entry-target-select"]')?.value ?? null,
      error: document.querySelector('[data-testid="quick-entry-submit-error"]')?.textContent ?? null,
      pending: document.querySelector('[data-testid="quick-entry-submit-button"]')?.disabled ?? null,
    }));
    assert.ok(
      quickEntryReceipt,
      `Quick Entry prompt must appear in canonical Gateway history on the renderer connection; new sessions=${JSON.stringify(lastSessionIds)}; ui=${JSON.stringify(quickEntryFailureState)}; sessions=${JSON.stringify(lastSessionsPayload)}`,
    );
    quickEntrySubmitted = (quickEntryReceipt?.historyMatches ?? 0) >= 1;
    assert.equal(quickEntrySubmitted, true, 'Quick Entry success must derive from a Gateway history receipt');
    await activeMainPage.evaluate(async () => {
      return await window.zavorthDesktop.ipcInvoke('surface:hide', { id: 'surface-quick-entry' });
    });

    // Companion: attempt real OS-level physical Alt+Space keystroke -> globalShortcut, plus composer & dismiss check
    await activeMainPage.bringToFront();
    const initialCompanion = await activeMainPage.evaluate(() => window.zavorthDesktop.companion.getState());
    sendPhysicalAltSpaceWin32();
    physicalAltSpaceToggled = false;
    const hotkeyWaitDeadline = Date.now() + 1200;
    while (Date.now() < hotkeyWaitDeadline) {
      const st = await activeMainPage.evaluate(() => window.zavorthDesktop.companion.getState());
      if (st?.visible !== initialCompanion?.visible && st?.visible === true) {
        physicalAltSpaceToggled = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    if (!physicalAltSpaceToggled) {
      await activeMainPage.evaluate(() => window.zavorthDesktop.companion.summon('text'));
    }
    companionOpenState = await activeMainPage.evaluate(() => window.zavorthDesktop.companion.getState());
    assert.equal(companionOpenState?.visible, true, 'Companion window must become visible via Alt+Space or summon');
    const companionPage = await waitForBrowserPage(activeSession.browser, 'surface=companion', 10000);
    assert.ok(companionPage, 'Companion dedicated BrowserWindow target must exist');
    companionVoiceEvidence = null;
    if (companionPage) {
      await companionPage.waitForLoadState('domcontentloaded');
      const textarea = companionPage.locator('textarea');
      if ((await textarea.count()) > 0) {
        await textarea.fill('Live Companion prompt test');
        assert.equal(await textarea.inputValue(), 'Live Companion prompt test');
        // The voice turn must stand on its own: clear the draft so the
        // gateway receives the audio fallback prompt and nothing else.
        await textarea.fill('');
      }

      const fakeAudioWav = process.env.ZAVORTH_FAKE_AUDIO_WAV?.trim();
      if (fakeAudioWav) {
        console.error('[verify-f3] stage: CompanionVoiceRecording');
        const sessionsBeforeVoice = await activeMainPage.evaluate(async () =>
          await window.zavorthDesktop.ipcInvoke('gateway:call', { method: 'session.list', params: {} }),
        );
        // A response from an earlier Companion turn may still be on screen.
        // Capture it so the voice assertion only accepts a reply produced by
        // this audio turn, never the previous greeting.
        const baselineResponseText = await companionPage
          .locator('[data-testid="companion-response-body"]')
          .innerText()
          .catch(() => '');
        await companionPage.locator('[data-testid="companion-voice-toggle"]').click();
        await companionPage.waitForSelector('[data-testid="companion-listening"]', {
          state: 'attached',
          timeout: 15000,
        });
        const recordingStartedAt = Date.now();
        await new Promise((resolve) => setTimeout(resolve, 2400));
        await companionPage.locator('[data-testid="companion-listening"]').click();
        const recordedMs = Date.now() - recordingStartedAt;

        let companionResponseText = '';
        let companionErrorText = '';
        let sawNewResponse = false;
        let stableResponseText = '';
        let stableSince = 0;
        const voiceDeadline = Date.now() + 180000;
        while (Date.now() < voiceDeadline) {
          companionResponseText = await companionPage
            .locator('[data-testid="companion-response-body"]')
            .innerText()
            .catch(() => '');
          companionErrorText = await companionPage
            .locator('[role="alert"]')
            .innerText()
            .catch(() => '');
          const thinking = await companionPage
            .locator('[data-testid="companion-thinking"]')
            .count();
          const responseChanged =
            companionResponseText.trim().length > 0
            && companionResponseText.trim() !== baselineResponseText.trim();
          if (responseChanged && thinking === 0) {
            if (companionResponseText === stableResponseText) {
              if (Date.now() - stableSince >= 1200) {
                sawNewResponse = true;
                break;
              }
            } else {
              stableResponseText = companionResponseText;
              stableSince = Date.now();
            }
          } else {
            stableResponseText = '';
            stableSince = 0;
          }
          if (companionErrorText.trim().length > 0) break;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }

        const sessionsAfterVoice = await activeMainPage.evaluate(async () =>
          await window.zavorthDesktop.ipcInvoke('gateway:call', { method: 'session.list', params: {} }),
        );
        const candidateSessionIds = collectSessionIds(sessionsAfterVoice);
        for (const sessionId of collectSessionIds(sessionsBeforeVoice)) {
          candidateSessionIds.add(sessionId);
        }

        let gatewayHistoryHasAudioPrompt = false;
        let gatewayHistoryHasAudioMime = false;
        let gatewayHistorySessionId = null;
        let gatewayAssistantReply = '';
        let gatewayAssistantKind = null;
        const gatewayAudioAttachments = [];
        const visitHistory = (history, sessionId) => {
          const transcript = transcriptLists(history).flat();
          const audioPromptIndex = transcript.findIndex((message) =>
            String(message?.content ?? '').includes(
              'Please listen to the attached audio and respond.',
            ),
          );
          const attachedAudio = collectAudioAttachments(history);
          if (attachedAudio.length > 0) {
            gatewayHistoryHasAudioMime = true;
            for (const item of attachedAudio) {
              const key = `${item?.name ?? item?.fileName ?? ''}:${item?.size ?? item?.bytes ?? 0}:${item?.path ?? ''}`;
              if (!gatewayAudioAttachments.some((seen) => `${seen?.name ?? seen?.fileName ?? ''}:${seen?.size ?? seen?.bytes ?? 0}:${seen?.path ?? ''}` === key)) {
                gatewayAudioAttachments.push(item);
              }
            }
          }
          if (audioPromptIndex < 0) return;
          gatewayHistoryHasAudioPrompt = true;
          gatewayHistorySessionId = sessionId;
          // The transcript keeps every turn. The voice proof is the newest
          // assistant message recorded after the audio prompt — never the
          // first assistant message, which belongs to an earlier greeting.
          // Resource-impact previews and metadata-only tool JSON are not
          // model replies and must not satisfy the voice assertion.
          const assistant = [...transcript.slice(audioPromptIndex + 1)]
            .reverse()
            .find(
              (message) =>
                (String(message?.kind ?? '') === 'assistant' ||
                  String(message?.role ?? '') === 'assistant') &&
                String(message?.kind ?? '') !== 'resource-impact' &&
                String(message?.content ?? '').trim().length > 0 &&
                !/^\s*\{\s*"tool"\s*:/.test(String(message?.content ?? '')),
            );
          if (assistant) {
            gatewayAssistantReply = String(assistant.content);
            gatewayAssistantKind = String(assistant.kind ?? assistant.role ?? '');
          }
        };

        // The active bundle already carries the transcript; inspect it before
        // asking for each candidate session individually.
        visitHistory(
          sessionsAfterVoice,
          sessionsAfterVoice?.gatewaySessionTools?.history?.sessionId ??
            sessionsAfterVoice?.sessionId ??
            null,
        );
        for (const sessionId of candidateSessionIds) {
          if (gatewayHistoryHasAudioPrompt) break;
          const history = await activeMainPage.evaluate(
            async (id) =>
              await window.zavorthDesktop.ipcInvoke('gateway:call', {
                method: 'chat.history',
                params: { sessionId: id, limit: 60 },
              }),
            sessionId,
          );
          visitHistory(history, sessionId);
        }
        // The ledger can trail the streamed Companion reply by a few hundred
        // milliseconds. Retry the audio session until the durable assistant
        // turn exists instead of recording an early empty/partial reply.
        const historyDeadline = Date.now() + 20000;
        while (
          gatewayHistoryHasAudioPrompt
          && gatewayHistorySessionId
          && !gatewayAssistantReply
          && Date.now() < historyDeadline
        ) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const history = await activeMainPage.evaluate(
            async (id) =>
              await window.zavorthDesktop.ipcInvoke('gateway:call', {
                method: 'chat.history',
                params: { sessionId: id, limit: 60 },
              }),
            gatewayHistorySessionId,
          );
          visitHistory(history, gatewayHistorySessionId);
        }

        const hostAudioUploads = [];
        const visitForWav = (directory, depth) => {
          if (depth > 4) return;
          let entries = [];
          try {
            entries = fs.readdirSync(directory, { withFileTypes: true });
          } catch {
            return;
          }
          for (const entry of entries) {
            const fullPath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
              visitForWav(fullPath, depth + 1);
            } else if (/\.(wav|wave)$/i.test(entry.name)) {
              try {
                const stat = fs.statSync(fullPath);
                if (stat.size > 0) hostAudioUploads.push({ path: fullPath, bytes: stat.size });
              } catch {
                // A pruned upload is not evidence; skip it.
              }
            }
          }
        };
        visitForWav(userDataDir, 0);

        const gatewayAudioMaxBytes = gatewayAudioAttachments.reduce(
          (max, item) => Math.max(max, item.size),
          0,
        );
        const gatewayAudioHasContent = gatewayAudioAttachments.some(
          (item) => item.hasContent || item.contentChars > 0,
        );
        companionVoiceEvidence = {
          recordedMs,
          sawNewResponse,
          responseText: companionResponseText.slice(0, 1200),
          errorText: companionErrorText.slice(0, 1200),
          gatewayHistorySessionId,
          gatewayHistoryHasAudioPrompt,
          gatewayHistoryHasAudioMime,
          gatewayAudioAttachmentCount: gatewayAudioAttachments.length,
          gatewayAudioAttachments: gatewayAudioAttachments.slice(0, 5),
          gatewayAudioMaxBytes,
          gatewayAudioHasContent,
          hostAudioUploads: hostAudioUploads.slice(0, 5),
          gatewayAssistantReply: gatewayAssistantReply.slice(0, 1200),
          gatewayAssistantKind,
        };
        // Persist and print the evidence before any later stage can abort the
        // harness, so the voice proof survives unrelated failures.
        try {
          fs.writeFileSync(
            path.join(os.tmpdir(), 'zavorth-companion-voice-evidence.json'),
            JSON.stringify(companionVoiceEvidence, null, 2),
          );
        } catch {
          // Evidence still reaches stderr below.
        }
        console.error(`[verify-f3] companionVoice ${JSON.stringify(companionVoiceEvidence)}`);
        try {
          const companionShot = path.join(os.tmpdir(), 'zavorth-companion-voice-7.png');
          await companionPage.screenshot({ path: companionShot });
          console.error(`[verify-f3] companionVoiceScreenshot ${companionShot}`);
        } catch {
          // The textual evidence above is authoritative; a screenshot failure
          // must not hide the voice result.
        }

        assert.ok(recordedMs >= 1500, `Companion voice recording must last long enough, got ${recordedMs}ms`);
        assert.equal(
          sawNewResponse,
          true,
          `Companion voice turn must produce a new response after the audio turn: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.equal(
          companionErrorText.trim().length,
          0,
          `Companion voice turn reported a real gateway error: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.ok(
          companionResponseText.trim().length > 0,
          `Companion voice turn must produce a model response: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.equal(
          gatewayHistoryHasAudioPrompt,
          true,
          `Gateway history must record the audio fallback prompt for the voice turn: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.equal(
          gatewayAssistantKind,
          'media-native-audio',
          `Gateway voice reply must come from the native audio model turn, not a side transcription: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.ok(
          gatewayAudioAttachments.length === 0 || gatewayAudioMaxBytes > 0 || gatewayAudioHasContent,
          `Gateway audio attachment must carry real bytes: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        const voiceReply = `${companionResponseText}\n${gatewayAssistantReply}`;
        assert.ok(
          !/metadata only|0 bytes|application\/octet-stream/i.test(voiceReply),
          `Companion voice reply must not report a metadata-only attachment: ${JSON.stringify(companionVoiceEvidence)}`,
        );
        assert.ok(
          /orange|laranja|naranja/i.test(voiceReply),
          `Companion voice reply must reflect the spoken word "orange": ${JSON.stringify(companionVoiceEvidence)}`,
        );
      }
    }
    const dismissRes = await activeMainPage.evaluate(() => window.zavorthDesktop.companion.dismiss());
    assert.equal(dismissRes?.ok, true, 'Companion must dismiss cleanly');

    // Pet Overlay: open, verify non-WorkspaceShell, test drag handle / composer if spritesheet active, close
    const petOpenRes = await activeMainPage.evaluate(async () => {
      return await window.zavorthDesktop.petOverlay.open({ screen: true, bounds: { x: 80, y: 80, width: 240, height: 300 } });
    });
    assert.equal(petOpenRes?.ok, true, 'Pet Overlay native BrowserWindow must open cleanly');
    const petPage = await waitForBrowserPage(activeSession.browser, 'surface=pet-overlay', 10000);
    assert.ok(petPage, 'Pet Overlay dedicated BrowserWindow target must exist');
    await petPage.waitForLoadState('domcontentloaded');
    const petRendersWorkspaceShell = await petPage.evaluate(() => Boolean(document.querySelector('#workspace-main-content')));
    assert.equal(petRendersWorkspaceShell, false, 'Pet Overlay dedicated window must NOT render WorkspaceShell');
    if ((await petPage.locator('[data-testid="pet-overlay-drag-handle"]').count()) > 0) {
      await petPage.locator('[data-testid="pet-overlay-drag-handle"]').evaluate((el) => {
        if (el instanceof HTMLElement) el.click();
      });
      await new Promise((r) => setTimeout(r, 320));
      if ((await petPage.locator('[data-testid="pet-overlay-composer-input"]').count()) > 0) {
        await petPage.locator('[data-testid="pet-overlay-composer-input"]').fill('Pet live note');
        await petPage.locator('[data-testid="pet-overlay-composer-input"]').press('Enter');
      }
    }
    const petCloseRes = await activeMainPage.evaluate(() => window.zavorthDesktop.petOverlay.close());
    assert.equal(petCloseRes?.ok, true, 'Pet Overlay native BrowserWindow must close cleanly');

    // Wake Indicator: full state transitions detected -> capturing -> hidden
    const wakeStates = await activeMainPage.evaluate(async () => {
      window.zavorthDesktop.wakeIndicator.setState('detected');
      const detected = await window.zavorthDesktop.wakeIndicator.getState();
      window.zavorthDesktop.wakeIndicator.setState('capturing');
      const capturing = await window.zavorthDesktop.wakeIndicator.getState();
      window.zavorthDesktop.wakeIndicator.setState('hidden');
      const hidden = await window.zavorthDesktop.wakeIndicator.getState();
      return { detected, capturing, hidden };
    });
    assert.equal(wakeStates.detected, 'detected');
    assert.equal(wakeStates.capturing, 'capturing');
    assert.equal(wakeStates.hidden, 'hidden');

    // Dynamic Island: exercise switching & DOM verification across ALL 18 views + interactive controls
    islandBehavior = await islandPage.evaluate(async () => {
      const viewKeys = [
        'overview', 'empty', 'approval', 'question', 'error', 'finished',
        'confused', 'upload', 'uploading', 'choose', 'mail', 'prompt',
        'searching', 'result', 'note', 'settings', 'plan', 'greeting',
      ];
      const controller = window.__islandController;
      if (!controller) throw new Error('window.__islandController is not attached');
      controller.stateMachine.forceExpanded();
      const verifiedViews = [];
      for (const viewKey of viewKeys) {
        controller.switchView(viewKey);
        controller.syncViewsNow();
        const el = document.querySelector(`[data-testid="island-view-${viewKey}"]`);
        if (el) verifiedViews.push(viewKey);
      }
      controller.switchView('settings');
      controller.syncViewsNow();
      const settingsSoundSwitch = document.querySelector('[data-testid="island-view-settings"] .z-dock-switch');
      if (!(settingsSoundSwitch instanceof HTMLButtonElement)) {
        throw new Error('Island settings sound switch is not available');
      }
      const readPersistedSound = () => {
        const raw = window.localStorage.getItem('zavorth.island.settings');
        if (!raw) return undefined;
        const parsed = JSON.parse(raw);
        return typeof parsed?.soundEnabled === 'boolean' ? parsed.soundEnabled : undefined;
      };
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      if (!settingsSoundSwitch.classList.contains('is-on')) {
        settingsSoundSwitch.click();
        controller.syncViewsNow();
      }

      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) throw new Error('Web Audio API is required for Island consumer verification');
      const originalCreateOscillator = AudioContextCtor.prototype.createOscillator;
      let oscillatorStarts = 0;
      AudioContextCtor.prototype.createOscillator = function (...args) {
        const oscillator = originalCreateOscillator.apply(this, args);
        const originalStart = oscillator.start;
        oscillator.start = function (...startArgs) {
          oscillatorStarts += 1;
          return originalStart.apply(this, startArgs);
        };
        return oscillator;
      };
      const navigationButton = document.querySelector('button[title="Dock Settings"]');
      if (!(navigationButton instanceof HTMLButtonElement)) {
        throw new Error('Island navigation button is required for feedback verification');
      }

      try {
        settingsSoundSwitch.click();
        controller.syncViewsNow();
        const disabledClass = !settingsSoundSwitch.classList.contains('is-on');
        const disabledPersisted = readPersistedSound() === false;
        const disabledBaseline = oscillatorStarts;
        navigationButton.click();
        await wait(150);
        const disabledCueCount = oscillatorStarts;

        settingsSoundSwitch.click();
        controller.syncViewsNow();
        const enabledClass = settingsSoundSwitch.classList.contains('is-on');
        const enabledPersisted = readPersistedSound() === true;
        navigationButton.click();
        const cueDeadline = Date.now() + 2000;
        while (oscillatorStarts === disabledCueCount && Date.now() < cueDeadline) {
          await wait(25);
        }
        const enabledCueCount = oscillatorStarts;
        return {
          verifiedViews,
          disabledClass,
          disabledPersisted,
          disabledCueCount,
          disabledBaseline,
          enabledClass,
          enabledPersisted,
          enabledCueCount,
          toggledSound:
            disabledClass &&
            disabledPersisted &&
            enabledClass &&
            enabledPersisted &&
            disabledCueCount === disabledBaseline &&
            enabledCueCount > disabledCueCount,
        };
      } finally {
        AudioContextCtor.prototype.createOscillator = originalCreateOscillator;
      }
    });
    assert.equal(islandBehavior.verifiedViews.length, 18, `All 18 Island views must switch & render, got ${islandBehavior.verifiedViews.length}`);
    assert.equal(islandBehavior.disabledClass, true, 'Island sound switch must enter its disabled state');
    assert.equal(islandBehavior.disabledPersisted, true, 'Disabled Island sound must persist to zavorth.island.settings');
    assert.equal(islandBehavior.disabledCueCount, islandBehavior.disabledBaseline, 'Disabled DockAudioFeedback must not start an oscillator');
    assert.equal(islandBehavior.enabledClass, true, 'Island sound switch must return to its enabled state');
    assert.equal(islandBehavior.enabledPersisted, true, 'Enabled Island sound must persist to zavorth.island.settings');
    assert.ok(islandBehavior.enabledCueCount > islandBehavior.disabledCueCount, 'Enabled DockAudioFeedback must synthesize a real navigation cue');
    assert.equal(islandBehavior.toggledSound, true, 'Island sound success must include persistence and effective consumer behavior');
    }

    if (!templatesOnly) {
    // Run FindBar, Contested PTY/BackendPool, Codex Strict, Conversations/Attachments/Approvals, and Cockpit 2.1-2.5
    console.error('[verify-f3] stage: FindBar');
    findBarSummary = await verifyLiveFindBar(activeMainPage);
    console.error('[verify-f3] stage: PTY');
    ptySummary = await verifyLivePtyAndBackendPool(activeMainPage);
    console.error('[verify-f3] stage: ProfileBackendPool');
    profilePoolSummary = await verifyLiveProfileBackendPool(activeMainPage);
    console.error('[verify-f3] stage: Codex');
    codexSummary = await verifyLiveCodexRpc(activeMainPage);
    console.error('[verify-f3] stage: Conversations');
    conversationsSummary = await verifyLiveConversationsApprovalsUploads(activeMainPage, host);
    console.error('[verify-f3] stage: Cockpit');
    cockpitSummary = await verifyLiveCockpitRpc(activeMainPage, host);
    }

    if (templatesOnly || process.env.ZAVORTH_SHOT_TEMPLATES === '1') {
      console.error('[verify-f3] stage: TemplatesScreenshot');
      const shotDir = process.env.ZAVORTH_SHOT_DIR?.trim()
        ? path.resolve(process.env.ZAVORTH_SHOT_DIR.trim())
        : os.tmpdir();
      const clickByRoleName = async (parts, label, timeoutMs = 30000) => {
        for (const pattern of parts) {
          const loc = activeMainPage.getByRole('button', { name: pattern }).first();
          const visible = await loc.waitFor({ state: 'visible', timeout: timeoutMs }).then(() => true).catch(() => false);
          console.error(`[verify-f3] templatesShot ${label} pattern=${pattern} visible=${visible}`);
          if (visible) {
            await loc.click().catch(() => {});
            return true;
          }
        }
        return false;
      };
      if (templatesOnly) {
        // Skip the first-run onboarding wizard back to the workspace shell;
        // the full harness passes through stages that leave it behind.
        await clickByRoleName([/voltar ao workspace/i], 'onboarding-back', 15000);
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      // A first-run guided tour overlay may appear and block clicks; skip it.
      await clickByRoleName([/pular|skip tour/i], 'tour-skip', 5000);
      await new Promise((resolve) => setTimeout(resolve, 600));
      // The shell may start with the sidebar collapsed; only toggle it when
      // the navigation entry is not already visible (the toggle flips state).
      const navFirstTry = await clickByRoleName([/personaliz/i, /marketplace/i], 'nav', 10000);
      if (!navFirstTry) {
        await clickByRoleName([/sidebar|barra lateral/i], 'sidebar-toggle', 10000);
        await new Promise((resolve) => setTimeout(resolve, 800));
        await clickByRoleName([/personaliz/i, /marketplace/i], 'nav', 30000);
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await clickByRoleName([/^conector/i], 'tab', 30000);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const section = activeMainPage.locator('[data-testid="template-catalog-section"]');
      const visible = await section.waitFor({ state: 'visible', timeout: 45000 }).then(() => true).catch(() => false);
      if (!visible) {
        const buttons = await activeMainPage.evaluate(() =>
          [...document.querySelectorAll('button')].slice(0, 40).map((b) => (b.textContent ?? '').trim().slice(0, 40)).filter(Boolean),
        ).catch(() => []);
        console.error(`[verify-f3] templatesShot buttons=${JSON.stringify(buttons)}`);
        await activeMainPage.screenshot({ path: path.join(shotDir, 'zavorth-templates-frontend.png') }).catch(() => {});
        assert.fail('Templates section did not become visible');
      }
      const cards = await activeMainPage.locator('[data-testid^="template-card-"]').count();
      const sectionText = await section.innerText().catch(() => '');
      console.error(`[verify-f3] templatesShot sectionText=${JSON.stringify(sectionText.slice(0, 400))}`);
      await section.scrollIntoViewIfNeeded().catch(() => {});
      await section.screenshot({ path: path.join(shotDir, 'zavorth-templates-section.png') }).catch(() => {});
      await activeMainPage.screenshot({ path: path.join(shotDir, 'zavorth-templates-frontend.png') }).catch(() => {});
      assert.ok(cards >= 4, `Templates section must list the builtin templates, got ${cards} cards`);
      console.error(`[verify-f3] templatesScreenshot cards=${cards}`);
      if (templatesOnly) {
        console.error('[verify-f3] templatesOnly complete');
        return;
      }
    }

    console.error('[verify-f3] stage: RestartRecovery-Setup');

    // Enqueue a due pending SQLite outbox submission right before closing Launch 1 cleanly to prove automatic Launch 2 restart recovery!
    const recoverySessionId = `live-restart-recovery-${Date.now()}`;
    const recoveryClientId = `cid-restart-live-${Date.now()}`;
    const setupWs = await openAuthenticatedGatewayWs(host, { query: { sessionId: recoverySessionId, replay: 'none' } });
    await setupWs.rpc('ping', {});
    setupWs.close();

    await activeMainPage.evaluate(async ({ sessionId, clientId }) => {
      const api = window.zavorthDesktop;
      const now = Date.now();
      const target = {
        id: sessionId,
        orgId: 'org-personal',
        backend: 'gateway',
        kind: 'dm',
        name: 'Restart Recovery Target',
        visibility: 'private',
        audienceRoleIds: [],
        memberSessionIds: [sessionId],
        sessionId,
        createdByUserId: 'user-local',
        createdAt: now,
        updatedAt: now,
      };
      const key = { orgId: 'org-personal', userId: 'user-local', clientId };
      const messageBody = 'Live Electron cold restart outbox recovery message ZAVORTH_RESTART_OK';
      const payloadJson = JSON.stringify({
        target: {
          id: sessionId,
          orgId: 'org-personal',
          kind: 'direct',
          backend: 'gateway',
          sessionId,
        },
        route: { kind: 'explicit_direct', sessionId },
        message: messageBody,
        clientId,
      });
      await api.ipcInvoke('zavorth:conversation:channel-upsert', target);
      await api.ipcInvoke('zavorth:conversation:submission-begin', {
        key,
        channel: target,
        message: {
          id: `msg-${clientId}`,
          orgId: 'org-personal',
          channelId: sessionId,
          author: { type: 'person', id: 'user-local' },
          role: 'user',
          body: messageBody,
          clientId,
          createdAt: now,
          updatedAt: now,
        },
        fingerprint: `fp-${clientId}`,
        createdAt: now,
        payloadJson,
      });
      await api.ipcInvoke('zavorth:conversation:outbox-mark-reconciliation', {
        key,
        workerId: 'launch-1-worker',
        error: 'Simulated unclean network interruption before restart',
        nextAttemptAt: now - 1000,
        updatedAt: now,
      });
    }, { sessionId: recoverySessionId, clientId: recoveryClientId });

    // Cleanly stop Launch 1 Electron before booting Launch 2
    const residualAfterLaunch1 = await stopElectronSession({
      ...activeSession,
      mainPage: activeMainPage,
      userDataDir,
    });
    activeSession = null;
    activeMainPage = null;
    assert.equal(residualAfterLaunch1.length, 0, 'Launch 1 must exit cleanly with 0 residual Electron processes');

    // =========================================================================
    // LAUNCH 2: Same userDataDir + same Gateway host -> WorkspaceShell startup
    //           OutboxRecoveryScheduler MUST automatically recover & deliver
    //           the queued due outbox submission ONCE with preserved route
    // =========================================================================
    const cdpPort2 = await getFreePort();
    activeSession = await launchElectronSession({
      cdpPort: cdpPort2,
      userDataDir,
      host,
      stderrChunks,
    });

    const pagesDeadline2 = Date.now() + 40000;
    let pages2 = [];
    while (Date.now() < pagesDeadline2) {
      pages2 = activeSession.browser.contexts().flatMap((ctx) => ctx.pages());
      if (pages2.some((p) => !p.url().includes('surface='))) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    activeMainPage = pages2.find((p) => !p.url().includes('surface='));
    assert.ok(activeMainPage, 'Launch 2 Main Electron BrowserWindow did not open');
    await activeMainPage.waitForLoadState('domcontentloaded');

    // Wait for automatic startup OutboxRecoveryScheduler in WorkspaceShell to drain pending outbox
    console.error('[verify-f3] stage: Launch2-WaitingOutboxRecovery');
    const recoveryDeadline = Date.now() + 90000;
    let recoverableLeft = 999;
    while (Date.now() < recoveryDeadline) {
      recoverableLeft = await activeMainPage.evaluate(async () => {
        const list = await window.zavorthDesktop.ipcInvoke('zavorth:conversation:outbox-list-recoverable', {
          orgId: 'org-personal',
          now: Date.now() + 60000,
          limit: 50,
        });
        return Array.isArray(list) ? list.length : -1;
      });
      if (recoverableLeft === 0) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(recoverableLeft, 0, 'Launch 2 startup recovery must automatically drain the pending outbox submission to completed');

    // Verify Gateway session history received the recovered message EXACTLY once (no duplicate!)
    const verifyWs = await openAuthenticatedGatewayWs(host, { query: { sessionId: recoverySessionId, replay: 'none' } });
    const recoveredHistory = await verifyWs.rpc('chat.history', { sessionId: recoverySessionId });
    verifyWs.close();
    const recoveredMsgs = (
      recoveredHistory?.session?.transcript ??
      recoveredHistory?.session?.messages ??
      recoveredHistory?.messages ??
      []
    ).filter((m) =>
      String(m.content || '').includes('ZAVORTH_RESTART_OK'),
    );
    assert.equal(
      recoveredMsgs.length,
      1,
      `Restart recovery must deliver persisted message exactly once with zero duplication, got ${recoveredMsgs.length}`,
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          webAppAuthStatus: authJson.ok,
          providerMode: host.providerMode,
          providerModel: host.providerModel,
          gatewayWsUrl: host.wsUrl,
          introAutoPlaySuppressed: true,
          islandViewCount: islandBehavior.verifiedViews.length,
          islandInteractiveVerified: islandBehavior.toggledSound,
          physicalAltSpaceTriggered: physicalAltSpaceToggled,
          companionSummoned: Boolean(companionOpenState?.visible),
          companionVoice: companionVoiceEvidence,
          quickEntrySubmitted,
          quickEntryReceipt,
          petOverlayVerified: true,
          wakeIndicatorVerified: true,
          restartOutboxRecoveredOnce: recoveredMsgs.length === 1,
          bridgeNamespaces: ['island', 'quickEntry', 'companion', 'petOverlay', 'introReveal', 'wakeIndicator'],
          gatewaySummary,
          findBarSummary,
          ptySummary,
          profilePoolSummary,
          codexSummary,
          cockpitSummary,
          conversationsSummary,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    mainError = err;
    console.error('[verify-f3] ERROR:', err);
    if (stderrChunks.length > 0) {
      console.error('[verify-f3] Electron stderr:\n' + stderrChunks.join('').slice(-4000));
    }
    throw err;
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    process.removeListener('SIGHUP', onSignal);
    await cleanupAll();
  }
}

async function mainStudio() {
  assert.ok(fs.existsSync(electronBinary), `Missing Electron binary at ${electronBinary}`);
  assert.ok(fs.existsSync(mainEntry), `Missing built dist-electron/main.js at ${mainEntry}`);
  assert.ok(fs.existsSync(distIndex), `Missing built dist/index.html at ${distIndex}`);

  for (const stalePid of listZavorthTestElectronPids()) {
    killPidTree(stalePid);
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-studio-live-electron-'));
  const host = await startRealWebAppGatewayHost(userDataDir);
  const cdpPort = await getFreePort();
  const stderrChunks = [];
  let session = null;
  let mainPage = null;

  const readCanvasDocument = async (sessionId) => mainPage.evaluate(async (id) => {
    const api = window.zavorthDesktop;
    try {
      const read = await api.ipcInvoke('gateway:call', {
        method: 'canvas.document.read',
        params: { sessionId: id },
      });
      return read?.document?.content ? { sessionId: id, content: read.document.content } : null;
    } catch {
      // Sessions without a canvas are expected before the first generation.
      return null;
    }
  }, sessionId);

  try {
    session = await launchElectronSession({
      cdpPort,
      userDataDir,
      host,
      stderrChunks,
    });
    mainPage = await waitForMainBrowserPage(session.browser);
    assert.ok(mainPage, 'Main Electron BrowserWindow did not open');
    await mainPage.waitForLoadState('domcontentloaded');
    const gateway = await verifyLiveGatewayConnection(mainPage);

    // A real gateway session is what the Studio generation bar needs.
    const newSessionButton = mainPage.getByTestId('sidebar-new-action-button');
    await newSessionButton.waitFor({ state: 'visible', timeout: 30000 });
    await mainPage.evaluate(() => {
      window.__zvNewSessionClicks = 0;
      document.addEventListener(
        'click',
        (event) => {
          const target = event.target;
          if (
            target instanceof Element
            && target.closest('[data-testid="sidebar-new-action-button"]')
          ) {
            window.__zvNewSessionClicks += 1;
          }
        },
        true,
      );
    });
    let clickStalled = false;
    try {
      await newSessionButton.click({ timeout: 15000 });
    } catch {
      // Chromium can stall the input acknowledgement while React swaps the
      // welcome surface for the new session; the click may still be delivered.
      clickStalled = true;
    }
    const clickCount = await mainPage
      .evaluate(() => window.__zvNewSessionClicks ?? 0)
      .catch(() => -1);
    console.error(
      '[verify-studio] new session click count:',
      clickCount,
      'stalled:',
      clickStalled,
    );

    const readSessionId = () => mainPage.evaluate(() => {
      const item = document.querySelector('[data-testid^="session-item-"]');
      const testId = item?.getAttribute('data-testid') ?? '';
      return testId.startsWith('session-item-')
        ? testId.slice('session-item-'.length)
        : '';
    });

    const waitForSession = async (timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const sessionId = await readSessionId();
        if (sessionId) return sessionId;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return '';
    };

    let studioSessionId = await waitForSession(5000);
    if (!studioSessionId) {
      // The palette advertises the same action; use it when the sidebar click
      // did not reach the handler.
      await mainPage.getByTestId('sidebar-command-search-pill').click();
      const palette = mainPage.getByTestId('command-palette-modal');
      await palette.waitFor({ state: 'visible', timeout: 10000 });
      await mainPage.getByTestId('command-palette-input').fill('conversa');
      const newSessionItem = mainPage
        .getByTestId('command-palette-item')
        .filter({ hasText: /Nova conversa|New Chat/i })
        .first();
      if ((await newSessionItem.count()) === 0) {
        await mainPage.getByTestId('command-palette-input').fill('session');
      }
      await mainPage
        .getByTestId('command-palette-item')
        .filter({ hasText: /Nova conversa|New Chat/i })
        .first()
        .click();
      studioSessionId = await waitForSession(20000);
    }
    console.error(
      '[verify-studio] session after new action:',
      JSON.stringify({ clickCount, clickStalled, studioSessionId }),
    );
    assert.ok(studioSessionId, 'The new-session action must create a session');

    // Open the right rail through the command palette action the UI advertises.
    await mainPage.getByTestId('sidebar-command-search-pill').click();
    const palette = mainPage.getByTestId('command-palette-modal');
    await palette.waitFor({ state: 'visible', timeout: 10000 });
    await mainPage.getByTestId('command-palette-input').fill('right panel');
    await mainPage
      .getByTestId('command-palette-item')
      .filter({ hasText: 'Ctrl+Shift+B' })
      .first()
      .click();

    const railTab = mainPage.getByTestId('dev-preview-tab-btn');
    await railTab.waitFor({ state: 'visible', timeout: 15000 });
    await railTab.click();
    await mainPage.getByTestId('dev-preview-tab-studio').click();

    const studio = mainPage.getByTestId('studio-canvas-view');
    await studio.waitFor({ state: 'visible', timeout: 15000 });
    const brief = studio.getByTestId('studio-generate-input');
    const generate = studio.getByTestId('studio-generate-bar').getByRole('button');

    const sessionDeadline = Date.now() + 30000;
    while (await brief.isDisabled()) {
      if (Date.now() > sessionDeadline) {
        throw new Error('The Studio generate bar never received a session id');
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    await brief.fill(
      'Generate a minimal live acceptance dashboard with a heading and a refresh button.',
    );
    await generate.click();

    const preview = studio.locator('iframe');
    await preview.waitFor({ state: 'attached', timeout: 60000 });
    const generatedDeadline = Date.now() + 60000;
    let previewHtml = '';
    while (Date.now() < generatedDeadline) {
      previewHtml = (await preview.getAttribute('srcdoc')) || '';
      if (previewHtml.includes('Live Studio Acceptance')) break;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    assert.ok(
      previewHtml.includes('Live Studio Acceptance'),
      'The generated document must reach the preview iframe',
    );
    assert.ok(
      previewHtml.includes('data-zv-id="live-studio-heading"'),
      'The generated document must keep its stable anchor',
    );

    // The persisted attempt is authoritative; allow the read to catch up with
    // the generation answer instead of assuming the write is instantly visible.
    let generated = null;
    const persistedDeadline = Date.now() + 15000;
    while (Date.now() < persistedDeadline) {
      generated = await readCanvasDocument(studioSessionId);
      if (generated?.content.includes('Live Studio Acceptance')) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(
      generated?.content.includes('Live Studio Acceptance'),
      'The generated document must be readable through canvas.document.read',
    );
    assert.ok(
      generated.content.includes('data-zv-id="live-studio-heading"'),
      'The persisted document must match the preview',
    );

    await studio.getByTestId('studio-tab-editor').click();
    const editor = studio.getByTestId('studio-editor-textarea');
    await editor.waitFor({ state: 'visible', timeout: 10000 });
    const before = await editor.inputValue();
    assert.ok(before.includes('Live Studio Acceptance'), 'The editor must open the generated bytes');

    const edited = before.replace(
      '</body>',
      '<p data-zv-id="live-studio-edit">Edited in live Electron</p></body>',
    );
    assert.notEqual(edited, before, 'The live edit must change the document');
    await editor.fill(edited);
    await studio.getByTestId('studio-editor-panel').getByRole('button').last().click();

    const savedDeadline = Date.now() + 30000;
    let saved = null;
    while (Date.now() < savedDeadline) {
      saved = await readCanvasDocument(studioSessionId);
      if (saved?.content.includes('data-zv-id="live-studio-edit"')) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(
      saved?.content.includes('data-zv-id="live-studio-edit"'),
      'The edited bytes must persist through canvas.document.write',
    );

    const saveButton = studio.getByTestId('studio-editor-panel').getByRole('button').last();
    const cleanDeadline = Date.now() + 10000;
    while (!(await saveButton.isDisabled())) {
      if (Date.now() > cleanDeadline) {
        throw new Error('The editor never returned to the saved state');
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    await mainPage.getByTestId('dev-preview-tab-btn').click();
    await mainPage.getByTestId('dev-preview-tab-files').click();
    await studio.waitFor({ state: 'detached', timeout: 10000 });
    await mainPage.getByTestId('dev-preview-tab-btn').click();
    await mainPage.getByTestId('dev-preview-tab-studio').click();

    const reopenedStudio = mainPage.getByTestId('studio-canvas-view');
    await reopenedStudio.waitFor({ state: 'visible', timeout: 15000 });
    const reopenedEditor = reopenedStudio.getByTestId('studio-editor-textarea');
    await reopenedEditor.waitFor({ state: 'visible', timeout: 15000 });
    const reopened = await reopenedEditor.inputValue();
    assert.ok(
      reopened.includes('data-zv-id="live-studio-edit"'),
      'Reopening the pane must show the saved edit',
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          providerMode: host.providerMode,
          gateway,
          sessionId: generated.sessionId,
          generatedChars: generated.content.length,
          previewVerified: true,
          editPersisted: true,
          reopenedVerified: true,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error('[verify-studio] ERROR:', error);
    if (mainPage) {
      await captureRendererSnapshot(mainPage, 'studio-failure', stderrChunks).catch((snapshotError) => {
        console.error('[verify-studio] Failure snapshot failed:', snapshotError);
      });
    }
    if (stderrChunks.length > 0) {
      console.error('[verify-studio] Electron stderr:\n' + stderrChunks.join('').slice(-4000));
    }
    throw error;
  } finally {
    if (session) {
      const residual = await stopElectronSession({ ...session, mainPage, userDataDir });
      if (residual.length > 0) {
        console.error('[verify-studio] Lingering Electron processes after cleanup:', residual.join(', '));
      }
    }
    await host.close();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        break;
      } catch (error) {
        if (attempt === 4) {
          console.error('[verify-studio] Could not remove the temporary user data directory:', error);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }
  }
}

if (studioOnly) {
  await mainStudio();
} else {
  await main();
}
process.exit(0);
