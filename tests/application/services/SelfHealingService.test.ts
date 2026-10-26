import { SelfHealingService } from '../../../src/application/services/SelfHealingService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SelfHealingService', () => {
  it('extracts the command from fenced markdown even when prose comes first', async () => {
    const service = Object.create(SelfHealingService.prototype) as SelfHealingService & {
      llm: { chat: jest.Mock };
    };

    service.llm = {
      chat: jest.fn().mockResolvedValue({
        content: 'Aqui esta o comando:\n```bash\nnpm install\n```',
      }),
    };

    const result = await service.analyzeAndProposeFix(
      asPartial({
        executor: 'local',
        workspace: 'C:/repo',
        objective: 'Corrigir dependencias',
        instructions: ['npm test'],
      }),
      asPartial({
        stderr: 'npm ERR! missing dependency',
      }),
      'win32',
    );

    expect(result).toBe('npm install');
  });

  it('rejects dangerous commands suggested by the model', async () => {
    const service = Object.create(SelfHealingService.prototype) as SelfHealingService & {
      llm: { chat: jest.Mock };
    };

    service.llm = {
      chat: jest.fn().mockResolvedValue({
        content: 'rm -rf /',
      }),
    };

    const result = await service.analyzeAndProposeFix(
      asPartial({
        executor: 'local',
        workspace: 'C:/repo',
        objective: 'Corrigir ambiente',
        instructions: ['npm test'],
      }),
      asPartial({
        stderr: 'algum erro',
      }),
      'win32',
    );

    expect(result).toBeNull();
  });

  it('rejects chained commands even if they look operationally valid', async () => {
    const service = Object.create(SelfHealingService.prototype) as SelfHealingService & {
      llm: { chat: jest.Mock };
    };

    service.llm = {
      chat: jest.fn().mockResolvedValue({
        content: 'npm install && npm test',
      }),
    };

    const result = await service.analyzeAndProposeFix(
      asPartial({
        executor: 'local',
        workspace: 'C:/repo',
        objective: 'Corrigir dependencias',
        instructions: ['npm test'],
      }),
      asPartial({
        stderr: 'npm ERR! missing dependency',
      }),
      'win32',
    );

    expect(result).toBeNull();
  });
});
