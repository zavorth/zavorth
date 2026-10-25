import { SubagentDepthGate, DEFAULT_MAX_SUBAGENT_DEPTH } from '../../../../src/domain/execution/infrastructure/agent/subagents/SubagentDepthGate';;

describe('SubagentDepthGate', () => {
  it('defaults to maximum depth of 3', () => {
    const gate = new SubagentDepthGate();
    expect(gate.getMaxDepth()).toBe(DEFAULT_MAX_SUBAGENT_DEPTH);
    expect(gate.getMaxDepth()).toBe(3);
  });

  it('permits delegation within max depth', () => {
    const gate = new SubagentDepthGate({ maxDepth: 3 });

    const firstLevel = gate.evaluate(0, ['root']);
    expect(firstLevel.allowed).toBe(true);
    expect(firstLevel.status).toBe('allowed');
    expect(firstLevel.currentDepth).toBe(1);
    expect(firstLevel.remainingDepth).toBe(2);

    const secondLevel = gate.evaluate(1, ['root', 'sub-1']);
    expect(secondLevel.allowed).toBe(true);
    expect(secondLevel.currentDepth).toBe(2);
    expect(secondLevel.remainingDepth).toBe(1);

    const thirdLevel = gate.evaluate(2, ['root', 'sub-1', 'sub-2']);
    expect(thirdLevel.allowed).toBe(true);
    expect(thirdLevel.currentDepth).toBe(3);
    expect(thirdLevel.remainingDepth).toBe(0);
  });

  it('blocks delegation when max depth is exceeded', () => {
    const gate = new SubagentDepthGate({ maxDepth: 3 });

    const fourthLevel = gate.evaluate(3, ['root', 'sub-1', 'sub-2', 'sub-3']);
    expect(fourthLevel.allowed).toBe(false);
    expect(fourthLevel.status).toBe('depth_exceeded');
    expect(fourthLevel.currentDepth).toBe(3);
    expect(fourthLevel.remainingDepth).toBe(0);
    expect(fourthLevel.reason).toContain('exceeds maximum allowed depth of 3');
  });

  it('correctly tracks child invocation paths', () => {
    const gate = new SubagentDepthGate({ maxDepth: 2 });

    const first = gate.createChildInvocation('root-session', 0, 'researcher');
    expect(first.decision.allowed).toBe(true);
    expect(first.childDepth).toBe(1);
    expect(first.childPath).toEqual(['root-session', 'researcher']);

    const second = gate.createChildInvocation('researcher', 1, 'summarizer', first.childPath);
    expect(second.decision.allowed).toBe(true);
    expect(second.childDepth).toBe(2);
    expect(second.childPath).toEqual(['root-session', 'researcher', 'summarizer']);

    const third = gate.createChildInvocation('summarizer', 2, 'leaf-formatter', second.childPath);
    expect(third.decision.allowed).toBe(false);
    expect(third.decision.status).toBe('depth_exceeded');
  });

  it('safely handles non-finite or invalid inputs', () => {
    const gate = new SubagentDepthGate({ maxDepth: -5 });
    expect(gate.getMaxDepth()).toBe(DEFAULT_MAX_SUBAGENT_DEPTH);

    const decision = gate.evaluate(Number.NaN, []);
    expect(decision.currentDepth).toBe(1);
  });
});
