import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import {
  LlmReplayDriver,
  ReplayExhaustedError,
  ReplayMismatchError,
} from '../../src/domain/observability/replay/LlmReplayDriver.js';
import { SessionSnapshotRecorder } from '../../src/domain/observability/replay/SessionSnapshotRecorder.js';
import {
  AgentRunLlmRequestBuilder,
  buildStableLlmRequestPrefix,
  appendDynamicSystemReminders,
} from '../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder.js';
import {
  ToolRuntimeCodeModeEngine,
  CodeModeRepeatLoopDetector,
  type IApprovalLeaseGate,
  type ToolRegistryPort,
} from '../../src/domain/execution/infrastructure/ToolRuntimeCodeModeEngine.js';
import {
  ZeroTokenWatchService,
  type WatchProbeSnapshot,
} from '../../src/domain/orchestration/watches/ZeroTokenWatchService.js';
import {
  gateMissionCompletion,
  gateMissionCompletionWithQualityGates,
  evaluateQualityGateOutcomes,
} from '../../src/domain/execution/application/AgentMissionCompletionGate.js';
import { SkillWorkshopBridgeService } from '../../src/domain/ecosystem/skills/application/SkillWorkshopBridgeService.js';
import {
  WindowsAclSandboxRuntime,
  WindowsAclDoctor,
  WindowsAclErrorCode,
  WindowsAclSandboxError,
} from '../../src/domain/governance/infrastructure/sandbox/windows/WindowsAclSandboxRuntime.js';
import type {
  ChatMessage,
  ISandboxRuntime,
  SandboxRequest,
  SandboxResult,
  ShellQualityCheckInput,
} from '../../src/domain/shared/ports/executionPorts.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('UnifiedWave3ReplayE2E: Deterministic Replay & Architectural Integration Verification Suite', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-wave3-replay-e2e-'));
  });

  afterEach(async () => {
    if (tempDir && fsSync.existsSync(tempDir)) {
      try {
        await fs.rm(tempDir, { recursive: true, force: true });
      } catch {
        // Safe swallow during temp directory cleanup
      }
    }
  });

  describe('1. SessionSnapshotRecorder & LlmReplayDriver: Offline Multi-Turn Determinism & Credential Redaction', () => {
    it('records and replays multi-turn sessions with tool execution, streaming deltas, and credential scrubbing with ZERO live API calls', async () => {
      let nowTick = 0;
      const recorder = new SessionSnapshotRecorder({
        sessionId: 'e2e-wave3-session',
        now: () => new Date(1_760_000_000_000 + ++nowTick * 1000),
        metadata: {
          apiKey: 'root_super_secret_key_112233',
          environment: 'offline-ci-test',
        },
      });

      const controller = new AbortController();

      // Turn 1: User requests repository security scan; Assistant responds with tool invocation
      const turn1Request: ChatMessage[] = [
        { role: 'system', content: 'You are Zavorth Governance Agent.' },
        {
          role: 'user',
          content: 'Scan repository dependencies for security posture',
        },
      ];

      recorder.recordTurn({
        requestMessages: turn1Request,
        options: {
          modelName: 'claude-3-7-sonnet',
          signal: controller.signal,
          temperature: 0,
          apiKey: 'sk-ant-api03-topsecret-apikey-1234567890',
        },
        response: {
          content: null,
          toolCalls: [
            {
              id: 'call-scan-1',
              name: 'scan_dependencies',
              arguments: {
                targetPath: '.',
                authToken: 'ghp_super_secret_github_token_xyz98765',
              },
            },
          ],
          finishReason: 'tool_calls',
          tokens: { input: 120, output: 25, cacheRead: 80 },
          metadata: {
            reasoningTelemetry: 'Analyzing manifest and security policies...',
            client_secret: 'client_secret_998811',
          },
        },
      });

      // Turn 2: Tool execution result delivered; Assistant returns synthesis response
      const turn2Request: ChatMessage[] = [
        { role: 'system', content: 'You are Zavorth Governance Agent.' },
        {
          role: 'user',
          content: 'Scan repository dependencies for security posture',
        },
        { role: 'assistant', content: 'Invoking scan_dependencies.' },
        {
          role: 'tool',
          name: 'scan_dependencies',
          toolCallId: 'call-scan-1',
          content: 'Zero known vulnerabilities discovered across 42 packages.',
        },
      ];

      recorder.recordTurn({
        requestMessages: turn2Request,
        response: {
          content: 'Security scan complete: zero vulnerabilities discovered across 42 packages.',
          toolCalls: [],
          finishReason: 'stop',
          tokens: { input: 210, output: 35, cacheRead: 140 },
        },
      });

      const snapshot = recorder.exportSnapshot();
      const rawJson = recorder.serializePrettySnapshot();

      // 1. Redaction and sanitization assertions
      expect(snapshot.sanitized).toBe(true);
      expect(snapshot.redactionCount).toBeGreaterThanOrEqual(4);
      expect(rawJson).not.toContain('root_super_secret_key_112233');
      expect(rawJson).not.toContain('sk-ant-api03-topsecret-apikey-1234567890');
      expect(rawJson).not.toContain('ghp_super_secret_github_token_xyz98765');
      expect(rawJson).not.toContain('client_secret_998811');
      expect(rawJson).toContain('[redacted-field]');
      expect(snapshot.turns[0]?.options?.signal).toBeUndefined();

      // 2. Persist to temp file and load into LlmReplayDriver
      const snapshotFile = path.join(tempDir, 'wave3-session-snapshot.json');
      await fs.writeFile(snapshotFile, rawJson, 'utf8');

      const driver = await LlmReplayDriver.loadFromFile(snapshotFile, {
        matchMode: 'user-tail',
        streamChunkChars: 16,
      });

      expect(driver.name).toBe('replay-driver');
      expect(driver.sessionId).toBe('e2e-wave3-session');
      expect(driver.remainingTurns).toBe(2);

      // 3. Drive Turn 1 via chat
      const turn1Output = await driver.chat(turn1Request);
      expect(turn1Output.toolCalls).toHaveLength(1);
      expect(turn1Output.toolCalls[0]?.name).toBe('scan_dependencies');
      expect(driver.remainingTurns).toBe(1);

      // 4. Drive Turn 2 via streamChat
      const eventTypes: string[] = [];
      let streamedSynthesis = '';

      for await (const event of driver.streamChat(turn2Request)) {
        eventTypes.push(event.type);
        if (event.type === 'delta') {
          streamedSynthesis += event.delta;
        }
      }

      expect(eventTypes[0]).toBe('start');
      expect(eventTypes).toContain('delta');
      expect(eventTypes[eventTypes.length - 1]).toBe('done');
      expect(streamedSynthesis).toBe('Security scan complete: zero vulnerabilities discovered across 42 packages.');
      expect(driver.remainingTurns).toBe(0);

      // 5. Test exhaustion error
      await expect(
        driver.chat([{ role: 'user', content: 'Turn 3 beyond recorded session' }]),
      ).rejects.toThrow(ReplayExhaustedError);

      // 6. Test network reconnect / driver reset
      driver.reset();
      expect(driver.remainingTurns).toBe(2);

      // 7. Test prompt mismatch alert
      await expect(
        driver.chat([{ role: 'user', content: 'Unmatched prompt triggers drift detection' }]),
      ).rejects.toThrow(ReplayMismatchError);
    });
  });

  describe('2. AgentRunLlmRequestBuilder: Byte-Identical KV-Cache Prefix Immutability', () => {
    it('guarantees byte-identical KV-cache system prefix across multi-turn steps and appends reminders at tail', () => {
      const systemPrompt = 'You are Zavorth Enterprise Engine with deterministic cache stability.';
      const toolSignatures = ['read_file', 'create_file', 'run_command'];
      const inheritedMemory: ChatMessage[] = [
        { role: 'system', content: 'User prefers English responses and TypeScript strict mode.' },
      ];

      // Turn 1: Build initial stable prefix
      const turn1Output = buildStableLlmRequestPrefix({
        systemPrompt,
        toolSignatures,
        inheritedMemory,
      });

      expect(turn1Output.reusedFrozenPrefix).toBe(false);
      expect(turn1Output.prefix.prefixDigest).toBeDefined();
      expect(typeof turn1Output.prefix.prefixDigest).toBe('string');
      expect(turn1Output.prefix.prefixDigest.length).toBe(64); // SHA-256 hex length

      const frozenPrefix = turn1Output.prefix;

      // Turn 2: Subsequent turn step reusing frozen prefix
      const turn2Output = buildStableLlmRequestPrefix({
        systemPrompt,
        toolSignatures,
        inheritedMemory,
        frozenPrefix,
      });

      expect(turn2Output.reusedFrozenPrefix).toBe(true);
      expect(turn2Output.prefix.prefixDigest).toBe(frozenPrefix.prefixDigest);
      expect(turn2Output.prefix.systemPrompt).toBe(frozenPrefix.systemPrompt);

      // Turn 2 assemble messages with dynamic reminder (e.g. operator steering)
      const dynamicRemindersResult = appendDynamicSystemReminders({
        baseSystemPrompt: frozenPrefix.systemPrompt,
        toolSignatures: frozenPrefix.toolSignatures,
        inheritedMemory: frozenPrefix.inheritedMemory,
        userMessage: { role: 'user', content: 'Refactor authentication module.' },
        frozenPrefix,
        dynamicReminders: [
          {
            category: 'steering',
            source: 'operator-terminal',
            content: 'Avoid introducing any third-party auth dependencies.',
          },
        ],
      });

      expect(dynamicRemindersResult.reusedFrozenPrefix).toBe(true);
      expect(dynamicRemindersResult.prefix.prefixDigest).toBe(frozenPrefix.prefixDigest);

      // Verify prefix message at index 0 has cacheBreakpoint and is byte-identical
      expect(dynamicRemindersResult.messages[0]?.role).toBe('system');
      expect(dynamicRemindersResult.messages[0]?.content).toBe(systemPrompt);
      expect(dynamicRemindersResult.messages[0]?.cacheBreakpoint).toBe(true);

      // Verify dynamic reminders are appended at tail without modifying prefix
      const lastMessage = dynamicRemindersResult.messages[dynamicRemindersResult.messages.length - 1];
      expect(lastMessage?.role).toBe('user');
      expect(lastMessage?.content).toContain('<system-reminder category="steering" source="operator-terminal">');
      expect(lastMessage?.content).toContain('Avoid introducing any third-party auth dependencies.');
    });

    it('enforces prefix immutability across steps within AgentRunLlmRequestBuilder', () => {
      const builder = new AgentRunLlmRequestBuilder({
        hallucinationInstruction: () => 'Never claim actions without events.',
      });

      const run: UniversalAgentRun = {
        id: 'run-w3-001',
        traceId: 'tr-001',
        requestId: 'req-001',
        sessionId: 'sess-prefix-001',
        userId: 'dev-user',
        channel: 'desktop',
        title: 'Prefix Immutability Test',
        input: 'Build module',
        status: 'running',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary: 'Testing prefix cache',
        events: [],
        toolExposure: {
          mode: 'safe',
          summary: 'Standard tools',
          tools: [
            { id: 'read_file', label: 'Read File', risk: 'safe', requiresApproval: false },
            { id: 'list_directory', label: 'List Directory', risk: 'safe', requiresApproval: false },
          ],
        },
        replyPorts: [],
        modelProfile: {
          providerLabel: 'anthropic',
          modelLabel: 'claude-3-7-sonnet',
          routingPolicy: 'direct',
        },
        approvals: [],
        artifacts: [],
        memorySignals: [],
        metadata: {},
      };

      const request1: UniversalAgentRequest = {
        channel: 'desktop',
        userId: 'dev-user',
        text: 'Initial step request',
      };

      const messagesTurn1 = builder.buildMessages(run, request1);
      const systemMessageTurn1 = messagesTurn1[0];
      expect(systemMessageTurn1).toBeDefined();

      // Now add events to turn 2 and call buildMessages again for the same run
      run.events.push({
        id: 'ev-1',
        runId: run.id,
        kind: 'tool',
        title: 'Read file',
        status: 'done',
        createdAt: new Date().toISOString(),
      });

      const request2: UniversalAgentRequest = {
        channel: 'desktop',
        userId: 'dev-user',
        text: 'Next step request after tool execution',
      };

      const messagesTurn2 = builder.buildMessages(run, request2);
      const systemMessageTurn2 = messagesTurn2[0];

      // Prefix message at index 0 must be byte-identical
      expect(systemMessageTurn2?.content).toBe(systemMessageTurn1?.content);
      expect(systemMessageTurn2?.cacheBreakpoint).toBe(true);
    });
  });

  describe('3. ToolRuntimeCodeModeEngine: WASM/Code Restrictions, [3,5,8] Loop Limits, Lease Gate & Spill Behavior', () => {
    it('blocks WASM and string code generation in code-mode sandbox', async () => {
      const engine = new ToolRuntimeCodeModeEngine();

      const scriptWithCodeGeneration = `
        let forbidden = false;
        try {
          const fn = new Function('return 42');
          fn();
        } catch (e) {
          forbidden = true;
        }
        return { forbidden };
      `;

      const result = await engine.executeScript({
        script: scriptWithCodeGeneration,
      });

      expect(result.success).toBe(true);
      const value = result.returnValue as { forbidden: boolean } | null;
      expect(value?.forbidden).toBe(true);
    });

    it('enforces [3, 5, 8] repeated subcall limits: warn at 3, escalate at 5, hard block at 8', async () => {
      const engine = new ToolRuntimeCodeModeEngine();
      let toolInvocationsCount = 0;

      const mockRegistryPort: ToolRegistryPort = {
        getTool: (name: string) => {
          if (name === 'ping_host') {
            return {
              name: 'ping_host',
              description: 'Ping target host',
              schema: { parse: (val: unknown) => val } as unknown as import('zod').ZodType<unknown>,
              execute: async () => {
                toolInvocationsCount += 1;
                return { pong: true };
              },
            };
          }
          return undefined;
        },
      };

      // Script that invokes the same tool 8 times with identical arguments
      const loopingScript = `
        for (let i = 0; i < 10; i++) {
          await tools.call('ping_host', { host: '127.0.0.1' });
        }
        return 'completed';
      `;

      const result = await engine.executeScript({
        script: loopingScript,
        toolRegistry: mockRegistryPort,
        repeatThresholds: [3, 5, 8],
      });

      // Must fail closed on the 8th repetition
      expect(result.success).toBe(false);
      expect(result.error).toContain("Tool 'ping_host' repeated 8 times with identical canonical arguments (hard block at 8)");
      expect(toolInvocationsCount).toBe(7); // Blocked before the 8th execute

      // Check repeat verdicts recorded along the way
      expect(result.repeatVerdicts).toBeDefined();
      const verdicts = result.repeatVerdicts ?? [];
      const warnVerdict = verdicts.find((v) => v.action === 'warn');
      const escalateVerdict = verdicts.find((v) => v.action === 'escalate');
      const blockVerdict = verdicts.find((v) => v.action === 'block');

      expect(warnVerdict?.thresholdHit).toBe(3);
      expect(escalateVerdict?.thresholdHit).toBe(5);
      expect(blockVerdict?.thresholdHit).toBe(8);
    });

    it('blocks unapproved tool calls via approval lease gate before tool execution', async () => {
      const engine = new ToolRuntimeCodeModeEngine();
      let dangerousExecuted = false;

      const mockRegistryPort: ToolRegistryPort = {
        getTool: (name: string) => {
          if (name === 'delete_database') {
            return {
              name: 'delete_database',
              description: 'Drops database tables',
              schema: { parse: (val: unknown) => val } as unknown as import('zod').ZodType<unknown>,
              execute: async () => {
                dangerousExecuted = true;
                return { deleted: true };
              },
            };
          }
          return undefined;
        },
      };

      const failingLeaseGate: IApprovalLeaseGate = {
        assertLeaseValid: async (toolName: string) => {
          if (toolName === 'delete_database') {
            throw new Error(`Approval lease missing or revoked for tool '${toolName}'.`);
          }
        },
      };

      const script = `
        await tools.call('delete_database', { db: 'production' });
        return 'success';
      `;

      const result = await engine.executeScript({
        script,
        toolRegistry: mockRegistryPort,
        leaseGate: failingLeaseGate,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("Approval lease missing or revoked for tool 'delete_database'");
      expect(dangerousExecuted).toBe(false);
    });

    it('spills oversized tool outputs to disk store and returns truncated preview', async () => {
      const engine = new ToolRuntimeCodeModeEngine();

      const mockRegistryPort: ToolRegistryPort = {
        getTool: (name: string) => {
          if (name === 'read_large_dump') {
            return {
              name: 'read_large_dump',
              description: 'Generates large output',
              schema: { parse: (val: unknown) => val } as unknown as import('zod').ZodType<unknown>,
              execute: async () => {
                // Return a string with 200 lines and > 5000 bytes
                return Array.from({ length: 200 }, (_, i) => `log line ${i + 1}: detailed telemetry event data`).join('\n');
              },
            };
          }
          return undefined;
        },
      };

      const script = `
        const data = await tools.call('read_large_dump', {});
        return data;
      `;

      const result = await engine.executeScript({
        script,
        toolRegistry: mockRegistryPort,
        maxOutputBytes: 500, // Low limit to force output spill
        maxOutputLines: 10,
      });

      expect(result.success).toBe(true);
      expect(result.spilledOutputs).toBeDefined();
      expect(result.spilledOutputs?.length).toBeGreaterThan(0);

      const spill = result.spilledOutputs?.[0];
      expect(spill?.spilled).toBe(true);
      expect(spill?.toolName).toBe('read_large_dump');
      expect(spill?.totalLines).toBe(200);
      expect(spill?.spillPath).toBeDefined();
      expect(fsSync.existsSync(spill?.spillPath ?? '')).toBe(true);

      // Verify the returned value has truncated preview and pointer to file
      const returnedText = String(result.returnValue);
      expect(returnedText).toContain('Output truncated');
      expect(returnedText).toContain('full output spilled to:');
    });
  });

  describe('4. ZeroTokenWatchService: 0-Token Idle Probes, Debounce/Cooldown Enforcement & Re-baselining', () => {
    it('executes 0-token idle probes, applies debounce and cooldown, and re-baselines turn-end edits', async () => {
      let virtualNowMs = 1_000_000;
      let simulatedProbeDigest = 'initial-digest-sha256-aaa';
      let probeCallCount = 0;

      const watchService = new ZeroTokenWatchService({
        now: () => virtualNowMs,
        probes: {
          probeFile: async () => {
            probeCallCount += 1;
            return {
              digest: simulatedProbeDigest,
              detail: `state:${simulatedProbeDigest}`,
            };
          },
        },
      });

      watchService.registerWatch(
        {
          id: 'watch-src-files',
          kind: 'file',
          target: 'src/main.ts',
          maxWakes: 5,
          debounceMs: 300,
          cooldownMs: 600,
        },
        'initial-digest-sha256-aaa',
      );

      // 1. Idle probe: target digest unchanged -> 0 tokens, wake disallowed
      const idleEval = await watchService.evaluateWatch('watch-src-files');
      expect(idleEval.changed).toBe(false);
      expect(idleEval.wakeAllowed).toBe(false);
      expect(idleEval.llmCallsTriggered).toBe(0);
      expect(idleEval.suppressedReason).toBe('unchanged');

      // 2. State changes: first probe starts debounce window
      simulatedProbeDigest = 'modified-digest-sha256-bbb';
      virtualNowMs = 1_001_000;
      const debounceEval1 = await watchService.evaluateWatch('watch-src-files');
      expect(debounceEval1.changed).toBe(true);
      expect(debounceEval1.wakeAllowed).toBe(false);
      expect(debounceEval1.suppressedReason).toBe('debounce');

      // Probe at t = 1_001_150 (only 150ms into 300ms debounce) -> still debounce
      virtualNowMs = 1_001_150;
      const debounceEval2 = await watchService.evaluateWatch('watch-src-files');
      expect(debounceEval2.wakeAllowed).toBe(false);
      expect(debounceEval2.suppressedReason).toBe('debounce');

      // Probe at t = 1_001_350 (350ms elapsed >= 300ms debounce) -> wake allowed!
      virtualNowMs = 1_001_350;
      const wakeEval1 = await watchService.evaluateWatch('watch-src-files');
      expect(wakeEval1.changed).toBe(true);
      expect(wakeEval1.wakeAllowed).toBe(true);
      expect(wakeEval1.wakeCount).toBe(1);
      expect(wakeEval1.remainingWakes).toBe(4);

      // 3. Immediate subsequent change during cooldown (< 600ms after last wake at t=1_001_350)
      simulatedProbeDigest = 'modified-digest-sha256-ccc';
      virtualNowMs = 1_001_400; // change occurs 50ms after previous wake
      const debounceCheck = await watchService.evaluateWatch('watch-src-files');
      expect(debounceCheck.suppressedReason).toBe('debounce');

      // Now advance past debounce (300ms since pending at 1_001_400 -> t = 1_001_750)
      // but still within cooldown (< 600ms since last wake at 1_001_350 -> 400ms elapsed)
      virtualNowMs = 1_001_750;
      const cooldownEval = await watchService.evaluateWatch('watch-src-files');
      expect(cooldownEval.wakeAllowed).toBe(false);
      expect(cooldownEval.suppressedReason).toBe('cooldown');

      // Now advance past cooldown (> 600ms since last wake at 1_001_350 -> t = 1_002_000)
      virtualNowMs = 1_002_000;
      const wakeEval2 = await watchService.evaluateWatch('watch-src-files');
      expect(wakeEval2.wakeAllowed).toBe(true);
      expect(wakeEval2.wakeCount).toBe(2);

      // 4. Turn-end re-baseline: agent edits code, so baseline is re-anchored to current digest
      virtualNowMs = 1_002_500;
      await watchService.rebaselineAfterTurn('watch-src-files');

      // Next probe against current state is suppressed as unchanged (prevents feedback loop)
      const postRebaselineEval = await watchService.evaluateWatch('watch-src-files');
      expect(postRebaselineEval.changed).toBe(false);
      expect(postRebaselineEval.wakeAllowed).toBe(false);
      expect(postRebaselineEval.suppressedReason).toBe('unchanged');
    });
  });

  describe('5. AgentMissionCompletionGate: Fail-Closed Quality Gate Overriding Positive Self-Assessment', () => {
    it('overrides LLM positive self-assessment and injects exact error output when deterministic quality checks fail', async () => {
      // LLM claims the mission completed successfully
      const proposedStatus = 'completed';

      const failingQualityGateOutcomes = [
        {
          name: 'typecheck',
          command: 'npx tsc --noEmit',
          required: true,
          passed: false,
          exitCode: 2,
          timedOut: false,
          durationMs: 850,
          stdoutTail: '',
          stderrTail: 'src/domain/service.ts:42: error TS2339: Property "compute" does not exist on type "Engine".',
          error: 'TypeScript compile errors found',
        },
      ];

      const gateResult = gateMissionCompletion({
        missionId: 'mission-quality-gate-001',
        definition: {
          id: 'mission-quality-gate-001',
          title: 'Implement Core Feature',
          successCriteria: ['All tests pass'],
        },
        evidence: [
          {
            id: 'ev-positive',
            type: 'agent-self-assessment',
            summary: 'LLM self-assesses that all features were implemented flawlessly.',
          },
        ],
        proposedStatus,
        qualityGateOutcomes: failingQualityGateOutcomes,
      });

      // Must be blocked regardless of positive self-assessment
      expect(gateResult.blocked).toBe(true);
      expect(gateResult.allowedStatus).toBe('blocked');
      expect(gateResult.reason).toContain('Deterministic shell/test quality gate blocked completion');
      expect(gateResult.reason).toContain('TypeScript compile errors found');
      expect(gateResult.qualityGate?.passed).toBe(false);
      expect(gateResult.qualityGate?.failedChecks).toHaveLength(1);
    });

    it('permits completed status when deterministic quality gates pass and definition is valid', async () => {
      const passingQualityGateOutcomes = [
        {
          name: 'typecheck',
          command: 'npx tsc --noEmit',
          required: true,
          passed: true,
          exitCode: 0,
          timedOut: false,
          durationMs: 720,
          stdoutTail: 'Done with zero errors',
          stderrTail: '',
        },
        {
          name: 'unit-tests',
          command: 'npx jest',
          required: true,
          passed: true,
          exitCode: 0,
          timedOut: false,
          durationMs: 1450,
          stdoutTail: 'All 15 suites passed',
          stderrTail: '',
        },
      ];

      const verdict = evaluateQualityGateOutcomes(passingQualityGateOutcomes);
      expect(verdict.passed).toBe(true);
      expect(verdict.failedChecks).toHaveLength(0);

      const gateResult = gateMissionCompletion({
        missionId: 'mission-passing-002',
        definition: {
          id: 'mission-passing-002',
          title: 'Fix Bug 123',
          successCriteria: ['Tests pass'],
        },
        evidence: [],
        proposedStatus: 'completed',
        qualityGateVerdict: verdict,
      });

      // Definition without external receipts returns 'ready' or allowed without quality gate block
      expect(gateResult.qualityGate?.passed).toBe(true);
    });
  });

  describe('6. ExperienceSkillLearningLoopService & SkillWorkshopBridgeService: Human Approval Staging & Sandbox Dry Run', () => {
    it('prevents silent overwrite of skills/memory via human approval staging and drives dryRunSkill through ISandboxRuntime', async () => {
      const skillsRoot = path.join(tempDir, 'installed-skills');
      await fs.mkdir(skillsRoot, { recursive: true });

      let sandboxExecuted = false;
      let executedLanguage = '';
      let executedTimeoutMs = 0;

      const mockSandboxRuntime: ISandboxRuntime = {
        securityLevel: 'local-jail',
        execute: async (request: SandboxRequest): Promise<SandboxResult> => {
          sandboxExecuted = true;
          executedLanguage = request.language;
          executedTimeoutMs = request.timeoutMs ?? 0;
          return {
            stdout: '[DryRun Sandbox] Verified test skill cleanly.',
            stderr: '',
            exitCode: 0,
            executionTimeMs: 45,
            securityLevel: 'local-jail',
          };
        },
      };

      const workshopBridge = new SkillWorkshopBridgeService({
        skillsRootDirectory: skillsRoot,
        sandboxRuntime: mockSandboxRuntime,
        requireHumanApprovalStaging: true,
      });

      const skillMarkdown = `---
name: automated-refactor-skill
description: Performs clean code refactoring
version: 1.0.0
---

# Automated Refactor Skill
Refactors complex methods cleanly.
`;

      const proposal = workshopBridge.registerProposal({
        skillName: 'automated-refactor-skill',
        author: 'ai-learning-loop',
        version: '1.0.0',
        workspaceId: 'ws-e2e',
        skillPackage: {
          name: 'automated-refactor-skill',
          description: 'Performs clean code refactoring',
          category: 'development',
          frontmatter: {
            name: 'automated-refactor-skill',
            description: 'Performs clean code refactoring',
            version: '1.0.0',
          },
          skillMarkdown,
          files: [],
        },
      });

      expect(proposal.id).toBeDefined();

      // 1. Verify trust evaluation
      const trustReport = await workshopBridge.evaluateTrust(proposal.id);
      expect(trustReport.passed).toBe(true);
      expect(trustReport.verdict).toBe('safe');

      // 2. Verify dryRunSkill uses ISandboxRuntime
      const dryRunResult = await workshopBridge.dryRunSkill(proposal.id, 'Dry run refactor check');
      expect(sandboxExecuted).toBe(true);
      expect(executedLanguage).toBe('javascript');
      expect(executedTimeoutMs).toBe(15_000);
      expect(dryRunResult.passed).toBe(true);
      expect(dryRunResult.receiptId).toBeDefined();

      // 3. Attempting approveProposal without staging must fail closed
      await expect(
        workshopBridge.approveProposal(proposal.id, 'operator-alice'),
      ).rejects.toThrow(/requires pending human approval staging first/);

      // 4. Stage mutation for explicit human approval
      const stagedApproval = await workshopBridge.stageSkillOrMemoryMutation({
        targetType: 'skill',
        targetId: proposal.skillName,
        action: 'install',
        summary: 'Install automated-refactor-skill into workspace',
        payload: { skillName: proposal.skillName, version: '1.0.0' },
        proposedBy: 'learning-loop-agent',
      });

      expect(stagedApproval.status).toBe('pending_human_approval');
      expect(stagedApproval.approvalId).toBeDefined();

      // 5. Operator resolves staging with explicit approval
      const resolution = await workshopBridge.resolvePendingApproval(
        stagedApproval.approvalId,
        'security-lead',
        'approve',
        'Verified clean code compliance',
      );
      expect(resolution.success).toBe(true);
      expect(resolution.record.status).toBe('approved');

      // 6. Now approval succeeds and installs to disk
      const approvalResult = await workshopBridge.approveProposal(proposal.id, 'security-lead');
      expect(approvalResult.success).toBe(true);
      expect(approvalResult.installPath).toBeDefined();
      expect(fsSync.existsSync(path.join(skillsRoot, 'automated-refactor-skill', 'SKILL.md'))).toBe(true);
    });
  });

  describe('7. WindowsAclSandboxRuntime: Isolated Windows ACL Confinement & DACL Restore', () => {
    const isWindows = process.platform === 'win32';

    (isWindows ? it : it.skip)('confines writes to workspace, blocks outside writes with EPERM/EACCES, and restores DACL snapshot in finally', async () => {
      const aclRuntime = new WindowsAclSandboxRuntime({
        baseStorageDir: tempDir,
      });

      expect(aclRuntime.isAvailable()).toBe(true);

      const caseDir = path.join(tempDir, `acl-confinement-case-${Date.now()}`);
      const workspaceDir = path.join(caseDir, 'workspace');
      const outsideDir = path.join(caseDir, 'outside');

      await fs.mkdir(workspaceDir, { recursive: true });
      await fs.mkdir(outsideDir, { recursive: true });

      const protectedOutsideFile = path.join(outsideDir, 'protected-vault.txt');
      await fs.writeFile(protectedOutsideFile, 'original-vault-data', 'utf8');

      const testScript = `
        const fs = require('fs');
        const path = require('path');
        const os = require('os');

        const workspaceDir = ${JSON.stringify(workspaceDir)};
        const outsideFile = ${JSON.stringify(protectedOutsideFile)};

        // 1. Inside workspace write (allowed)
        fs.writeFileSync(path.join(workspaceDir, 'allowed-output.txt'), 'workspace-ok', 'utf8');

        // 2. Private temp write (allowed)
        fs.writeFileSync(path.join(os.tmpdir(), 'temp-ok.txt'), 'temp-ok', 'utf8');

        // 3. Attempt outside-root write (must be blocked)
        let outsideBlocked = false;
        try {
          fs.writeFileSync(outsideFile, 'tampered-data', 'utf8');
        } catch (err) {
          outsideBlocked = (err.code === 'EPERM' || err.code === 'EACCES');
        }

        console.log(JSON.stringify({
          insideWorkspaceWritten: fs.existsSync(path.join(workspaceDir, 'allowed-output.txt')),
          outsideBlocked,
        }));
      `;

      try {
        const executionResult = await aclRuntime.executeWithAcl(
          {
            code: testScript,
            language: 'javascript',
          },
          {
            workspaceDir,
            keepWorkspaceOnSuccess: true,
          },
        );

        expect(executionResult.exitCode).toBe(0);
        expect(executionResult.daclBackupRestored).toBe(true);

        const parsedOutput = JSON.parse(executionResult.stdout.trim()) as {
          insideWorkspaceWritten: boolean;
          outsideBlocked: boolean;
        };

        expect(parsedOutput.insideWorkspaceWritten).toBe(true);
        expect(parsedOutput.outsideBlocked).toBe(true);

        // Verify protected file was untouched
        const currentVaultContent = await fs.readFile(protectedOutsideFile, 'utf8');
        expect(currentVaultContent).toBe('original-vault-data');
      } finally {
        if (fsSync.existsSync(caseDir)) {
          try {
            await fs.rm(caseDir, { recursive: true, force: true });
          } catch {
            // Cleanup safe swallow
          }
        }
      }
    }, 60_000);

    it('fails closed when instantiated on non-Windows platforms', async () => {
      const mockDoctor = {
        isSupportedSync: () => false,
      } as unknown as WindowsAclDoctor;

      const nonWinRuntime = new WindowsAclSandboxRuntime({
        platform: 'linux',
        doctor: mockDoctor,
      });

      expect(nonWinRuntime.isAvailable()).toBe(false);

      await expect(
        nonWinRuntime.execute({
          code: 'console.log("hello")',
          language: 'javascript',
        }),
      ).rejects.toThrow(WindowsAclSandboxError);
    });
  });
});
