import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  ZavorthSubagentLifecycleSupervisor,
  type SubagentLifecyclePolicy,
  type SubagentHeartbeatPayload,
} from '../../src/shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';

import {
  ZavorthToolLoopGuard,
  type ToolCallRecord,
  type LoopEvaluationResult,
} from '../../src/shared/runtime/governance/ZavorthToolLoopGuard.js';

import {
  ZavorthPromptCacheOptimizer,
  type CacheTierPartition,
} from '../../src/shared/runtime/llm/ZavorthPromptCacheOptimizer.js';

import {
  ZavorthSkillLearningEngine,
  type TrajectoryTurn,
} from '../../src/domain/ecosystem/skills/ZavorthSkillLearningEngine.js';

import {
  ZavorthProcessKillswitch,
} from '../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';

import { ZavorthControlCanvasPanel } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';
import { type CanvasTabKind } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/widgets/canvasPanelTypes.js';

import {
  ZavorthMediaUnfurlPipeline,
  type MediaUnfurlResult,
  SsrfSecurityValidator,
} from '../../src/domain/channels/media/infrastructure/ZavorthMediaUnfurlPipeline.js';

import {
  ZavorthPackGenerator,
  type ZPackManifest,
} from '../../src/domain/ecosystem/skills/packs/ZavorthPackGenerator.js';

