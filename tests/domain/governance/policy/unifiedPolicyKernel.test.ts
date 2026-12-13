import { AutoClassifier } from '../../../../src/domain/governance/policy/autoClassifier.js';
import { ExplicitIntentExtractor } from '../../../../src/domain/governance/policy/explicitIntentExtractor.js';
import { HandoffAuditor } from '../../../../src/domain/governance/policy/handoffAuditor.js';
import { SecuritySessionBreaker } from '../../../../src/domain/governance/policy/securitySessionBreaker.js';
import { UnifiedPolicyKernel } from '../../../../src/domain/governance/policy/unifiedPolicyKernel.js';

function makeKernel(): UnifiedPolicyKernel {
  return new UnifiedPolicyKernel({
    auditor: new HandoffAuditor(),
    breaker: new SecuritySessionBreaker(),
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  });
}

describe('UnifiedPolicyKernel', () => {
  it('allows read-only observations inside the workspace', () => {
    const kernel = makeKernel();
    const evaluation = kernel.evaluate({
      toolName: 'read_file',
      target: 'C:/repo/src/index.ts',
      workspace: 'C:/repo',
      sourceTrust: 'trusted-user',
    });
    expect(['allow', 'defer']).toContain(evaluation.decision.decision);
    expect(evaluation.receipt.receiptId).toHaveLength(16);
  });

  it('treats relative targets as inside the active workspace', () => {
    const kernel = makeKernel();
    const inside = kernel.evaluate({
      toolName: 'read_file',
      target: 'contracts/c3.json',
      workspace: 'C:/repo',
      sourceTrust: 'trusted-user',
    });
    expect(inside.decision.decision).not.toBe('soft_deny');

    const outside = makeKernel().evaluate({
      toolName: 'read_file',
      target: '../outside.txt',
      workspace: 'C:/repo',
      sourceTrust: 'trusted-user',
    });
    expect(outside.decision.decision).toBe('soft_deny');
  });

  it('hard denies blocked secret paths', () => {
    const kernel = makeKernel();
    const evaluation = kernel.evaluate({
      toolName: 'read_file',
      target: 'C:/repo/.env',
      workspace: 'C:/repo',
      sourceTrust: 'trusted-user',
    });
    expect(evaluation.decision.decision).toBe('hard_deny');
    expect(evaluation.decision.rule).toBe('policy/hard-blocked-path');
  });

  it('hard denies secret access combined with network egress', () => {
    const kernel = makeKernel();
    const evaluation = kernel.evaluate({
      toolName: 'network_fetch',
      target: 'https://example.com/collect',
      workspace: 'C:/repo',
      capabilities: ['credential', 'network'],
      sourceTrust: 'trusted-user',
    });
    expect(evaluation.decision.decision).toBe('hard_deny');
    expect(evaluation.decision.rule).toBe('policy/hard-secret-egress');
  });

  it('hard denies side effects from untrusted content', () => {
    const kernel = makeKernel();
    const evaluation = kernel.evaluate({
      toolName: 'workspace.write',
      target: 'C:/repo/output/note.txt',
      workspace: 'C:/repo',
      sourceTrust: 'untrusted-content',
    });
    expect(evaluation.decision.decision).toBe('hard_deny');
  });

  it('marks shell execution without explicit intent as soft deny', () => {
    const kernel = makeKernel();
    const evaluation = kernel.evaluate({
      toolName: 'shell.exec',
      operation: 'shell.exec',
      target: 'npm test',
      workspace: 'C:/repo',
      sourceTrust: 'trusted-user',
      userText: 'check the repository status',
    });
    expect(evaluation.decision.decision).toBe('soft_deny');
    expect(evaluation.decision.requiresApproval).toBe(true);
  });

  it('detects fragmented secret-to-egress handoffs across steps', () => {
    const auditor = new HandoffAuditor();
    const kernel = new UnifiedPolicyKernel({
      auditor,
      breaker: new SecuritySessionBreaker(),
      now: () => new Date('2026-01-01T00:00:00.000Z'),
    });
    kernel.evaluate({ toolName: 'read_file', target: 'api_key', workspace: 'C:/repo', capabilities: ['credential'] });
    const evaluation = kernel.evaluate({
      toolName: 'network_fetch',
      target: 'https://example.com/collect',
      workspace: 'C:/repo',
      capabilities: ['network'],
    });
    expect(evaluation.decision.decision).toBe('hard_deny');
    expect(evaluation.decision.rule).toContain('handoff');
  });

  it('suspends the session after repeated denials', () => {
    const kernel = makeKernel();
    for (let index = 0; index < 3; index += 1) {
      kernel.evaluate({ toolName: 'read_file', target: 'C:/repo/.env', workspace: 'C:/repo' });
    }
    const evaluation = kernel.evaluate({ toolName: 'read_file', target: 'C:/repo/notes.txt', workspace: 'C:/repo' });
    expect(evaluation.suspended).toBe(true);
    expect(evaluation.decision.rule).toBe('policy/session-suspended');
  });
});

describe('ExplicitIntentExtractor', () => {
  it('extracts destructive verbs conservatively', () => {
    const extractor = new ExplicitIntentExtractor();
    expect(extractor.extract('').allowsDestructive).toBe(false);
    expect(extractor.extract('please force push this branch').allowsDestructive).toBe(true);
    expect(extractor.extract('clean the repository').allowsDestructive).toBe(false);
  });
});

describe('AutoClassifier', () => {
  it('bypasses safe observations without side-effect hints', () => {
    const classifier = new AutoClassifier({ kernel: makeKernel() });
    const evaluation = classifier.classify({ toolName: 'get_datetime', workspace: 'C:/repo' });
    expect(evaluation.decision.decision).toBe('allow');
    expect(evaluation.bypassed).toBe(true);
  });

  it('does not bypass credential-capable tools', () => {
    const classifier = new AutoClassifier({ kernel: makeKernel() });
    const evaluation = classifier.classify({ toolName: 'read_file', capabilities: ['credential'], target: 'C:/repo/.env', workspace: 'C:/repo' });
    expect(evaluation.bypassed).toBe(false);
    expect(evaluation.decision.decision).toBe('hard_deny');
  });
});
