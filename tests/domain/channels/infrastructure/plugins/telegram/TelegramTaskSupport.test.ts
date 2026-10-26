import { config } from '../../../../../../src/shared/config/index';
import { extractTaskPayload, getDefaultWorkspace, persistTask } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramTaskSupport';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramTaskSupport', () => {
  it('extracts payloads from explicit slash commands', () => {
    expect(
      extractTaskPayload(asPartial({
        raw_message: '/run npm test',
        command_type: '/run',
      })),
    ).toBe('npm test');
  });

  it('returns the raw message for free-form tasks', () => {
    expect(
      extractTaskPayload(asPartial({
        raw_message: 'me ajude com esse projeto',
        command_type: '/task',
      })),
    ).toBe('me ajude com esse projeto');
  });

  it('resolves default workspaces by executor family', () => {
    expect(getDefaultWorkspace('/codex')).toBe(config.defaultWorkspace);
    expect(getDefaultWorkspace('/task')).toBe('core');
  });

  it('persists through TaskManager.saveTask when available', () => {
    const saveTask = jest.fn();
    const task = asPartial({ task_id: 'task-1' });

    persistTask({ saveTask }, task);

    expect(saveTask).toHaveBeenCalledWith(task);
  });
});