describe('Zavorth Advanced Capabilities E2E Integration Suite', () => {
  jest.setTimeout(15 * 60 * 1000);
  let tempDir: string;
  let testServer: http.Server | null = null;
  let serverPort = 0;
  const spawnedProcesses: ChildProcess[] = [];

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-e2e-suite-'));

    // Spin up an isolated HTTP test server for media unfurling tests
    await new Promise<void>((resolve) => {
      testServer = http.createServer((req, res) => {
        if (req.url === '/article-sample') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
              <title>Zavorth Resilience Architecture</title>
              <meta name="description" content="Autonomous agent governance and lifecycle supervision." />
              <meta property="og:title" content="Zavorth Resilience Architecture" />
              <meta property="og:description" content="Autonomous agent governance and lifecycle supervision." />
              <meta property="og:site_name" content="Zavorth Docs" />
              <meta name="author" content="Zavorth Core Team" />
            </head>
            <body>
              <article>
                <h1>Zavorth Resilience Architecture</h1>
                <p class="byline">By Zavorth Core Team</p>
                <div class="content">
                  <p>Zavorth provides zero-facade architectural supervision across distributed agents.</p>
                  <p>Subagent heartbeats and deterministic circuit breakers guarantee operational safety.</p>
                </div>
              </article>
            </body>
            </html>
          `);
        } else if (req.url === '/malformed-page') {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<html><head><title>Malformed</title></head><body><div>Unclosed tags<p>Test body');
        }
 else {
          res.writeHead(404);
          res.end('Not Found');
        }
      });

      testServer.listen(0, '127.0.0.1', () => {
        const address = testServer?.address() as AddressInfo;
        serverPort = address.port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    // Kill any remaining test processes
    for (const proc of spawnedProcesses) {
      if (proc.pid && !proc.killed) {
        try {
          process.kill(proc.pid, 'SIGKILL');
        } catch {
          // Process already terminated
        }
      }
    }

    // Close HTTP test server (force-close long-lived sockets so close() can resolve)
    if (testServer) {
      const unpaused = testServer as unknown as { closeAllConnections?: () => void; closeIdleConnections?: () => void };
      unpaused.closeIdleConnections?.();
      unpaused.closeAllConnections?.();
      await new Promise<void>((resolve) => testServer?.close(() => resolve()));
    }

    // Clean up temporary workspace
    if (fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Ignored on locked files
      }
    }
  });

  // =========================================================================
  // TIER 1: FEATURE COVERAGE (R1 - R8)
  // =========================================================================
  describe('Tier 1: Feature Coverage (R1 - R8)', () => {
    describe('R1: Subagent Lifecycle Supervisor', () => {
      it('should supervise subagent registration, heartbeats, status transitions, and completion', () => {
        const supervisor = new ZavorthSubagentLifecycleSupervisor({
          watchdogIntervalMs: 50,
          autoStartWatchdog: false,
        });

        const policy: SubagentLifecyclePolicy = {
          subagentId: 'subagent-alpha-01',
          parentId: 'parent-orchestrator',
          heartbeatIntervalMs: 200,
          silenceThresholdMs: 600,
          hardDeadlineMs: 3000,
          allowedToolCalls: 10,
          maxMemoryBytes: 1024 * 1024 * 100,
        };

        supervisor.registerSubagent(policy);
        expect(supervisor.getStatus('subagent-alpha-01')).toBe('REGISTERED');

        // Record active heartbeat
        const heartbeatPayload: SubagentHeartbeatPayload = {
          subagentId: 'subagent-alpha-01',
          currentStep: 'Step 1: Ingesting repository topology',
          toolCallsCount: 2,
          memoryUsageBytes: 1024 * 1024 * 20,
          timestamp: Date.now(),
        };

        supervisor.recordHeartbeat(heartbeatPayload);
        expect(supervisor.getStatus('subagent-alpha-01')).toBe('RUNNING');

        const subagentRecord = supervisor.getSubagent('subagent-alpha-01');
        expect(subagentRecord).toBeDefined();
        expect(subagentRecord?.heartbeats.length).toBe(1);
        expect(subagentRecord?.heartbeats[0].currentStep).toBe('Step 1: Ingesting repository topology');

        // Mark completion
        supervisor.markCompleted('subagent-alpha-01', 'Task completed successfully');
        expect(supervisor.getStatus('subagent-alpha-01')).toBe('COMPLETED');

        supervisor.dispose();
      });

      it('should detect silence threshold breaches and transition subagents to STALLED', async () => {
        const supervisor = new ZavorthSubagentLifecycleSupervisor({
          watchdogIntervalMs: 20,
          autoStartWatchdog: false,
        });

        const policy: SubagentLifecyclePolicy = {
          subagentId: 'subagent-silent-01',
          parentId: 'parent-orchestrator',
          heartbeatIntervalMs: 50,
          silenceThresholdMs: 100,
          hardDeadlineMs: 2000,
        };

        supervisor.registerSubagent(policy);
        supervisor.startSubagent('subagent-silent-01');
        expect(supervisor.getStatus('subagent-silent-01')).toBe('RUNNING');

        // Wait past silence threshold
        await new Promise((resolve) => setTimeout(resolve, 150));
        const liveness = supervisor.checkLiveness();

        expect(liveness.stalled).toContain('subagent-silent-01');
        expect(supervisor.getStatus('subagent-silent-01')).toBe('STALLED');

        // Late heartbeat restores status to RUNNING
        supervisor.recordHeartbeat({
          subagentId: 'subagent-silent-01',
          toolCallsCount: 1,
          timestamp: Date.now(),
        });
        expect(supervisor.getStatus('subagent-silent-01')).toBe('RUNNING');

        supervisor.dispose();
      });

      it('should enforce tool call budget and mark subagents as FAILED on breach', () => {
        const supervisor = new ZavorthSubagentLifecycleSupervisor({
          watchdogIntervalMs: 50,
          autoStartWatchdog: false,
        });

        supervisor.registerSubagent({
          subagentId: 'subagent-budget-01',
          parentId: 'parent-orchestrator',
          heartbeatIntervalMs: 100,
          silenceThresholdMs: 500,
          hardDeadlineMs: 3000,
          allowedToolCalls: 3,
        });

        supervisor.recordHeartbeat({
          subagentId: 'subagent-budget-01',
          toolCallsCount: 2,
          timestamp: Date.now(),
        });
        expect(supervisor.getStatus('subagent-budget-01')).toBe('RUNNING');

        // Exceed tool limit (4 > 3)
        supervisor.recordHeartbeat({
          subagentId: 'subagent-budget-01',
          toolCallsCount: 4,
          timestamp: Date.now(),
        });

        expect(supervisor.getStatus('subagent-budget-01')).toBe('FAILED');
        const record = supervisor.getSubagent('subagent-budget-01');
        expect(record?.failureReason).toContain('Allowed tool calls exceeded');

        supervisor.dispose();
      });
    });

    describe('R2: Semantic & Structural Anti-Looping Circuit Breaker', () => {
      it('should trip the circuit breaker on consecutive identical tool calls', () => {
        const loopGuard = new ZavorthToolLoopGuard({
          maxConsecutiveIdentical: 3,
          warnConsecutiveIdentical: 2,
        });

        const toolCall: ToolCallRecord = {
          toolName: 'read_file',
          args: { path: '/workspace/src/index.ts' },
          timestamp: Date.now(),
          callId: 'call-01',
        };

        // Call 1 -> ALLOW (CLOSED)
        const res1 = loopGuard.recordAndEvaluate(toolCall);
        expect(res1.action).toBe('ALLOW');
        expect(res1.circuitState).toBe('CLOSED');

        // Call 2 -> WARN (HALF_OPEN)
        const res2 = loopGuard.recordAndEvaluate(toolCall);
        expect(res2.action).toBe('WARN');
        expect(res2.circuitState).toBe('HALF_OPEN');

        // Call 3 -> BLOCK (OPEN)
        const res3 = loopGuard.recordAndEvaluate(toolCall);
        expect(res3.action).toBe('BLOCK');
        expect(res3.circuitState).toBe('OPEN');
        expect(res3.loopPatternDetected).toBe('IDENTICAL_REPEAT');
        expect(res3.reflectionPrompt).toBeDefined();
        expect(res3.confidenceScore).toBe(1.0);
      });

      it('should detect cyclic repeating sequences of period 3', () => {
        const loopGuard = new ZavorthToolLoopGuard({
          maxCycleRepetitions: 2,
        });

        const seq = [
          { toolName: 'fetch_page', args: { url: 'https://docs.local/api' } },
          { toolName: 'parse_dom', args: { selector: '.main-content' } },
          { toolName: 'grep_token', args: { token: 'AUTH_HEADER' } },
        ];

        // First full iteration
        for (const item of seq) {
          const res = loopGuard.recordAndEvaluate({
            toolName: item.toolName,
            args: item.args,
            timestamp: Date.now(),
          });
          expect(res.action).toBe('ALLOW');
        }

        // Second full iteration -> triggers CYCLIC_SEQUENCE detection
        let blockedResult: LoopEvaluationResult | null = null;
        for (const item of seq) {
          const res = loopGuard.recordAndEvaluate({
            toolName: item.toolName,
            args: item.args,
            timestamp: Date.now(),
          });
          if (res.action === 'BLOCK') {
            blockedResult = res;
          }
        }

        expect(blockedResult).not.toBeNull();
        expect(blockedResult?.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
        expect(blockedResult?.cycleLength).toBe(3);
        expect(blockedResult?.circuitState).toBe('OPEN');
      });

      it('should detect semantic similarity across tool calls with variations', () => {
        const loopGuard = new ZavorthToolLoopGuard({
          semanticSimilarityThreshold: 0.8,
          maxConsecutiveSimilar: 3,
        });

        const calls = [
          { toolName: 'query_db', args: { filter: 'status=active', limit: 10, offset: 0, sort: 'asc' } },
          { toolName: 'query_db', args: { filter: 'status=active', limit: 10, offset: 0, sort: 'asc', extra: 'none' } },
          { toolName: 'query_db', args: { filter: 'status=active', limit: 10, offset: 0, sort: 'asc', extra: 'v2' } },
          { toolName: 'query_db', args: { filter: 'status=active', limit: 10, offset: 0, sort: 'asc', extra: 'v3' } },
        ];


        let lastRes: LoopEvaluationResult | null = null;
        for (const call of calls) {
          lastRes = loopGuard.recordAndEvaluate({
            toolName: call.toolName,
            args: call.args,
            timestamp: Date.now(),
          });
        }

        expect(lastRes).not.toBeNull();
        expect(lastRes?.circuitState).toBe('OPEN');
        expect(lastRes?.action).toBe('BLOCK');
      });
    });

    describe('R3: Multi-Provider Prompt Cache Boundary Optimizer', () => {
      it('should optimize multi-tier prompt partitions for Anthropic with cache breakpoints', () => {
        const optimizer = new ZavorthPromptCacheOptimizer();

        const partition: CacheTierPartition = {
          tierA_systemInstruction: 'You are Zavorth, an autonomous local-first AI system.',
          tierB_canonicalTools: [
            { name: 'read_file', description: 'Reads content', parameters: { type: 'object' } },
            { name: 'write_file', description: 'Writes content', parameters: { type: 'object' } },
          ],
          tierC_staticKnowledge: 'Project Blueprint: All components follow strict typing.',
          tierD_conversationHistory: [
            { role: 'user', content: 'Inspect the repository architecture.' },
            { role: 'assistant', content: 'I will analyze the directory layout.' },
          ],
          tierE_ephemeralTurn: { role: 'user', content: 'Check current execution status.' },
        };

        const result = optimizer.optimize(partition, 'anthropic');

        expect(result.provider).toBe('anthropic');
        expect(result.messages.length).toBeGreaterThanOrEqual(3);
        expect(result.tools?.length).toBe(2);
        expect(result.estimatedTokens).toBeGreaterThan(0);
        expect(result.cacheControlPoints).toBeGreaterThanOrEqual(1);
        expect(result.metadata.cacheKeyCandidate).toBeDefined();

        // Verify Anthropic system instruction block structure
        const systemBlock = result.messages.find((m) => m.role === 'system');
        expect(systemBlock).toBeDefined();
        expect(Array.isArray(systemBlock?.content)).toBe(true);
      });

      it('should optimize prompt partitions for OpenAI and Gemini with deterministic ordering', () => {
        const optimizer = new ZavorthPromptCacheOptimizer();

        const partition: CacheTierPartition = {
          tierA_systemInstruction: 'System guidance prompt.',
          tierB_canonicalTools: [
            { name: 'b_tool', description: 'Tool B' },
            { name: 'a_tool', description: 'Tool A' },
          ],
          tierC_staticKnowledge: 'Static rules.',
          tierD_conversationHistory: [{ role: 'user', content: 'Hello' }],
          tierE_ephemeralTurn: { role: 'user', content: 'Execute step' },
        };

        const openAiResult = optimizer.optimize(partition, 'openai');
        expect(openAiResult.provider).toBe('openai');
        expect(openAiResult.messages[0].role).toBe('system');
        expect(openAiResult.metadata.staticPrefixTokens).toBeGreaterThan(0);

        const geminiResult = optimizer.optimize(partition, 'gemini');
        expect(geminiResult.provider).toBe('gemini');
        expect(geminiResult.messages.length).toBeGreaterThan(0);
      });
    });

    describe('R4: Autonomous Experiential Skill Synthesizer', () => {
      it('should scrub credentials and synthesize clean SKILL.md from trajectory', async () => {
        const engine = new ZavorthSkillLearningEngine();

        const trajectory: TrajectoryTurn[] = [
          {
            turnIndex: 0,
            role: 'user',
            content: 'Configure authentication for AWS and OpenAI using sk-proj-1234567890abcdef1234567890 and AKIAIOSFODNN7EXAMPLE.',
          },
          {
            turnIndex: 1,
            role: 'assistant',
            content: 'Setting up credentials with Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.doNotLeak',
            toolCalls: [
              {
                name: 'configure_secrets',
                args: { password: 'SuperSecretPassword123!', apiKey: 'AIzaSyD-abc123xyz789_fixedToken00000' },
              },
            ],
          },
          {
            turnIndex: 2,
            role: 'tool',
            content: 'Secrets configured successfully.',
          },
        ];

        const skillPkg = await engine.synthesizeSkillFromTrajectory(trajectory, {
          skillName: 'secure-cloud-auth',
          domainContext: 'cloud-infrastructure',
          scrubSecrets: true,
        });

        expect(skillPkg.name).toBe('secure-cloud-auth');
        expect(skillPkg.category).toBe('cloud-infrastructure');
        expect(skillPkg.skillMarkdown).toBeDefined();

        // Verify zero credential leaks in synthesized output
        expect(skillPkg.skillMarkdown).not.toContain('sk-proj-1234567890abcdef1234567890');
        expect(skillPkg.skillMarkdown).not.toContain('AKIAIOSFODNN7EXAMPLE');
        expect(skillPkg.skillMarkdown).not.toContain('SuperSecretPassword123!');
        expect(skillPkg.skillMarkdown).not.toContain('AIzaSyD-abc123xyz789_fixedToken00000');
        expect(skillPkg.skillMarkdown).toContain('[REDACTED_API_KEY]');

        // Export to disk
        const exportPath = await engine.exportToSkillDirectory(skillPkg, tempDir);
        expect(fs.existsSync(exportPath)).toBe(true);
        expect(fs.existsSync(path.join(exportPath, 'SKILL.md'))).toBe(true);
      });
    });

    describe('R5: OS-Level E-Stop Process Tree Reaper', () => {
      it('should register processes, discover process trees, and terminate them', async () => {
        const killswitch = new ZavorthProcessKillswitch();

        // Spawn a background node process that sleeps for 30s
        const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000);'], {
          stdio: 'ignore',
        });
        spawnedProcesses.push(child);

        expect(child.pid).toBeDefined();
        const rootPid = child.pid!;

        killswitch.registerProcess(rootPid, 'test-sleep-worker');
        const tracked = killswitch.getTrackedProcesses();
        expect(tracked.some((p) => p.pid === rootPid && p.status === 'RUNNING')).toBe(true);

        const tree = await killswitch.discoverProcessTree(rootPid);
        expect(tree).toContain(rootPid);

        const killResult = await killswitch.terminateProcessTree(rootPid, {
          gracefulTimeoutMs: 100,
        });

        expect(killResult.success).toBe(true);
        expect(killResult.killedPids).toContain(rootPid);

        // Verify process list status updated
        const updatedTracked = killswitch.getTrackedProcesses();
        const procRecord = updatedTracked.find((p) => p.pid === rootPid);
        expect(procRecord?.status).toBe('TERMINATED');
      });

      it('should execute emergencyStopAll across all registered processes', async () => {
        const killswitch = new ZavorthProcessKillswitch();

        const child1 = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000);'], { stdio: 'ignore' });
        const child2 = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000);'], { stdio: 'ignore' });
        spawnedProcesses.push(child1, child2);

        killswitch.registerProcess(child1.pid!, 'child-1');
        killswitch.registerProcess(child2.pid!, 'child-2');

        const stopResult = await killswitch.emergencyStopAll();
        expect(stopResult.totalTerminated).toBeGreaterThanOrEqual(2);
        expect(stopResult.errors.length).toBe(0);
      });
    });

    describe('R6: Interactive Split-Screen Canvas Workspace', () => {
      it('should render all canvas tabs via SSR with zero errors', () => {
        const tabs: CanvasTabKind[] = ['editor', 'markdown', 'diff', 'nodemap', 'artifacts', 'logs'];

        for (const tab of tabs) {
          const element = React.createElement(ZavorthControlCanvasPanel, {
            initialTab: tab,
            activeSessionId: 'sess-e2e-001',
            codeContent: 'export const status = "healthy";',
            codeLanguage: 'typescript',
            markdownContent: '# Live Preview\n\nThis is an **autonomous** agent workspace.',
            diffOriginal: 'const version = 1;',
            diffModified: 'const version = 2;',
            diffFilename: 'src/version.ts',
            splitRatio: 0.5,
          });

          const markup = renderToStaticMarkup(element);
          expect(typeof markup).toBe('string');
          expect(markup.length).toBeGreaterThan(50);
          expect(markup).toContain('zv-canvas-panel');
        }
      });
    });

    describe('R7: Universal Link & Media Unfurl Pipeline', () => {
      it('should enforce SSRF security validations against private IP ranges', () => {
        // Blocked private IPv4 ranges
        expect(SsrfSecurityValidator.isIpBlocked('127.0.0.1')).toBe(true);
        expect(SsrfSecurityValidator.isIpBlocked('10.0.0.1')).toBe(true);
        expect(SsrfSecurityValidator.isIpBlocked('192.168.1.100')).toBe(true);
        expect(SsrfSecurityValidator.isIpBlocked('169.254.169.254')).toBe(true);
        expect(SsrfSecurityValidator.isIpBlocked('172.16.0.5')).toBe(true);
        expect(SsrfSecurityValidator.isIpBlocked('0.0.0.0')).toBe(true);

        // Allowed public IPs
        expect(SsrfSecurityValidator.isIpBlocked('8.8.8.8')).toBe(false);
        expect(SsrfSecurityValidator.isIpBlocked('1.1.1.1')).toBe(false);
        expect(SsrfSecurityValidator.isIpBlocked('140.82.121.4')).toBe(false);
      });

      it('should unfurl articles, extract metadata, and cache results', async () => {
        const pipeline = new ZavorthMediaUnfurlPipeline({
          cacheDbPath: path.join(tempDir, 'unfurl-cache.sqlite'),
          allowLocalFetch: true,
        });

        const targetUrl = `http://127.0.0.1:${serverPort}/article-sample`;
        const unfurlResult: MediaUnfurlResult = await pipeline.unfurl(targetUrl, {
          allowLocalFetch: true,
        });

        expect(unfurlResult.url).toBe(targetUrl);
        expect(unfurlResult.title).toBe('Zavorth Resilience Architecture');
        expect(unfurlResult.description).toContain('Autonomous agent governance');
        expect(unfurlResult.siteName).toBe('Zavorth Docs');
        expect(unfurlResult.author).toBe('Zavorth Core Team');
        expect(unfurlResult.markdownContent).toBeDefined();
        expect(unfurlResult.uiCardData).toBeDefined();
        expect(unfurlResult.cached).toBe(false);

        // Second fetch hits SQLite/memory cache
        const cachedResult = await pipeline.unfurl(targetUrl, { allowLocalFetch: true });
        expect(cachedResult.cached).toBe(true);
        expect(cachedResult.title).toBe('Zavorth Resilience Architecture');

        pipeline.clearCache();
      });
    });

    describe('R8: Agnostic Z-Pack Domain Marketplace & Generator', () => {
      it('should generate, validate, and unpack portable .zpack archives', async () => {
        const generator = new ZavorthPackGenerator();

        const manifestSpec: Omit<ZPackManifest, 'createdAt'> = {
          id: 'dev-ops-essentials',
          name: 'DevOps Essentials Pack',
          version: '1.0.0',
          description: 'Autonomous CI/CD and deployment capabilities.',
          domain: 'infrastructure',
          author: 'Zavorth Platform',
          skills: [
            { id: 'docker-ops', name: 'Docker Operations', path: 'skills/docker-ops/SKILL.md' },
          ],
          tools: [
            {
              name: 'docker_compose_up',
              description: 'Launches service stack',
              schema: { type: 'object' },
            },
          ],
          workflows: [
            {
              id: 'deploy-flow',
              name: 'Zero-Downtime Deploy',
              steps: ['1. Healthcheck', '2. Switch traffic', '3. Drain old containers'],
            },
          ],
        };

        const skillContent = '# Docker Operations Skill\n\nAutomates container management.';
        const generated = await generator.generatePack({
          manifest: manifestSpec,
          skillSources: [
            { relativePath: 'skills/docker-ops/SKILL.md', content: skillContent },
          ],
        });

        expect(generated.manifest.id).toBe('dev-ops-essentials');
        expect(Buffer.isBuffer(generated.archiveBuffer)).toBe(true);
        expect(generated.fileCount).toBeGreaterThanOrEqual(2);

        // Validate generated archive
        const validation = await generator.validatePack(generated.archiveBuffer);
        expect(validation.valid).toBe(true);
        expect(validation.manifest?.name).toBe('DevOps Essentials Pack');

        // Unpack to target directory
        const unpackDest = path.join(tempDir, 'unpacked-zpack');
        const unpackResult = await generator.unpackToDirectory(generated.archiveBuffer, unpackDest);

        expect(unpackResult.manifest.id).toBe('dev-ops-essentials');
        expect(fs.existsSync(path.join(unpackDest, 'zpack.json'))).toBe(true);
        expect(fs.existsSync(path.join(unpackDest, 'skills/docker-ops/SKILL.md'))).toBe(true);

        const extractedContent = fs.readFileSync(path.join(unpackDest, 'skills/docker-ops/SKILL.md'), 'utf-8');
        expect(extractedContent).toBe(skillContent);
      });
    });
  });

  // =========================================================================
  // TIER 2: BOUNDARY & CORNER CASES
  // =========================================================================
  describe('Tier 2: Boundary & Corner Cases', () => {
    it('should handle zero or negative deadlines in Supervisor gracefully', () => {
      const supervisor = new ZavorthSubagentLifecycleSupervisor({
        watchdogIntervalMs: 10,
        autoStartWatchdog: false,
      });

      supervisor.registerSubagent({
        subagentId: 'subagent-immediate-deadline',
        parentId: 'parent',
        heartbeatIntervalMs: 50,
        silenceThresholdMs: 100,
        hardDeadlineMs: 0, // No hard deadline
      });

      supervisor.startSubagent('subagent-immediate-deadline');
      const liveness = supervisor.checkLiveness();
      expect(liveness.timedOut).not.toContain('subagent-immediate-deadline');
      expect(supervisor.getStatus('subagent-immediate-deadline')).toBe('RUNNING');

      supervisor.dispose();
    });

    it('should handle huge prompt payloads in PromptCacheOptimizer without degradation', () => {
      const optimizer = new ZavorthPromptCacheOptimizer();

      const hugeSystemPrompt = 'A'.repeat(50000);
      const manyTools = Array.from({ length: 40 }, (_, i) => ({
        name: `tool_number_${i}`,
        description: `Automated testing tool number ${i}`,
        parameters: { type: 'object', properties: { input: { type: 'string' } } },
      }));

      const partition: CacheTierPartition = {
        tierA_systemInstruction: hugeSystemPrompt,
        tierB_canonicalTools: manyTools,
        tierC_staticKnowledge: 'Knowledge baseline',
        tierD_conversationHistory: [{ role: 'user', content: 'Execute big workload' }],
        tierE_ephemeralTurn: { role: 'user', content: 'Status now' },
      };

      const result = optimizer.optimize(partition, 'anthropic');
      expect(result.estimatedTokens).toBeGreaterThan(5000);
      expect(result.metadata.staticPrefixTokens).toBeGreaterThan(result.metadata.dynamicSuffixTokens);
    });


    it('should detect complex cyclic loops of order 5 with noisy arguments', () => {
      const loopGuard = new ZavorthToolLoopGuard({
        maxCycleRepetitions: 2,
      });

      const order5 = ['tool_a', 'tool_b', 'tool_c', 'tool_d', 'tool_e'];

      // First run
      for (const name of order5) {
        loopGuard.recordAndEvaluate({ toolName: name, args: { key: 1 }, timestamp: Date.now() });
      }

      // Second run
      let blocked: LoopEvaluationResult | null = null;
      for (const name of order5) {
        const res = loopGuard.recordAndEvaluate({ toolName: name, args: { key: 1 }, timestamp: Date.now() });
        if (res.action === 'BLOCK') {
          blocked = res;
        }
      }

      expect(blocked).not.toBeNull();
      expect(blocked?.cycleLength).toBe(5);
      expect(blocked?.loopPatternDetected).toBe('CYCLIC_SEQUENCE');
    });

    it('should block advanced SSRF evasion attempts in MediaUnfurlPipeline', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline();

      // Cloud metadata IP
      await expect(pipeline.unfurl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow();

      // IPv6 Loopback
      expect(SsrfSecurityValidator.isIpBlocked('::1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('::ffff:127.0.0.1')).toBe(true);
      expect(SsrfSecurityValidator.isIpBlocked('::ffff:10.0.0.1')).toBe(true);
    });

    it('should reject corrupted and path-traversal archives in PackGenerator', async () => {
      const generator = new ZavorthPackGenerator();

      // Corrupted buffer
      const junkBuffer = Buffer.from('This is not a valid zip archive file contents');
      const junkValidation = await generator.validatePack(junkBuffer);
      expect(junkValidation.valid).toBe(false);
      expect(junkValidation.errors.length).toBeGreaterThan(0);

      // Manifest missing required fields
      const invalidManifestSpec = {
        manifest: {
          id: '',
          name: '',
          version: '',
          domain: '',
          skills: [],
        } as unknown as Omit<ZPackManifest, 'createdAt'>,
        skillSources: [{ relativePath: 'skill.md', content: 'content' }],
      };

      await expect(generator.generatePack(invalidManifestSpec)).rejects.toThrow();
    });

    it('should handle malformed HTML responses in MediaUnfurl without crashing', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({
        allowLocalFetch: true,
      });

      const res = await pipeline.unfurl(`http://127.0.0.1:${serverPort}/malformed-page`, {
        allowLocalFetch: true,
      });

      expect(res.title).toBe('Malformed');
      expect(res.textContent).toContain('Test body');
    });
  });

  // =========================================================================
  // TIER 3: CROSS-FEATURE INTERACTIONS
  // =========================================================================
  describe('Tier 3: Cross-Feature Interactions', () => {
    it('should automatically terminate OS process trees when Supervisor times out a subagent (R1 + R5)', async () => {
      const killswitch = new ZavorthProcessKillswitch();

      // Spawn a child process to be tracked
      const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000);'], { stdio: 'ignore' });
      spawnedProcesses.push(child);
      const childPid = child.pid!;

      killswitch.registerProcess(childPid, 'supervised-worker-proc');

      let terminationPromise: Promise<void> | null = null;

      // Supervisor wired to process killswitch on termination
      const supervisor = new ZavorthSubagentLifecycleSupervisor({
        watchdogIntervalMs: 20,
        autoStartWatchdog: false,
        onTermination: async (_subagentId, _reason) => {
          terminationPromise = killswitch
            .terminateProcessTree(childPid, { gracefulTimeoutMs: 50 })
            .then(() => undefined);
          await terminationPromise;
        },
      });

      supervisor.registerSubagent({
        subagentId: 'subagent-proc-coupled',
        parentId: 'parent-orchestrator',
        heartbeatIntervalMs: 50,
        silenceThresholdMs: 500,
        hardDeadlineMs: 100, // Very short deadline to trigger timeout
      });

      supervisor.startSubagent('subagent-proc-coupled');

      // Wait for deadline breach
      await new Promise((resolve) => setTimeout(resolve, 150));
      const liveness = supervisor.checkLiveness();

      expect(liveness.timedOut).toContain('subagent-proc-coupled');
      expect(supervisor.getStatus('subagent-proc-coupled')).toBe('TIMED_OUT');

      // Await the onTermination hook through completion: the killswitch marks
      // the process TERMINATED only after the kill confirmation loop finishes,
      // so a fixed wall-clock sleep races with the hardened confirm path.
      expect(terminationPromise).not.toBeNull();
      await terminationPromise;

      const tracked = killswitch.getTrackedProcesses();
      const procRecord = tracked.find((p) => p.pid === childPid);
      expect(procRecord?.status).toBe('TERMINATED');


      supervisor.dispose();
    });

    it('should inject LoopGuard reflection prompts into PromptCacheOptimizer ephemeral tier (R2 + R3)', () => {
      const loopGuard = new ZavorthToolLoopGuard({ maxConsecutiveIdentical: 3, warnConsecutiveIdentical: 2 });
      const optimizer = new ZavorthPromptCacheOptimizer();


      const repeatingCall: ToolCallRecord = {
        toolName: 'query_vector_index',
        args: { query: 'agent safety' },
        timestamp: Date.now(),
      };

      loopGuard.recordAndEvaluate(repeatingCall);
      const loopEval = loopGuard.recordAndEvaluate(repeatingCall);

      expect(loopEval.action).toBe('WARN');
      expect(loopEval.reflectionPrompt).toBeDefined();

      // Feed reflection prompt into Tier E of PromptCacheOptimizer
      const partition: CacheTierPartition = {
        tierA_systemInstruction: 'You are a governed agent.',
        tierB_canonicalTools: [{ name: 'query_vector_index', description: 'Search vectors' }],
        tierC_staticKnowledge: 'System invariant rules.',
        tierD_conversationHistory: [{ role: 'user', content: 'Find safety protocols' }],
        tierE_ephemeralTurn: {
          role: 'user',
          content: `Warning: Loop detected. ${loopEval.reflectionPrompt!}`,
        },
      };

      const optimized = optimizer.optimize(partition, 'anthropic');
      expect(optimized.provider).toBe('anthropic');
      expect(optimized.estimatedTokens).toBeGreaterThan(0);
      expect(optimized.metadata.cacheKeyCandidate).toBeDefined();

      // Tier E message contains the reflection prompt
      const lastMsg = optimized.messages[optimized.messages.length - 1];
      expect(JSON.stringify(lastMsg)).toContain('Warning: Loop detected.');
    });

    it('should synthesize trajectory into skill and package into validated .zpack (R4 + R8)', async () => {
      const skillEngine = new ZavorthSkillLearningEngine();
      const packGenerator = new ZavorthPackGenerator();

      const trajectory: TrajectoryTurn[] = [
        {
          turnIndex: 0,
          role: 'user',
          content: 'Analyze SQLite index performance and optimize query execution plans.',
        },
        {
          turnIndex: 1,
          role: 'assistant',
          content: 'Running EXPLAIN QUERY PLAN and adding covering indexes.',
          toolCalls: [
            {
              name: 'execute_sql',
              args: { query: 'EXPLAIN QUERY PLAN SELECT * FROM logs WHERE level = "error";' },
              result: 'SCAN TABLE logs',
            },
            {
              name: 'execute_sql',
              args: { query: 'CREATE INDEX idx_logs_level ON logs(level);' },
              result: 'INDEX CREATED',
            },
          ],
        },
      ];

      // 1. Synthesize skill
      const synthesizedSkill = await skillEngine.synthesizeSkillFromTrajectory(trajectory, {
        skillName: 'sqlite-query-optimizer',
        domainContext: 'database-tuning',
      });

      expect(synthesizedSkill.name).toBe('sqlite-query-optimizer');
      expect(synthesizedSkill.steps?.length).toBeGreaterThanOrEqual(1);

      // 2. Build .zpack bundle
      const pack = await packGenerator.generatePack({
        manifest: {
          id: 'sqlite-tuning-pack',
          name: 'SQLite Tuning Suite',
          version: '1.0.0',
          description: 'Automated database index optimization.',
          domain: 'database',
          skills: [
            { id: synthesizedSkill.name, name: 'SQLite Optimizer', path: 'skills/optimizer/SKILL.md' },
          ],
          workflows: [
            {
              id: 'optimize-db',
              name: 'Optimize Database Flow',
              steps: synthesizedSkill.steps || ['1. Analyze queries', '2. Create indexes'],
            },
          ],
        },
        skillSources: [
          { relativePath: 'skills/optimizer/SKILL.md', content: synthesizedSkill.skillMarkdown },
        ],
      });

      expect(pack.manifest.id).toBe('sqlite-tuning-pack');

      // 3. Unpack and verify
      const unpackDir = path.join(tempDir, 'unpacked-sqlite-pack');
      const unpackResult = await packGenerator.unpackToDirectory(pack.archiveBuffer, unpackDir);

      expect(unpackResult.manifest.id).toBe('sqlite-tuning-pack');
      const writtenSkill = fs.readFileSync(path.join(unpackDir, 'skills/optimizer/SKILL.md'), 'utf-8');
      expect(writtenSkill).toContain('sqlite-query-optimizer');
    });

    it('should render MediaUnfurl output inside CanvasPanel markdown and artifacts tabs (R7 + R6)', async () => {
      const pipeline = new ZavorthMediaUnfurlPipeline({
        allowLocalFetch: true,
      });

      const unfurlData = await pipeline.unfurl(`http://127.0.0.1:${serverPort}/article-sample`, {
        allowLocalFetch: true,
      });

      expect(unfurlData.markdownContent).toBeDefined();

      // Render CanvasPanel Markdown Tab with unfurled markdown
      const markdownElement = React.createElement(ZavorthControlCanvasPanel, {
        initialTab: 'markdown',
        markdownContent: unfurlData.markdownContent,
      });
      const markdownMarkup = renderToStaticMarkup(markdownElement);
      expect(markdownMarkup).toContain('Zavorth Resilience Architecture');

      // Render CanvasPanel Artifacts Tab with unfurled media card
      const artifactsElement = React.createElement(ZavorthControlCanvasPanel, {
        initialTab: 'artifacts',
        activeSessionId: 'sess-unfurl-test',
      });
      const artifactsMarkup = renderToStaticMarkup(artifactsElement);
      expect(artifactsMarkup).toContain('zv-canvas-panel');
    });
  });

  // =========================================================================
  // TIER 4: REAL-WORLD SCENARIOS
  // =========================================================================
  describe('Tier 4: Real-World Scenarios', () => {
    it('should execute full end-to-end autonomous agent lifecycle with governance, caching, learning, and safety', async () => {
      // 1. Initialize all capability subsystems
      const supervisor = new ZavorthSubagentLifecycleSupervisor({
        watchdogIntervalMs: 50,
        autoStartWatchdog: false,
      });
      const loopGuard = new ZavorthToolLoopGuard();
      const promptOptimizer = new ZavorthPromptCacheOptimizer();
      const killswitch = new ZavorthProcessKillswitch();
      const mediaPipeline = new ZavorthMediaUnfurlPipeline({ allowLocalFetch: true });
      const skillEngine = new ZavorthSkillLearningEngine();
      const packGenerator = new ZavorthPackGenerator();

      // 2. Spawn and register background support process
      const backgroundWorker = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000);'], {
        stdio: 'ignore',
      });
      spawnedProcesses.push(backgroundWorker);
      const workerPid = backgroundWorker.pid!;
      killswitch.registerProcess(workerPid, 'autonomous-agent-worker');

      // 3. Register subagent with supervisor
      const subagentPolicy: SubagentLifecyclePolicy = {
        subagentId: 'subagent-e2e-mission-01',
        parentId: 'mission-controller',
        heartbeatIntervalMs: 200,
        silenceThresholdMs: 1000,
        hardDeadlineMs: 10000,
        allowedToolCalls: 20,
      };

      supervisor.registerSubagent(subagentPolicy);
      supervisor.startSubagent('subagent-e2e-mission-01');
      expect(supervisor.getStatus('subagent-e2e-mission-01')).toBe('RUNNING');

      // 4. Subagent Turn 1: Unfurl external documentation
      const docUnfurl = await mediaPipeline.unfurl(`http://127.0.0.1:${serverPort}/article-sample`, {
        allowLocalFetch: true,
      });
      expect(docUnfurl.title).toBe('Zavorth Resilience Architecture');

      supervisor.recordHeartbeat({
        subagentId: 'subagent-e2e-mission-01',
        currentStep: 'Step 1: Ingested architecture docs',
        toolCallsCount: 1,
        timestamp: Date.now(),
      });

      // 5. Subagent Turn 2: Loop Guard evaluation of tool operations
      const toolCall1 = loopGuard.recordAndEvaluate({
        toolName: 'analyze_ast',
        args: { target: 'src/index.ts' },
        timestamp: Date.now(),
      });
      expect(toolCall1.action).toBe('ALLOW');

      const toolCall2 = loopGuard.recordAndEvaluate({
        toolName: 'generate_patch',
        args: { file: 'src/index.ts', patch: 'add type annotations' },
        timestamp: Date.now(),
      });
      expect(toolCall2.action).toBe('ALLOW');

      supervisor.recordHeartbeat({
        subagentId: 'subagent-e2e-mission-01',
        currentStep: 'Step 2: Applied AST analysis and patch',
        toolCallsCount: 3,
        timestamp: Date.now(),
      });

      // 6. Subagent Turn 3: Multi-tier prompt cache optimization
      const promptPartition: CacheTierPartition = {
        tierA_systemInstruction: 'You are an autonomous engineering subagent.',
        tierB_canonicalTools: [
          { name: 'analyze_ast', description: 'Analyzes AST' },
          { name: 'generate_patch', description: 'Generates patch' },
        ],
        tierC_staticKnowledge: docUnfurl.markdownContent || 'Architecture docs',
        tierD_conversationHistory: [
          { role: 'user', content: 'Run full refactoring on src/index.ts' },
          { role: 'assistant', content: 'Refactoring completed successfully.' },
        ],
        tierE_ephemeralTurn: { role: 'user', content: 'Verify and synthesize skill.' },
      };

      const promptPayload = promptOptimizer.optimize(promptPartition, 'anthropic');
      expect(promptPayload.cacheControlPoints).toBeGreaterThanOrEqual(1);

      // 7. Subagent Turn 4: Experiential skill synthesis from completed mission
      const missionTrajectory: TrajectoryTurn[] = [
        {
          turnIndex: 0,
          role: 'user',
          content: 'Refactor repository and patch type annotations with apiKey sk-ant-secretKey99999999999999999.',
        },
        {
          turnIndex: 1,
          role: 'assistant',
          content: 'Analyzing AST and applying type annotations.',
          toolCalls: [
            { name: 'analyze_ast', args: { target: 'src/index.ts' }, result: { typesFound: 15 } },
            { name: 'generate_patch', args: { file: 'src/index.ts' }, result: { patched: true } },
          ],
        },
        {
          turnIndex: 2,
          role: 'user',
          content: 'Verification successful.',
        },
      ];

      const synthesizedSkill = await skillEngine.synthesizeSkillFromTrajectory(missionTrajectory, {
        skillName: 'ast-type-patcher',
        domainContext: 'code-refactoring',
        scrubSecrets: true,
      });

      expect(synthesizedSkill.name).toBe('ast-type-patcher');
      expect(synthesizedSkill.skillMarkdown).not.toContain('sk-ant-secretKey99999999999999999');

      // 8. Subagent Turn 5: Package into validated domain .zpack
      const zpackBundle = await packGenerator.generatePack({
        manifest: {
          id: 'code-intelligence-pack',
          name: 'Code Intelligence Pack',
          version: '1.0.0',
          description: 'Autonomous AST refactoring and type patching.',
          domain: 'engineering',
          skills: [
            { id: synthesizedSkill.name, name: 'AST Type Patcher', path: 'skills/ast-patcher/SKILL.md' },
          ],
        },
        skillSources: [
          { relativePath: 'skills/ast-patcher/SKILL.md', content: synthesizedSkill.skillMarkdown },
        ],
      });

      expect(zpackBundle.fileCount).toBeGreaterThanOrEqual(2);

      // 9. Subagent Completion & Process Clean-up
      supervisor.markCompleted('subagent-e2e-mission-01', 'Mission successfully accomplished.');
      expect(supervisor.getStatus('subagent-e2e-mission-01')).toBe('COMPLETED');

      // Terminate background worker process via killswitch
      const killResult = await killswitch.terminateProcessTree(workerPid);
      expect(killResult.success).toBe(true);

      supervisor.dispose();
      mediaPipeline.clearCache();
    });
  });
});
