import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProviderModelRegistry } from '../../src/domain/providers/application/services/ProviderModelRegistry.js';
import {
  applyTaskAwareRouting,
  detectTaskType,
  getDefaultTaskModelMap,
  setTaskRoutingConfig,
} from '../../src/ai-gateway/open-sse/services/taskAwareRouter.js';
import { ClarificationDecisionStore } from '../../src/domain/memory/application/ClarificationDecisionStore.js';
import { WorkflowChecklistRegistry } from '../../src/domain/execution/application/WorkflowChecklistRunner.js';

describe('Agnostic Provider Registry & Clarification Persistence', () => {
  it('grants agnostic chat/tool/json/streaming capabilities to arbitrary custom provider types', () => {
    const caps = ProviderModelRegistry.getCapabilities('custom-non-openai-protocol', 'kimi-k3.1-pro');
    expect(caps.supportsChat).toBe(true);
    expect(caps.supportsStreaming).toBe(true);
    expect(caps.supportsToolCalling).toBe(true);
    expect(caps.supportsJsonMode).toBe(true);
  });

  it('never falls back to hardcoded vendor models in taskAwareRouter', () => {
    expect(getDefaultTaskModelMap()).toEqual({});
    setTaskRoutingConfig({ enabled: true, taskModelMap: {}, rules: [] });

    const taskType = detectTaskType({
      messages: [{ role: 'user', content: 'Please write and debug a function' }],
    });
    expect(taskType).toBe('default');

    const routed = applyTaskAwareRouting('operator-selected-model', {
      messages: [{ role: 'user', content: 'Please write and debug a function' }],
    });
    expect(routed.wasRouted).toBe(false);
    expect(routed.model).toBe('operator-selected-model');
  });

  it('persists clarification decisions and discovers workspace workflow checklists', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-r4-wiring-'));
    try {
      const store = new ClarificationDecisionStore(tmpDir);
      const saved = store.saveDecision({
        topic: 'Agnostic Provider Policy',
        questions: [{ prompt: 'Allow custom protocols?', answer: 'Yes' }],
      });
      expect(fs.existsSync(saved.decisionPath)).toBe(true);
      expect(fs.existsSync(saved.memoryIndexPath)).toBe(true);

      const wfDir = path.join(tmpDir, '.zavorth', 'workflows');
      fs.mkdirSync(wfDir, { recursive: true });
      fs.writeFileSync(
        path.join(wfDir, 'verify.yaml'),
        'name: Verify Suite\nsteps:\n  - Run typecheck\n  - Run tests\n',
        'utf8',
      );

      const workflows = new WorkflowChecklistRegistry(tmpDir).listWorkflows();
      expect(workflows).toHaveLength(1);
      expect(workflows[0]?.id).toBe('verify');
      expect(workflows[0]?.steps).toEqual(['Run typecheck', 'Run tests']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
