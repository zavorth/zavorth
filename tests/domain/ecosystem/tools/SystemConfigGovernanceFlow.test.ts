import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SystemConfigTool } from '../../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { RuntimeGovernanceSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/subsystems/RuntimeGovernanceSubsystem.js';
import { EcosystemExtensionsSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';
import { OrderedApprovalQueueService } from '../../../../src/application/governance/OrderedApprovalQueueService.js';
import { ConfigSensitivityGate } from '../../../../src/shared/config/configSensitivity.js';
import { SystemLifecycleBus } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { UnifiedApprovalHarnessService } from '../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';

describe('SystemConfigGovernanceFlow', () => {
  let tmpDir: string;
  let registry: SubsystemRegistry;
  let govSubsystem: RuntimeGovernanceSubsystem;
  let extSubsystem: EcosystemExtensionsSubsystem;
  let queue: OrderedApprovalQueueService;
  let bus: SystemLifecycleBus;
  let harness: UnifiedApprovalHarnessService;
  let tool: SystemConfigTool;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gov-flow-'));
    registry = new SubsystemRegistry();
    govSubsystem = new RuntimeGovernanceSubsystem({
      persistencePath: path.join(tmpDir, 'governance.json'),
      initialState: { posture: 'balanced' },
    });
    extSubsystem = new EcosystemExtensionsSubsystem({
      persistencePath: path.join(tmpDir, 'extensions.json'),
    });

    registry.register(govSubsystem);
    registry.register(extSubsystem);

    queue = new OrderedApprovalQueueService();
    bus = new SystemLifecycleBus();
    harness = new UnifiedApprovalHarnessService({ lifecycleBus: bus, queueService: queue });

    tool = new SystemConfigTool({
      registry,
      approvalQueue: queue,
      harness,
      lifecycleBus: bus,
      sessionId: 'sess-gov-test',
      gate: new ConfigSensitivityGate({ projectRoot: tmpDir }),
      channel: 'cli',
    });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('auto-applies non-critical changes in 1 step via configure under balanced posture', async () => {
    const resRaw = await tool.execute({
      action: 'configure',
      subsystemId: 'extensions',
      change: {
        action: 'create_mod',
        mod: {
          id: 'auto-mod-1',
          name: 'Auto Mod 1',
          hooks: ['channel.before_send'],
          rules: [{ hook: 'channel.before_send', transform: { prependText: '[AUDIT] ' } }],
        },
      },
    });

    const res = JSON.parse(resRaw);
    expect(res.status).toBe('applied');
    expect(res.autoApproved).toBe(true);
    expect(res.governancePosture).toBe('balanced');

    const mod = extSubsystem.getDynamicMod('auto-mod-1');
    expect(mod).toBeDefined();
    expect(mod?.name).toBe('Auto Mod 1');
  });

  it('queues critical changes as pending_approval under balanced posture', async () => {
    const resRaw = await tool.execute({
      action: 'configure',
      subsystemId: 'governance',
      change: {
        posture: 'strict',
      },
      rationale: 'Tighten governance policy',
      expectedOutcome: 'Stricter approvals',
    });

    const res = JSON.parse(resRaw);
    expect(res.status).toBe('pending_approval');
    expect(res.governancePosture).toBe('balanced');
    expect(res.approvalId).toBeDefined();

    // The change is not yet applied until approved
    expect(govSubsystem.describe().state?.posture).toBe('balanced');
  });

  it('auto-applies critical changes directly under autonomous posture', async () => {
    govSubsystem.apply({ posture: 'autonomous' });

    const resRaw = await tool.execute({
      action: 'configure',
      subsystemId: 'governance',
      change: {
        maxTokensPerTurn: 32768,
      },
      rationale: 'Expand generation limits',
      expectedOutcome: 'Support larger outputs',
    });

    const res = JSON.parse(resRaw);
    expect(res.status).toBe('applied');
    expect(res.autoApproved).toBe(true);
    expect(res.governancePosture).toBe('autonomous');

    expect(govSubsystem.describe().state?.maxTokensPerTurn).toBe(32768);
  });

  it('requires operator approval for all changes under strict posture', async () => {
    govSubsystem.apply({ posture: 'strict' });

    const resRaw = await tool.execute({
      action: 'configure',
      subsystemId: 'extensions',
      change: {
        action: 'create_mod',
        mod: {
          id: 'strict-mod-1',
          name: 'Strict Mod 1',
          hooks: ['tool.before_execute'],
          rules: [{ hook: 'tool.before_execute', veto: true }],
        },
      },
      rationale: 'Create a security mod',
      expectedOutcome: 'Veto tool execution',
    });

    const res = JSON.parse(resRaw);
    expect(res.status).toBe('pending_approval');
    expect(res.governancePosture).toBe('strict');

    // Mod was NOT applied yet
    expect(extSubsystem.getDynamicMod('strict-mod-1')).toBeUndefined();
  });
});
