import { SelfRefiningExecutionLoopService } from '../../../../../src/domain/execution/application/services/SelfRefiningExecutionLoopService.js';
import { type ToolFailureObservation } from '../../../../../src/domain/execution/application/contracts/SelfRefiningExecutionLoopContract.js';

describe('SelfRefiningExecutionLoopService (F18.6 - Self-Refining Loop & Continuous Evolution)', () => {
  let evolutionService: SelfRefiningExecutionLoopService;
  const fixedClock = () => new Date('2026-09-17T15:00:00Z');

  beforeEach(() => {
    evolutionService = new SelfRefiningExecutionLoopService({
      failureThreshold: 3,
      clock: fixedClock,
      testHarnessRunner: async (code) => ({
        passed: code.includes('try {'),
        passedTests: code.includes('try {') ? 3 : 0,
        totalTests: 3,
      }),
    });
    evolutionService.registerToolBaselineCode(
      'tool_weather_fetcher',
      'function execute(params) { return fetch(params.url); }',
    );
  });

  it('tracks recurring failures and triggers refinement cycle on 3rd failure', async () => {
    const failure: ToolFailureObservation = {
      toolId: 'tool_weather_fetcher',
      errorType: 'TimeoutError',
      errorMessage: 'Socket timeout after 5000ms',
      parametersGiven: { url: 'https://weather.service/api' },
      timestamp: fixedClock().toISOString(),
    };

    // 1st failure: under threshold
    const res1 = await evolutionService.recordToolFailure(failure);
    expect(res1).toBeNull();

    // 2nd failure: under threshold
    const res2 = await evolutionService.recordToolFailure(failure);
    expect(res2).toBeNull();

    // 3rd failure: trips threshold => runs refinement cycle
    const res3 = await evolutionService.recordToolFailure(failure);
    expect(res3).not.toBeNull();
    expect(res3?.resolved).toBe(true);
    expect(res3?.sandboxVerificationPassed).toBe(true);
    expect(res3?.proposal).toBeDefined();

    const proposal = res3!.proposal!;
    expect(proposal.toolId).toBe('tool_weather_fetcher');
    expect(proposal.status).toBe('pending_operator_approval');
    expect(proposal.rollbackKey).toMatch(/^rb_evolve_[a-f0-9]{16}$/);
    expect(proposal.receiptHash).toHaveLength(64);
    expect(proposal.refinedCode).toContain('try {');
  });

  it('applies proposal cleanly and updates active baseline upon operator approval', async () => {
    const failure: ToolFailureObservation = {
      toolId: 'tool_weather_fetcher',
      errorType: 'TimeoutError',
      errorMessage: 'Socket timeout',
      parametersGiven: { url: 'https://weather.service/api' },
      timestamp: fixedClock().toISOString(),
    };

    await evolutionService.recordToolFailure(failure);
    await evolutionService.recordToolFailure(failure);
    const cycle = await evolutionService.recordToolFailure(failure);

    const proposalId = cycle!.proposal!.proposalId;

    // Operator approves the evolution
    const applyResult = evolutionService.applyProposal(proposalId);
    expect(applyResult.applied).toBe(true);
    expect(applyResult.activeCode).toContain('try {');

    const updatedProposal = evolutionService.getProposal(proposalId);
    expect(updatedProposal?.status).toBe('applied');

    // Future single failure does not trip (counter was reset)
    const afterRes = await evolutionService.recordToolFailure(failure);
    expect(afterRes).toBeNull();
  });

  it('rejects proposal and avoids modifying baseline if sandbox test suite fails', async () => {
    const failingSandboxService = new SelfRefiningExecutionLoopService({
      failureThreshold: 1,
      clock: fixedClock,
      testHarnessRunner: async () => ({
        passed: false,
        passedTests: 1,
        totalTests: 3,
      }),
    });

    failingSandboxService.registerToolBaselineCode('broken_tool', 'const x = null;');

    const cycle = await failingSandboxService.recordToolFailure({
      toolId: 'broken_tool',
      errorType: 'TypeError',
      errorMessage: 'Cannot read properties of null',
      parametersGiven: {},
      timestamp: fixedClock().toISOString(),
    });

    expect(cycle?.resolved).toBe(false);
    expect(cycle?.sandboxVerificationPassed).toBe(false);
    expect(cycle?.proposal).toBeUndefined();
    expect(cycle?.error).toContain('Refined variant failed sandbox test suite');
  });

  it('refuses to certify mutation if no sandbox test harness is configured (zero theatre)', async () => {
    const unconfiguredService = new SelfRefiningExecutionLoopService({
      failureThreshold: 1,
      clock: fixedClock,
    });
    unconfiguredService.registerToolBaselineCode('untested_tool', 'function run() {}');

    const cycle = await unconfiguredService.recordToolFailure({
      toolId: 'untested_tool',
      errorType: 'Error',
      errorMessage: 'Unhandled crash',
      parametersGiven: {},
      timestamp: fixedClock().toISOString(),
    });

    expect(cycle?.resolved).toBe(false);
    expect(cycle?.sandboxVerificationPassed).toBe(false);
    expect(cycle?.proposal).toBeUndefined();
    expect(cycle?.error).toContain('No ephemeral sandbox test runner configured');
  });

  it('integrates cleanly into SelfModificationService', () => {
    // Intentionally lazy require: keeps the self-modification import out of module load.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { SelfModificationService } = require('../../../../../src/application/services/SelfModificationService.js');
    const modService = new SelfModificationService({
      selfRefiningLoop: evolutionService,
    });

    expect(modService.getSelfRefiningLoop()).toBe(evolutionService);
  });
});
