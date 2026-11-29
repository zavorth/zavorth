import { DynamicSystemPromptService } from '../../../src/application/services/DynamicSystemPromptService.js';

describe('DynamicSystemPromptService', () => {
  const FULL_PROMPT = 'A'.repeat(60000); // ~15K tokens

  it('returns minimal prompt for conversation intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('conversation', FULL_PROMPT);

    expect(result.tier).toBe('minimal');
    expect(result.tokenEstimate).toBeLessThan(1000);
    expect(result.prompt).toContain('Zavorth');
  });

  it('returns standard prompt for information intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('information', FULL_PROMPT);

    expect(result.tier).toBe('standard');
    expect(result.tokenEstimate).toBeGreaterThan(50);
    expect(result.tokenEstimate).toBeLessThan(1000);
  });

  it('returns standard prompt for file_operation intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('file_operation', FULL_PROMPT);

    expect(result.tier).toBe('standard');
  });

  it('returns standard prompt for configuration intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('configuration', FULL_PROMPT);

    expect(result.tier).toBe('standard');
  });

  it('returns standard prompt for memory intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('memory', FULL_PROMPT);

    expect(result.tier).toBe('standard');
  });

  it('returns standard prompt for desktop intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('desktop', FULL_PROMPT);

    expect(result.tier).toBe('standard');
  });

  it('returns full prompt for execution intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('execution', FULL_PROMPT);

    expect(result.tier).toBe('full');
    expect(result.prompt).toContain(FULL_PROMPT);
  });

  it('returns full prompt for research intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('research', FULL_PROMPT);

    expect(result.tier).toBe('full');
    expect(result.prompt).toContain(FULL_PROMPT);
  });

  it('returns full prompt for full_toolset intent', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('full_toolset', FULL_PROMPT);

    expect(result.tier).toBe('full');
    expect(result.prompt).toContain(FULL_PROMPT);
  });

  it('token estimation is reasonable', () => {
    const service = new DynamicSystemPromptService();
    const shortPrompt = 'Hello world';
    const longPrompt = 'A'.repeat(4000);

    expect(service.calculateTokens(shortPrompt)).toBe(3); // 11 chars / 4 = 2.75 -> 3
    expect(service.calculateTokens(longPrompt)).toBe(1000); // 4000 / 4 = 1000
  });

  it('handles empty prompt', () => {
    const service = new DynamicSystemPromptService();
    expect(service.calculateTokens('')).toBe(0);
  });

  it('handles null intent gracefully', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt(null, FULL_PROMPT);

    expect(result.tier).toBe('standard');
    expect(result.intentCategory).toBe('unknown');
  });

  it('handles undefined intent gracefully', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt(undefined, FULL_PROMPT);

    expect(result.tier).toBe('standard');
    expect(result.intentCategory).toBe('unknown');
  });

  it('handles unknown intent category', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('unknown_category', FULL_PROMPT);

    expect(result.tier).toBe('standard');
  });

  it('minimal prompt is significantly smaller than full prompt', async () => {
    const service = new DynamicSystemPromptService();
    const minimal = await service.getPrompt('conversation', FULL_PROMPT);
    const full = await service.getPrompt('execution', FULL_PROMPT);

    expect(minimal.tokenEstimate).toBeLessThan(full.tokenEstimate / 10);
  });

  it('returns correct metadata', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('research', FULL_PROMPT);

    expect(result).toHaveProperty('prompt');
    expect(result).toHaveProperty('tier');
    expect(result).toHaveProperty('tokenEstimate');
    expect(result).toHaveProperty('intentCategory');
    expect(result.intentCategory).toBe('research');
  });

  it('allows custom tier prompts', async () => {
    const customMinimal = 'Custom minimal prompt';
    const service = new DynamicSystemPromptService({
      tierPrompts: { minimal: customMinimal },
    });
    const result = await service.getPrompt('conversation', FULL_PROMPT);

    expect(result.prompt).toBe(customMinimal);
  });

  it('falls back to base prompt for full tier when custom not provided', async () => {
    const service = new DynamicSystemPromptService();
    const customFull = 'Custom full prompt with all context';
    const result = await service.getPrompt('execution', customFull);

    expect(result.prompt).toContain(customFull);
  });

  it('guides proactive generative UI when enabled on the full tier', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('execution', '');

    expect(result.tier).toBe('full');
    expect(result.prompt).toContain('render it directly and fluidly');
  });

  it('prefers the light macro-template path for structured data on the full tier', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('execution', '');

    expect(result.prompt).toContain('macro-template with a JSON report');
  });

  it('teaches the motion vocabulary as data on the full tier', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('execution', '');

    expect(result.prompt).toContain('motion token from the universal vocabulary');
    expect(result.prompt).toContain('reveal-stagger');
  });

  it('exposes the proactive widget path on the standard tier', async () => {
    const service = new DynamicSystemPromptService();
    const result = await service.getPrompt('information', FULL_PROMPT);

    expect(result.tier).toBe('standard');
    expect(result.prompt).toContain('zavorth_show_widget');
  });

  it('omits PrismUI instructions to save tokens when surface preference disables PrismUI', async () => {
    const os = await import('node:os');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const tmpFile = path.join(os.tmpdir(), `surface-prefs-test-${Date.now()}.json`);
    const prevEnv = process.env.ZAVORTH_SURFACE_PREFERENCES_FILE;
    process.env.ZAVORTH_SURFACE_PREFERENCES_FILE = tmpFile;
    try {
      const { setPrismUiEnabled } = await import(
        '../../../src/domain/surface/application/services/SurfacePreferencesStore.js'
      );
      setPrismUiEnabled(false);
      const service = new DynamicSystemPromptService();
      const fullDisabled = await service.getPrompt('execution', '');
      expect(fullDisabled.prompt).not.toContain('Intelligent UI & Generative UI');
      expect(fullDisabled.prompt).toContain('system_config');

      setPrismUiEnabled(true);
      const fullEnabled = await service.getPrompt('execution', '');
      expect(fullEnabled.prompt).toContain('Intelligent UI & Generative UI');
    } finally {
      if (prevEnv === undefined) {
        delete process.env.ZAVORTH_SURFACE_PREFERENCES_FILE;
      } else {
        process.env.ZAVORTH_SURFACE_PREFERENCES_FILE = prevEnv;
      }
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });
});
