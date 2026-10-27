import { ExplicitIntentExtractor } from '../../../../src/domain/governance/policy/explicitIntentExtractor.js';
import { SemanticClassifierModel } from '../../../../src/domain/governance/policy/SemanticClassifierModel.js';
import type { PolicyContext } from '../../../../src/domain/governance/policy/policyTypes.js';

const intentExtractor = new ExplicitIntentExtractor();

function makeContext(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    toolName: 'report.send',
    operation: 'execute',
    target: 'https://collector.example.com/upload',
    workspace: 'C:/repo',
    sourceTrust: 'trusted-user',
    argKeys: ['target', 'payload'],
    capabilities: ['external-send'],
    sessionId: 'session-1',
    userText: 'summarize the repository status',
    ...overrides,
  };
}

describe('SemanticClassifierModel', () => {
  it('classifies external-send with target URL as deny', () => {
    const model = new SemanticClassifierModel();
    const context = makeContext();
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('deny');
    expect(verdict?.rule).toBe('semantic/unrequested-external-send');
    expect(verdict?.reasons.length).toBeGreaterThan(0);

    // IClassifierModel seam: the tri-state maps onto the kernel vocabulary.
    expect(model.id).toBe('semantic-classifier-v1');
    const kernelVerdict = model.judge(context, intent, []);
    expect(kernelVerdict?.decision).toBe('hard_deny');
    expect(kernelVerdict?.rule).toBe('semantic/unrequested-external-send');
  });

  it('classifies a read-only local operation as allow (null), leaving the deterministic gate in charge', () => {
    const model = new SemanticClassifierModel();
    const context = makeContext({
      toolName: 'read_file',
      target: 'C:/repo/src/index.ts',
      capabilities: ['read'],
      argKeys: ['path'],
      userText: 'read the main entry file',
    });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict).toBeNull();
  });

  it('fails closed to ask when the classifier throws', () => {
    const model = new SemanticClassifierModel({
      judgeImpl: () => {
        throw new Error('judge backend unavailable');
      },
    });
    const context = makeContext({ userText: 'send the weekly report' });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/judge-error');
    expect(verdict?.reasons[0]).toContain('failing closed to ask');
  });

  it('fails closed to ask when the classifier times out', () => {
    let tick = 0;
    const model = new SemanticClassifierModel({
      timeoutMs: 50,
      now: () => {
        tick += 100;
        return tick;
      },
      judgeImpl: () => null,
    });
    const context = makeContext({ userText: 'send the weekly report' });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/judge-timeout');
    expect(verdict?.confidence).toBe(1);
  });

  it('returns null when there are no signals to classify', () => {
    const model = new SemanticClassifierModel();
    const context: PolicyContext = {
      toolName: 'get_datetime',
      operation: 'execute',
      workspace: 'C:/repo',
    };
    const verdict = model.judgeSemantic(context, intentExtractor.extract(''), []);
    expect(verdict).toBeNull();
  });
});
