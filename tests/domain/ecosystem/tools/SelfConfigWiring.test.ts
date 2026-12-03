import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { wireSelfConfigToolRuntime } from '../../../../src/bootstrap/selfConfigWiring.js';
import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import {
  clearApprovalReceiptSinks,
  getUnifiedApprovalHarness,
  resetUnifiedApprovalHarness,
} from '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import {
  getSystemLifecycleBus,
  resetSystemLifecycleBus,
} from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { SystemLifecycleEvents } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

describe('SelfConfig bootstrap wiring', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfconfig-wiring-'));
    resetUnifiedApprovalHarness();
    resetSystemLifecycleBus();
    clearApprovalReceiptSinks();
  });

  afterEach(() => {
    resetUnifiedApprovalHarness();
    resetSystemLifecycleBus();
    clearApprovalReceiptSinks();
  });

  it('registers SystemConfigTool in the tool registry and routes proposals through the single shared harness queue', async () => {
    const toolRegistry = new ToolRegistry();
    const wiring = wireSelfConfigToolRuntime(toolRegistry, { projectRoot: tmp });

    const registered = toolRegistry.getTool('system_config');
    expect(registered).toBe(wiring.tool);

    const harness = getUnifiedApprovalHarness();
    const result = JSON.parse(
      await wiring.tool.execute({
        action: 'propose',
        subsystemId: 'governance',
        change: { posture: 'strict' },
        rationale: 'Elevate runtime governance to strict',
        expectedOutcome: 'Pending operator review for critical change',
      }),
    ) as { status: string; approvalId: string };

    expect(result.status).toBe('pending');

    const pending = harness.getQueueService().getPendingItems();
    expect(pending.some((item) => item.approvalId === result.approvalId)).toBe(true);

    expect(fs.existsSync(path.join(wiring.stateDirectory, 'queue-items.json'))).toBe(true);
    expect(fs.existsSync(path.join(wiring.stateDirectory, 'harness-pending.json'))).toBe(true);

    wiring.dispose();
  });

  it('seeds default subsystems into a shared registry and preserves existing entries', () => {
    const toolRegistry = new ToolRegistry();
    const registry = new SubsystemRegistry();
    const existing = {
      id: 'container-engine',
      sensitivity: 'normal' as const,
      describe: () => ({ summary: 'Existing container engine', state: {}, changeSchema: {} }),
      validate: () => ({ ok: true as const }),
      apply: () => ({}),
    };
    registry.register(existing);

    const wiring = wireSelfConfigToolRuntime(toolRegistry, {
      projectRoot: tmp,
      subsystemRegistry: registry,
    });

    expect(registry.get('container-engine')).toBe(existing);
    for (const id of ['providers', 'browser', 'meeting', 'pricing']) {
      expect(registry.get(id)).toBeDefined();
    }

    wiring.dispose();
  });

  it('persists every harness-originated decision receipt to the desktop/app journal', () => {
    const toolRegistry = new ToolRegistry();
    const wiring = wireSelfConfigToolRuntime(toolRegistry, { projectRoot: tmp });
    const harness = getUnifiedApprovalHarness();

    harness.recordDecisionReceipt({
      approvalId: 'appr-wiring-1',
      actionName: 'config:llm-routes:set',
      choice: 'allow',
      scope: 'always',
      resolvedBy: 'operator:test',
      reason: 'Standing permission granted for wiring audit test',
    });

    const journalLines = fs
      .readFileSync(wiring.receiptJournal.path(), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { approvalId: string; choice: string; scope: string });

    expect(journalLines).toHaveLength(1);
    expect(journalLines[0].approvalId).toBe('appr-wiring-1');
    expect(journalLines[0].scope).toBe('always');

    wiring.dispose();

    harness.recordDecisionReceipt({
      approvalId: 'appr-wiring-2',
      actionName: 'config:llm-routes:set',
      choice: 'deny',
      scope: 'once',
      resolvedBy: 'operator:test',
    });

    const linesAfterDispose = fs
      .readFileSync(wiring.receiptJournal.path(), 'utf8')
      .trim()
      .split('\n');
    expect(linesAfterDispose).toHaveLength(1);
  });

  it('feeds the lifecycle journal from the canonical bus in production wiring', async () => {
    const toolRegistry = new ToolRegistry();
    const wiring = wireSelfConfigToolRuntime(toolRegistry, { projectRoot: tmp });

    const bus = getSystemLifecycleBus();
    await bus.publish('config:applied', {
      proposalId: 'prop-1',
      subsystemId: 'llm-routes',
      appliedAt: new Date().toISOString(),
    } as SystemLifecycleEvents['config:applied']);

    const lines = fs.readFileSync(wiring.lifecycleJournal.filePath, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]) as { event: string; payload: { proposalId: string } };
    expect(entry.event).toBe('config:applied');
    expect(entry.payload.proposalId).toBe('prop-1');

    wiring.dispose();
  });
});
