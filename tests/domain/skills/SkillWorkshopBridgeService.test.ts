import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { SkillWorkshopBridgeService } from '../../../src/domain/ecosystem/skills/application/SkillWorkshopBridgeService.js';
import type { ISandboxRuntime, SandboxRequest, SandboxResult } from '../../../src/domain/shared/ports/executionPorts.js';

describe('SkillWorkshopBridgeService real sandbox execution & human approval staging', () => {
  let tempDir: string;
  let skillsDir: string;
  let auditLogFile: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-skill-workshop-'));
    skillsDir = path.join(tempDir, 'skills');
    auditLogFile = path.join(tempDir, 'audit.log');
    await fs.mkdir(skillsDir, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  function makeMockSandbox(result: Partial<SandboxResult> = {}): ISandboxRuntime & { executed: SandboxRequest[] } {
    const executed: SandboxRequest[] = [];
    return {
      securityLevel: 'local-jail',
      executed,
      execute: async (request: SandboxRequest): Promise<SandboxResult> => {
        executed.push(request);
        return {
          stdout: '[Sandbox stdout] Execution succeeded',
          stderr: '',
          exitCode: 0,
          executionTimeMs: 42,
          securityLevel: 'local-jail',
          runtime: 'MockSandboxRuntime',
          ...result,
        };
      },
    };
  }

  it('executes skill dry run in real ISandboxRuntime and reflects failures honestly', async () => {
    const failingSandbox = makeMockSandbox({
      exitCode: 1,
      stderr: 'ReferenceError: invalid syntax in synthesized skill block',
    });

    const bridge = new SkillWorkshopBridgeService({
      skillsRootDirectory: skillsDir,
      auditLogPath: auditLogFile,
      sandboxRuntime: failingSandbox,
    });

    const proposal = bridge.registerProposal({
      skillName: 'test-sandbox-skill',
      description: 'Tests real sandbox execution',
      version: '1.0.0',
      author: 'operator-1',
      workspaceId: 'ws-1',
      skillPackage: {
        name: 'test-sandbox-skill',
        description: 'Tests real sandbox execution',
        category: 'testing',
        frontmatter: { name: 'test-sandbox-skill', description: 'Tests real sandbox execution' },
        skillMarkdown: '---\nname: test-sandbox-skill\ndescription: Tests real sandbox execution\n---\n# Instructions\nFollow clean code rules.',
      },
    });

    const dryRunResult = await bridge.dryRunSkill(proposal.id);
    expect(failingSandbox.executed).toHaveLength(1);
    expect(dryRunResult.passed).toBe(false);
    expect(dryRunResult.simulatedOutput).toContain('ReferenceError: invalid syntax in synthesized skill block');

    const passingSandbox = makeMockSandbox({
      exitCode: 0,
      stdout: '[Sandbox stdout] Validation OK',
    });
    const passingBridge = new SkillWorkshopBridgeService({
      skillsRootDirectory: skillsDir,
      auditLogPath: auditLogFile,
      sandboxRuntime: passingSandbox,
    });
    const passingProposal = passingBridge.registerProposal({
      skillName: 'test-sandbox-passing',
      description: 'Tests passing sandbox execution',
      version: '1.0.0',
      author: 'operator-1',
      workspaceId: 'ws-1',
      skillPackage: {
        name: 'test-sandbox-passing',
        description: 'Tests passing sandbox execution',
        category: 'testing',
        frontmatter: { name: 'test-sandbox-passing', description: 'Tests passing sandbox execution' },
        skillMarkdown: '---\nname: test-sandbox-passing\ndescription: Tests passing sandbox execution\n---\n# Instructions\nFollow clean code rules.',
      },
    });

    const passingDryRun = await passingBridge.dryRunSkill(passingProposal.id);
    expect(passingDryRun.passed).toBe(true);
    expect(passingDryRun.simulatedOutput).toBe('[Sandbox stdout] Validation OK');
  });

  it('stages skill/memory mutations for pending human approval and enforces staging when configured', async () => {
    const sandbox = makeMockSandbox();
    const bridge = new SkillWorkshopBridgeService({
      skillsRootDirectory: skillsDir,
      auditLogPath: auditLogFile,
      sandboxRuntime: sandbox,
      requireHumanApprovalStaging: true,
    });

    const proposal = bridge.registerProposal({
      skillName: 'staged-skill',
      description: 'Governed skill mutation',
      version: '1.0.0',
      author: 'agent-generator',
      workspaceId: 'ws-gov',
      skillPackage: {
        name: 'staged-skill',
        description: 'Governed skill mutation',
        category: 'governance',
        frontmatter: { name: 'staged-skill', description: 'Governed skill mutation' },
        skillMarkdown: '---\nname: staged-skill\ndescription: Governed skill mutation\n---\n# Instructions\nAlways verify with tests.',
      },
    });

    // Attempting to install without approval staging fails
    await expect(bridge.approveProposal(proposal.id, 'operator')).rejects.toThrow(
      'requires pending human approval staging first',
    );

    // Stage skill mutation
    const stagedRecord = await bridge.stageSkillOrMemoryMutation({
      targetType: 'skill',
      targetId: 'staged-skill',
      action: 'install',
      summary: 'Install staged-skill after clean code verification',
      payload: proposal.skillPackage,
      proposedBy: 'agent-generator',
    });

    expect(stagedRecord.status).toBe('pending_human_approval');
    expect(stagedRecord.stagedPayloadDigest).toBeTruthy();

    const pendingList = await bridge.getPendingApprovals({ targetType: 'skill' });
    expect(pendingList).toHaveLength(1);
    expect(pendingList[0]?.approvalId).toBe(stagedRecord.approvalId);

    // Human operator resolves pending approval
    const resolved = await bridge.resolvePendingApproval(
      stagedRecord.approvalId,
      'human-admin',
      'approve',
      'Verified clean code and zero security risk',
    );
    expect(resolved.success).toBe(true);
    expect(resolved.record.status).toBe('approved');

    // Now proposal approval succeeds and installs
    const installResult = await bridge.approveProposal(proposal.id, 'human-admin');
    expect(installResult.success).toBe(true);
    expect(installResult.installPath).toContain('staged-skill');
  });
});
