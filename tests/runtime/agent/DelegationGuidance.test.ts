type DelegationSectionParams = {
  mode: 'suggest' | 'prefer';
  isMinimal: boolean;
  hiddenDelegationTool: string;
  hasVisibleSessionSpawn: boolean;
  hasSessionsYield: boolean;
  inTurnCollectionGuidance?: string;
  hasSubagentsList: boolean;
  hasSessionsSend: boolean;
  sessionsCreateToolName?: string;
  suggestTaskToolName?: string;
};

type DelegationGuidanceModule = {
  buildDelegationGuidanceSection: (params: DelegationSectionParams) => string[];
  buildSubagentPromptGuidance: (params: {
    mode: 'suggest' | 'prefer';
    isMinimal: boolean;
    availableTools: ReadonlySet<string>;
    sessionKey?: string;
    resolveToolName: (normalized: string) => string;
  }) => {
    inTurnCollectionGuidance?: string;
    delegationSection: string[];
  };
};

let delegationGuidanceModule: DelegationGuidanceModule;

// mock-isolation: Prompt text tests do not resolve agent configuration.
jest.mock('../../../apps/zavorth-cockpit/src/agents/agent-scope.js', () => ({
  resolveAgentConfig: () => undefined,
}));

beforeAll(() => {
  // Runtime paths keep the root test typecheck outside the Cockpit program graph.
  const delegationGuidancePath =
    '../../../apps/zavorth-cockpit/src/agents/delegation-guidance.js';
  delegationGuidanceModule = jest.requireActual(delegationGuidancePath) as DelegationGuidanceModule;
});

function renderSection(overrides: Partial<DelegationSectionParams> = {}): string {
  return delegationGuidanceModule
    .buildDelegationGuidanceSection({
      mode: 'prefer',
      isMinimal: false,
      hiddenDelegationTool: '`sessions_spawn`',
      hasVisibleSessionSpawn: true,
      hasSessionsYield: true,
      hasSubagentsList: true,
      hasSessionsSend: true,
      sessionsCreateToolName: 'sessions_create',
      suggestTaskToolName: 'suggest_task',
      ...overrides,
    })
    .join('\n');
}

describe('delegation guidance', () => {
  it('uses concrete benefit rather than work category as the delegation threshold', () => {
    const prompt = renderSection();

    expect(prompt).toContain(
      '- Delegate via `sessions_spawn` only a bounded, independent task when parallel execution or an independent review provides a concrete benefit; otherwise execute work directly.',
    );
    expect(prompt).toContain(
      'Work type, duration, or step count alone is not a reason to delegate.',
    );
    expect(prompt).toContain(
      '- When delegation is appropriate, use subagents for internal QA, research, coding, review, and test lanes; keep their results in the parent task.',
    );
    expect(prompt).not.toContain('Multi-step or slow work');
    expect(prompt).not.toContain('investigation, coding, shell/browser, long reads, waits');
    expect(prompt).not.toContain('\n- Use subagents for');
  });

  it('preserves session routing in both modes and omits all guidance in minimal mode', () => {
    const suggest = renderSection({ mode: 'suggest' });
    const prefer = renderSection();

    for (const prompt of [suggest, prefer]) {
      expect(prompt).toContain('## Session routing');
      expect(prompt).toContain('Explicit requests to start/create a session or task');
      expect(prompt).toContain('`sessions_create`');
      expect(prompt).toContain('no completion event or yield expectation');
      expect(prompt).toContain('Actual delegated helpers use `sessions_spawn`');
      expect(prompt).toContain('`sessions_spawn` with `visible=true`');
      expect(prompt).toContain('record a suggestion card; nothing starts until the user accepts');
    }
    expect(suggest).not.toContain('## Delegation');
    expect(prefer).toContain('## Delegation');
    expect(renderSection({ isMinimal: true })).toBe('');
  });

  it('preserves child briefing, completion, collection, and parent reconciliation', () => {
    const prompt = renderSection();

    expect(prompt).toContain('objective, output, write scope, verification');
    expect(prompt).toContain('Announcing spawns notify when the run ends');
    expect(prompt).toContain('follow up via `sessions_send`');
    expect(prompt).toContain("A child run ending does not end the user's delegated goal");
    expect(prompt).toContain('continue it with `sessions_send`');
    expect(prompt).toContain('`sessions_yield`; never busy-poll');
    expect(prompt).toContain('Collectors require explicit result collection instead');
    expect(prompt).toContain('Child output is a report to synthesize');
    expect(prompt).toContain('Keep inter-worker coordination in the parent');
    expect(prompt).toContain('`subagents(action=list)` only for requested status/debug');
  });

  it('preserves in-turn collection and fire-and-forget semantics for cron', () => {
    const result = delegationGuidanceModule.buildSubagentPromptGuidance({
      mode: 'prefer',
      isMinimal: false,
      availableTools: new Set([
        'sessions_create',
        'sessions_spawn',
        'sessions_yield',
        'sessions_send',
        'agents_wait',
        'subagents',
      ]),
      sessionKey: 'agent:main:cron:daily:run:run-1',
      resolveToolName: (normalized) => normalized,
    });
    const prompt = result.delegationSection.join('\n');

    expect(result.inTurnCollectionGuidance).toContain(
      'child completion will not resume this turn',
    );
    expect(prompt).toContain('spawn with `collect=true` and wait with `agents_wait` in this turn');
    expect(prompt).toContain('Fire-and-forget is valid when child output is the deliverable');
    expect(prompt).toContain('`sessions_yield` ends this turn; the scheduler delivers that output');
    expect(prompt).not.toContain('Announcing spawns notify when the run ends');
  });
});
