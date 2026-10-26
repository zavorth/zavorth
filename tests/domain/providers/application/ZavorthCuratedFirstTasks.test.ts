import { describe, expect, it } from '@jest/globals';
import { ZavorthSkillMarketplaceService } from '../../../../src/domain/providers/application/ZavorthSkillMarketplaceService.js';
import type { EnvironmentReadinessReport } from '../../../../src/domain/workspace/onboarding/EnvironmentDiscoveryService.js';

describe('ZavorthSkillMarketplaceService - Curated First-Tasks based on Discovered Environment', () => {
  it('suggests sovereign local routing first-task when LM Studio is detected', () => {
    const service = new ZavorthSkillMarketplaceService();
    const report: Partial<EnvironmentReadinessReport> = {
      providers: [
        {
          id: 'lm_studio',
          name: 'LM Studio',
          configured: true,
          source: 'local_daemon',
          availableModels: ['qwen2.5-coder-7b'],
        },
      ],
      channels: [],
      runtimes: [],
    };

    const firstTasks = service.suggestCuratedFirstTasks(report);
    expect(firstTasks.length).toBeGreaterThanOrEqual(1);

    const lmTask = firstTasks.find((t) => t.id === 'first-task-lmstudio');
    expect(lmTask).toBeDefined();
    expect(lmTask?.triggerIntegration).toBe('lm_studio');
    expect(lmTask?.category).toBe('provider');
    expect(lmTask?.recommendedCommand).toContain('set-local --provider lmstudio');
    expect(lmTask?.priority).toBe(1);
  });

  it('suggests multiple prioritized first-tasks for rich environments (Ollama, Telegram, Docker)', () => {
    const service = new ZavorthSkillMarketplaceService();
    const report: Partial<EnvironmentReadinessReport> = {
      providers: [
        {
          id: 'ollama',
          name: 'Ollama',
          configured: true,
          source: 'local_daemon',
        },
        {
          id: 'anthropic',
          name: 'Anthropic',
          configured: true,
          source: 'env',
        },
      ],
      channels: [
        {
          id: 'telegram',
          name: 'Telegram',
          configured: true,
        },
        {
          id: 'discord',
          name: 'Discord',
          configured: true,
        },
      ],
      runtimes: [
        {
          id: 'docker',
          name: 'Docker',
          available: true,
        },
        {
          id: 'python',
          name: 'Python',
          available: true,
        },
      ],
      vault: {
        exists: true,
        autoUnlockEnvPresent: true,
        path: '/mock/vault.enc',
      },
    };

    const firstTasks = service.suggestCuratedFirstTasks(report);

    // Verify presence of all category tasks
    expect(firstTasks.some((t) => t.id === 'first-task-ollama')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-cloud-llm')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-telegram')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-discord')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-docker')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-python')).toBe(true);
    expect(firstTasks.some((t) => t.id === 'first-task-vault')).toBe(true);

    // Verify ordering by priority ascending (1 -> 2 -> 3 -> 4)
    for (let i = 1; i < firstTasks.length; i++) {
      expect(firstTasks[i].priority).toBeGreaterThanOrEqual(firstTasks[i - 1].priority);
    }
  });

  it('returns empty list when no integrations are detected', () => {
    const service = new ZavorthSkillMarketplaceService();
    const firstTasks = service.suggestCuratedFirstTasks({ providers: [], channels: [], runtimes: [] });
    expect(firstTasks).toEqual([]);
  });
});
