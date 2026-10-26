import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthMemoryConsolidator } from '../../../../../src/domain/memory/application/ZavorthMemoryConsolidator.js';
import { ToolHookPipelineService } from '../../../../../src/domain/workspace/application/ToolHookPipelineService.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { SelfHealingMemoryBridge } from '../../../../../src/domain/governance/infrastructure/control-planes/SelfHealingMemoryBridge.js';

describe('SelfHealingMemoryBridge & Evolutionary Memory', () => {
  let tmpDir: string;
  let agentsPath: string;
  let pipeline: ToolHookPipelineService;
  let bus: SystemLifecycleBus;
  let consolidator: ZavorthMemoryConsolidator;
  let bridge: SelfHealingMemoryBridge;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfheal-mem-'));
    agentsPath = path.join(tmpDir, 'AGENTS.md');
    fs.writeFileSync(agentsPath, '# Project Guidelines\n\n## Lessons from Past Runs\n', 'utf8');

    pipeline = new ToolHookPipelineService();
    bus = new SystemLifecycleBus();
    consolidator = new ZavorthMemoryConsolidator(pipeline, { chat: async () => ({ content: '' }) } as any);
    bridge = new SelfHealingMemoryBridge({
      lifecycleBus: bus,
      consolidator,
      autoStart: true,
    });
  });

  afterEach(() => {
    bridge.stop();
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('records self-healing lesson passing through memory.before_write and memory.after_write hooks', async () => {
    let beforeWriteFired = false;
    let afterWriteFired = false;

    pipeline.registerListener('memory.before_write', ({ context }) => {
      beforeWriteFired = true;
      return {
        context: {
          ...context,
          guidelines: String(context.guidelines) + '\n- [Audited by Security Mod]',
        },
      };
    });

    pipeline.registerListener('memory.after_write', () => {
      afterWriteFired = true;
    });

    const success = await consolidator.recordSelfHealingLesson({
      incidentId: 'incident-test-42',
      affectedFiles: ['src/components/BrokenCard.tsx'],
      rootCauseError: 'TypeError: undefined is not a function in render()',
      appliedFixExplanation: 'Added null check for userProfile prop before rendering card',
      workspace: tmpDir,
    });

    expect(success).toBe(true);
    expect(beforeWriteFired).toBe(true);
    expect(afterWriteFired).toBe(true);

    const saved = fs.readFileSync(agentsPath, 'utf8');
    expect(saved).toContain('incident-test-42');
    expect(saved).toContain('TypeError: undefined is not a function');
    expect(saved).toContain('Added null check for userProfile prop');
    expect(saved).toContain('[Audited by Security Mod]');
  });

  it('aborts persistence cleanly when memory.before_write hook vetos', async () => {
    pipeline.registerListener('memory.before_write', () => {
      return {
        veto: true,
        vetoReason: 'Write blocked by compliance mod',
      };
    });

    const success = await consolidator.recordSelfHealingLesson({
      incidentId: 'incident-vetoed-99',
      affectedFiles: ['src/core/Kernel.ts'],
      rootCauseError: 'Kernel panic',
      appliedFixExplanation: 'Restart kernel',
      workspace: tmpDir,
    });

    expect(success).toBe(false);
    const saved = fs.readFileSync(agentsPath, 'utf8');
    expect(saved).not.toContain('incident-vetoed-99');
  });

  it('automatically triggers memory consolidation when selfmod:auto_heal_succeeded is published on the bus', async () => {
    bus.publish('selfmod:auto_heal_succeeded', {
      incidentId: 'incident-auto-bus-101',
      previewId: 'preview-101',
      attempt: 1,
      lesson: {
        incidentId: 'incident-auto-bus-101',
        affectedFiles: [path.join(tmpDir, 'Widget.tsx')],
        rootCauseError: 'ReferenceError: window is not defined in SSR',
        appliedFixExplanation: 'Wrapped browser access inside useEffect',
        attempt: 1,
        timestamp: new Date().toISOString(),
        workspace: tmpDir,
      },
    });

    // Wait a brief tick for async event delivery
    await new Promise((r) => setTimeout(r, 50));

    const saved = fs.readFileSync(agentsPath, 'utf8');
    expect(saved).toContain('incident-auto-bus-101');
    expect(saved).toContain('ReferenceError: window is not defined');
    expect(saved).toContain('Wrapped browser access inside useEffect');
  });
});
