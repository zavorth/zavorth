import { ZavorthComputerControlPlaneService } from '../../../src/application/services/ZavorthComputerControlPlaneService.js';
import { DEFAULT_POSTURES } from '../../../src/domain/security/RiskPolicyEngine';
import { RiskPolicyPostureService } from '../../../src/domain/security/RiskPolicyPostureService';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cc-policy-'));
}

function sourceFrom(service: RiskPolicyPostureService): { getPosture: (category: never) => string } {
  return { getPosture: (category) => service.getPosture(category) };
}

describe('ComputerControlPlane integration with the risk policy engine', () => {
  const roots: string[] = [];

  afterEach(() => {
    while (roots.length > 0) {
      const root = roots.pop();
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps factory behavior: terminal windows are blocked', async () => {
    const service = new ZavorthComputerControlPlaneService();
    const snapshot = await service.execute({
      action: 'computer.observe',
      targetWindow: 'Windows PowerShell',
    });

    expect(snapshot.status).toBe('blocked');
    expect(snapshot.policy.decision).toBe('deny');
    expect(snapshot.hardBlocks.risks).toContain('terminal');
  });

  it('flips banking windows from blocked to approval when the operator changes the posture', async () => {
    const root = tempRoot();
    roots.push(root);
    const postureService = new RiskPolicyPostureService({ projectRoot: root });
    postureService.setPosture({ category: 'banking-or-payment', posture: 'approval' });
    const service = new ZavorthComputerControlPlaneService({
      postureSource: sourceFrom(postureService),
    });

    const snapshot = await service.execute({
      action: 'computer.observe',
      targetWindow: 'Bank of Example Payment Console',
    });

    expect(snapshot.hardBlocks.risks).toContain('banking-or-payment');
    expect(snapshot.status).toBe('approval-required');
    expect(snapshot.policy.decision).toBe('require_owner_approval');
    expect(snapshot.policy.reason).toContain('Banking');
  });

  it('lets banking windows proceed when the operator allows the posture', async () => {
    const root = tempRoot();
    roots.push(root);
    const postureService = new RiskPolicyPostureService({ projectRoot: root });
    postureService.setPosture({ category: 'banking-or-payment', posture: 'allowed' });
    const service = new ZavorthComputerControlPlaneService({
      postureSource: sourceFrom(postureService),
    });

    const snapshot = await service.execute({
      action: 'computer.observe',
      targetWindow: 'Bank of Example Payment Console',
    });

    expect(snapshot.hardBlocks.risks).toContain('banking-or-payment');
    expect(snapshot.status).toBe('ready');
    expect(snapshot.policy.decision).toBe('allow_readonly');
  });

  it('restores factory blocking after the operator resets the posture', async () => {
    const root = tempRoot();
    roots.push(root);
    const postureService = new RiskPolicyPostureService({ projectRoot: root });
    postureService.setPosture({ category: 'banking-or-payment', posture: 'allowed' });
    postureService.resetPosture('banking-or-payment');
    const service = new ZavorthComputerControlPlaneService({
      postureSource: sourceFrom(postureService),
    });

    const snapshot = await service.execute({
      action: 'computer.observe',
      targetWindow: 'Bank of Example Payment Console',
    });

    expect(postureService.getPosture('banking-or-payment')).toBe(DEFAULT_POSTURES['banking-or-payment']);
    expect(snapshot.status).toBe('blocked');
    expect(snapshot.policy.decision).toBe('deny');
  });

  it('keeps ordinary windows unaffected by posture changes', async () => {
    const root = tempRoot();
    roots.push(root);
    const postureService = new RiskPolicyPostureService({ projectRoot: root });
    postureService.setPosture({ category: 'banking-or-payment', posture: 'allowed' });
    const service = new ZavorthComputerControlPlaneService({
      postureSource: sourceFrom(postureService),
    });

    const snapshot = await service.execute({
      action: 'computer.observe',
      targetWindow: 'Notepad',
      screenText: 'Normal screen without secrets',
    });

    expect(snapshot.status).toBe('ready');
    expect(snapshot.hardBlocks.matched).toBe(false);
  });
});
