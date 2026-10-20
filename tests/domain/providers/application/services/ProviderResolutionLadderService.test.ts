import { describe, it, expect } from '@jest/globals';
import {
  ProviderResolutionLadderService,
  ProviderResolutionError,
} from '../../../../../src/domain/providers/application/services/ProviderResolutionLadderService.js';

describe('ProviderResolutionLadderService', () => {
  const ladder = new ProviderResolutionLadderService();

  it('prioritizes CLI flag over env, config store, and agent profile', () => {
    const env: NodeJS.ProcessEnv = {
      LLM_PROVIDER: 'openai',
      OPENAI_API_KEY: 'sk-test-openai',
      GROQ_API_KEY: 'gsk-test-groq',
    };

    const resolved = ladder.resolveProvider({
      cliProvider: 'groq',
      cliModel: 'llama-3.3-70b-versatile',
      agentProfileProvider: 'anthropic',
      env,
    });

    expect(resolved.providerId).toBe('groq');
    expect(resolved.modelId).toBe('llama-3.3-70b-versatile');
    expect(resolved.source).toBe('cli');
    expect(resolved.apiKey).toBe('gsk-test-groq');
  });

  it('falls back to environment when CLI flag is omitted', () => {
    const env: NodeJS.ProcessEnv = {
      LLM_PROVIDER: 'deepseek',
      LLM_MODEL: 'deepseek-chat',
      DEEPSEEK_API_KEY: 'sk-test-deepseek',
    };

    const resolved = ladder.resolveProvider({
      agentProfileProvider: 'anthropic',
      env,
    });

    expect(resolved.providerId).toBe('deepseek');
    expect(resolved.modelId).toBe('deepseek-chat');
    expect(resolved.source).toBe('env');
    expect(resolved.apiKey).toBe('sk-test-deepseek');
  });

  it('falls back to agent profile when CLI and env are omitted', () => {
    const env: NodeJS.ProcessEnv = {
      ANTHROPIC_API_KEY: 'sk-ant-test',
    };

    const resolved = ladder.resolveProvider({
      agentProfileProvider: 'anthropic',
      agentProfileModel: 'claude-3-5-sonnet-latest',
      env,
      cwd: '/non-existent-path-for-yaml',
    });

    expect(resolved.providerId).toBe('anthropic');
    expect(resolved.modelId).toBe('claude-3-5-sonnet-latest');
    expect(resolved.source).toBe('profile');
    expect(resolved.apiKey).toBe('sk-ant-test');
  });

  it('throws ProviderResolutionError if provider is configured but has no credentials', () => {
    const env: NodeJS.ProcessEnv = {
      LLM_PROVIDER: 'anthropic',
      // No ANTHROPIC_API_KEY
    };

    expect(() => {
      ladder.resolveProvider({ env });
    }).toThrow(ProviderResolutionError);

    try {
      ladder.resolveProvider({ env });
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderResolutionError);
      expect((error as ProviderResolutionError).message).toContain("Provider 'anthropic' was selected via env, but no credentials");
      expect((error as ProviderResolutionError).details?.candidateProvider).toBe('anthropic');
      expect((error as ProviderResolutionError).details?.source).toBe('env');
    }
  });

  it('allows local or direct providers (ollama/stdio/localhost) without API key', () => {
    const env: NodeJS.ProcessEnv = {
      LLM_PROVIDER: 'ollama',
    };

    const resolved = ladder.resolveProvider({ env, cliModel: 'llama3.2' });
    expect(resolved.providerId).toBe('ollama');
    expect(resolved.modelId).toBe('llama3.2');
    expect(resolved.source).toBe('env');
  });

  it('throws ProviderResolutionError when nothing is configured at any rung', () => {
    const env: NodeJS.ProcessEnv = {};

    expect(() => {
      ladder.resolveProvider({
        env,
        cwd: '/non-existent-path-for-yaml',
      });
    }).toThrow(ProviderResolutionError);
  });
});
