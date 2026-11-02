import {
  AgentOutputStyleService,
  getGlobalAgentOutputStyleService,
  OUTPUT_STYLES,
  type OutputStyleId,
} from '../../../../src/domain/surface/experience/AgentOutputStyleService.js';

describe('AgentOutputStyleService - Adaptive Output Styles (Claude Code 2.0 Parity)', () => {
  let service: AgentOutputStyleService;

  beforeEach(() => {
    service = new AgentOutputStyleService();
  });

  it('lists all 5 core communication styles with descriptions and prompt rules', () => {
    const styles = service.listAvailableStyles();
    expect(styles).toHaveLength(5);

    const styleIds = styles.map((s) => s.id);
    expect(styleIds).toContain('concise');
    expect(styleIds).toContain('explanatory');
    expect(styleIds).toContain('learning');
    expect(styleIds).toContain('code_only');
    expect(styleIds).toContain('executive');
  });

  it('starts with concise as default style', () => {
    const active = service.getActiveStyle();
    expect(active.id).toBe('concise');
    expect(active.name).toContain('Concise');
  });

  it('switches global output style dynamically and updates system prompt injection', () => {
    const updated = service.setActiveStyle('explanatory');
    expect(updated.id).toBe('explanatory');
    expect(service.getActiveStyle().id).toBe('explanatory');

    const injection = service.buildSystemPromptInjection();
    expect(injection).toContain('[COMMUNICATION STYLE INSTRUCTION: EXPLANATORY & ARCHITECTURAL]');
    expect(injection).toContain('system trade-offs');
  });

  it('supports session-scoped style override without altering global default', () => {
    service.setActiveStyle('code_only'); // Global is now code_only

    // Session 1 overrides to learning
    service.setActiveStyle('learning', 'session_user_learn_42');

    expect(service.getActiveStyle().id).toBe('code_only'); // Global untouched
    expect(service.getActiveStyle('session_user_learn_42').id).toBe('learning'); // Scoped to session 1
    expect(service.getActiveStyle('session_other_99').id).toBe('code_only'); // Other session gets global
  });

  it('supports custom user-defined prompt guidelines', () => {
    const customPrompt = 'Always respond in Brazilian Portuguese with numbered technical steps.';
    service.setActiveStyle('custom', undefined, customPrompt);

    const active = service.getActiveStyle();
    expect(active.id).toBe('custom');
    expect(active.promptGuidance).toBe(customPrompt);

    const injection = service.buildSystemPromptInjection();
    expect(injection).toContain(customPrompt);
  });
});
