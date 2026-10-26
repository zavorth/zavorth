import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { writeProviderPreference } from '../../../../../src/domain/ecosystem/application/UserSelectionResolver.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('V9 secondary-model runtime path', () => {
  it('retries the selected provider with the saved secondary model before provider fallback', async () => {
    const previousCwd = path.resolve(__dirname, '../../../');
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secondary-'));
    writeProviderPreference({
      projectRoot,
      providerId: 'openai',
      modelId: 'primary-model',
      secondaryModelId: 'secondary-model',
    });

    process.chdir(projectRoot);
    try {
      const runtime = asPartial(new LlmRuntimeService('openai'));
      runtime.isProviderAvailable = () => true;
      runtime.createProvider = () => ({});
      runtime.chatProvider = jest.fn(async (input: { modelName: string }) => {
        if (input.modelName === 'primary-model') throw new Error('model_not_found: primary-model');
        return { content: 'secondary ok', toolCalls: [] };
      });

      const result = await runtime.chatDetailed(
        [{ role: 'user', content: 'hello' }],
        undefined,
        { providerName: 'openai', modelName: 'primary-model', allowFallback: false },
      );

      expect(runtime.chatProvider).toHaveBeenCalledTimes(2);
      expect(runtime.chatProvider.mock.calls.map((call: unknown[]) => (call[0] as { modelName: string }).modelName)).toEqual([
        'primary-model',
        'secondary-model',
      ]);
      expect(result.modelName).toBe('secondary-model');
      expect(result.metadata).toMatchObject({
        usedSecondaryModel: true,
        secondaryModelId: 'secondary-model',
      });
      expect(result.route.fallbackUsed).toBe(true);
      expect(result.route.attempts.map((attempt) => attempt.modelName)).toEqual([
        'primary-model',
        'secondary-model',
      ]);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  it('does not retry secondary model on auth failures', async () => {
    const previousCwd = process.cwd();
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secondary-auth-'));
    writeProviderPreference({
      projectRoot,
      providerId: 'openai',
      modelId: 'primary-model',
      secondaryModelId: 'secondary-model',
    });

    process.chdir(projectRoot);
    try {
      const runtime = asPartial(new LlmRuntimeService('openai'));
      runtime.isProviderAvailable = () => true;
      runtime.createProvider = () => ({});
      runtime.chatProvider = jest.fn(async () => {
        throw new Error('Invalid API key');
      });

      await expect(
        runtime.chatDetailed(
          [{ role: 'user', content: 'hello' }],
          undefined,
          { providerName: 'openai', modelName: 'primary-model', allowFallback: false },
        ),
      ).rejects.toThrow(/api key/i);

      expect(runtime.chatProvider).toHaveBeenCalledTimes(1);
    } finally {
      process.chdir(previousCwd);
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
