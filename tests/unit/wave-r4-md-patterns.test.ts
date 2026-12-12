import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveEffectiveBaseRole } from '../../src/contracts/runtime/LlmRoleRoutingContract.js';
import { LlmRoleRoutingService } from '../../src/domain/providers/infrastructure/llm/LlmRoleRoutingService.js';
import { ProviderModelRegistry } from '../../src/domain/providers/application/services/ProviderModelRegistry.js';
import { ClarificationDecisionStore } from '../../src/domain/memory/application/ClarificationDecisionStore.js';
import { WorkflowChecklistRegistry } from '../../src/domain/execution/application/WorkflowChecklistRunner.js';

describe('Wave R4: Planner/Executor Split, Agnostic Registry, Clarification Persistence & Workflows', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('maps planner -> strong and executor -> default and resolves via LlmRoleRoutingService', () => {
    expect(resolveEffectiveBaseRole('planner')).toBe('strong');
    expect(resolveEffectiveBaseRole('executor')).toBe('default');
    expect(resolveEffectiveBaseRole('background')).toBe('background');

    const service = new LlmRoleRoutingService();
    const res = service.resolveRole(
      'test-r4-scope',
      { role: 'planner' },
      'nvidia',
      'kimi-k2',
      () => true,
    );
    expect(res.role).toBe('planner');
    expect(res.providerName).toBe('nvidia');
  });

  it('grants tool calling & vision to modern models without deprecated version string checks', () => {
    expect(ProviderModelRegistry.getCapabilities('google', 'gemini-3-flash').supportsToolCalling).toBe(true);
    expect(ProviderModelRegistry.getCapabilities('anthropic', 'claude-sonnet-4-20250514').supportsToolCalling).toBe(true);
    expect(ProviderModelRegistry.getCapabilities('openai', 'gpt-5').supportsToolCalling).toBe(true);
    expect(ProviderModelRegistry.getCapabilities('openai-compatible', 'nvidia/kimi-k2').supportsToolCalling).toBe(true);
    expect(ProviderModelRegistry.getCapabilities('openai', 'text-embedding-3-large').supportsChat).toBe(false);
  });

  it('persists /grill-me clarification answers to .zavorth/decisions and MEMORY.md', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-r4-clarify-'));
    tempDirs.push(tmpDir);

    const store = new ClarificationDecisionStore(tmpDir);
    const saved = store.saveDecision({
      topic: 'Auth Flow Architecture',
      questions: [
        { prompt: 'Which token storage?', answer: 'Encrypted OS keychain only' },
      ],
    });

    expect(fs.existsSync(saved.decisionPath)).toBe(true);
    expect(fs.readFileSync(saved.memoryIndexPath, 'utf8')).toContain('auth-flow-architecture.md');
    expect(store.listDecisions()).toHaveLength(1);
  });

  it('discovers declarative YAML and Markdown verification workflows', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-r4-wf-'));
    tempDirs.push(tmpDir);
    const wfDir = path.join(tmpDir, '.zavorth', 'workflows');
    fs.mkdirSync(wfDir, { recursive: true });
    fs.writeFileSync(
      path.join(wfDir, 'release-check.yaml'),
      'name: Release Check\nsteps:\n  - Run typecheck\n  - Run unit tests\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(wfDir, 'security.md'),
      '# Security\n- Check secret-guard\n- Verify sandbox bounds\n',
      'utf8',
    );

    const registry = new WorkflowChecklistRegistry(tmpDir);
    const workflows = registry.listWorkflows();
    expect(workflows).toHaveLength(2);
    expect(workflows.find((w) => w.id === 'release-check')?.steps).toEqual([
      'Run typecheck',
      'Run unit tests',
    ]);
  });
});
