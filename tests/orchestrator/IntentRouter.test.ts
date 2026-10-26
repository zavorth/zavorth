import { IntentRouter } from '../../src/domain/execution/orchestrator/IntentRouter';

describe('IntentRouter', () => {
  const router = new IntentRouter();

  it('routes explicit /search commands to the structured web search route', () => {
    const route = router.route({
      command_type: '/search',
      command_args: 'search top AI news today on the web',
      normalized_message: 'search top ai news today on the web',
      explicit_executor: null,
      references_last_task: false,
    });

    expect(route.executor_preference).toBeNull();
    expect(route.dispatch_mode).toBe('execution');
    expect(route.intent).toBe('web_search');
  });

  it('routes explicit /stitch commands to Stitch', () => {
    const route = router.route({
      command_type: '/stitch',
      command_args: 'generate a modern landing page with hero and cta',
      normalized_message: 'generate a modern landing page with hero and cta',
      explicit_executor: 'stitch',
      references_last_task: false,
    });

    expect(route.executor_preference).toBe('stitch');
    expect(route.dispatch_mode).toBe('execution');
    expect(route.intent).toBe('design_generation');
  });

  it('routes explicit /external commands to ExternalExecutor', () => {
    const route = router.route({
      command_type: '/external',
      command_args: 'investigate this bug in the project and review the code',
      normalized_message: 'investigate this bug in the project and review the code',
      explicit_executor: 'external_executor',
      references_last_task: false,
    });

    expect(route.executor_preference).toBe('external_executor');
    expect(route.dispatch_mode).toBe('execution');
    expect(route.intent).toBe('code_execution');
  });

  it('keeps conversation when there is no explicit executor command', () => {
    const route = router.route({
      command_type: '/task',
      command_args: 'I want to think of ideas to organize my routine',
      normalized_message: 'i want to think of ideas to organize my routine',
      explicit_executor: null,
      references_last_task: false,
    });

    expect(route.executor_preference).toBeNull();
    expect(route.dispatch_mode).toBe('conversation');
    expect(route.intent).toBe('hybrid_task');
  });

  it('does not treat everyday questions as technical tasks just because they mention a problem', () => {
    const route = router.route({
      command_type: '/task',
      command_args: 'does leaving the laptop lid half closed cause a problem?',
      normalized_message: 'does leaving the laptop lid half closed cause a problem?',
      explicit_executor: null,
      references_last_task: false,
    });

    expect(route.executor_preference).toBeNull();
    expect(route.dispatch_mode).toBe('conversation');
    expect(route.intent).toBe('hybrid_task');
  });
});
