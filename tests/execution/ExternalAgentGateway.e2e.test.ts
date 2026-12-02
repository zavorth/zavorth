/**
 * E2E test for the External Agent Gateway — verifies the full flow:
 * profile registration → snapshot listing → invoke → receipt.
 * Uses the real gateway service with a dry-run invocation (no process spawn).
 */
import { describe, expect, it, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthExternalAgentGatewayService } from '../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { DEFAULT_EXTERNAL_AGENT_PROFILES } from '../../src/application/external-agents/DefaultExternalAgentProfiles.js';
import { ExternalAgentGatewayExecutorAdapter } from '../../src/domain/execution/infrastructure/executors/ExternalAgentGatewayExecutorAdapter.js';

describe('E2E: External Agent Gateway', () => {
  let tempDir: string;
  let gateway: ZavorthExternalAgentGatewayService;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-ext-agent-e2e-'));
    gateway = new ZavorthExternalAgentGatewayService({
      projectRoot: tempDir,
    });
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('registers every default profile', () => {
    for (const profile of DEFAULT_EXTERNAL_AGENT_PROFILES) {
      const receipt = gateway.registerProfile(profile);
      expect(receipt.status).not.toBe('failed');
    }
    const snapshot = gateway.buildZavorthControlSnapshot();
    expect(snapshot.summary.profiles).toBe(DEFAULT_EXTERNAL_AGENT_PROFILES.length);
  });

  it('lists profiles through the snapshot (ZavorthControl surface)', () => {
    const snapshot = gateway.buildZavorthControlSnapshot();
    const profileIds = snapshot.registry.profiles.map((p) => p.id).sort();
    expect(profileIds).toContain('gemini-cli');
    expect(profileIds).toContain('claude-code');
    expect(profileIds).toContain('codex-cli');
    expect(profileIds).toContain('opencode-cli');
    expect(profileIds).toContain('ai-studio');
    expect(profileIds).toContain('jules');
    expect(profileIds).toContain('stitch');
    expect(profileIds).toContain('gemini-managed-agent');
  });

  it('invokes a profile in dry-run mode and returns a receipt', async () => {
    const receipt = await gateway.invoke({
      profileId: 'gemini-cli',
      prompt: 'Hello, world.',
      requestedBy: 'e2e-test',
      approvalGranted: true,
      dryRun: true,
    });
    expect(receipt).not.toBeNull();
    expect(receipt.profile.id).toBe('gemini-cli');
    expect(receipt.status).toBeDefined();
  });

  it('bridges the IExecutor contract through the adapter', async () => {
    const adapter = new ExternalAgentGatewayExecutorAdapter({
      profileId: 'gemini-cli',
      gateway,
      executorName: 'gemini_cli',
    });
    const isAvailable = await adapter.isAvailable();
    expect(isAvailable).toBe(true);

    const result = await adapter.execute({
      execution_id: 'e2e-exec-1',
      task_id: 'e2e-task-1',
      executor: 'gemini_cli',
      workspace: tempDir,
      prompt: 'Say hello.',
      objective: 'Test the adapter bridge.',
      instructions: [],
      allowed_paths: [],
      timeout_seconds: 30,
    } as never);
    expect(result.executor).toBe('gemini_cli');
    expect(result).toHaveProperty('success');
    expect(result).toHaveProperty('stdout');
  }, 120000);
});
