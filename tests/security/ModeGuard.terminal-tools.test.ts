import { ModeGuard, ModeGuardError } from '../../src/domain/security/ModeGuard';
import { ModeManager, OperationalMode } from '../../src/domain/security/OperationalMode';
import { MultiBackendTerminalTool } from '../../src/domain/ecosystem/tools/MultiBackendTerminalTool';

function guardIn(mode: OperationalMode): ModeGuard {
  return new ModeGuard(new ModeManager(mode));
}

describe('ModeGuard terminal tool policy', () => {
  it.each([OperationalMode.READ_ONLY, OperationalMode.WORKSPACE])(
    'blocks shell tools in %s mode',
    (mode) => {
      const guard = guardIn(mode);

      const reason = guard.getToolBlockReason('terminal_backend', { command: 'git status' });
      expect(reason).toContain('Required mode: BUILD');

      expect(() => guard.assertToolAllowed('terminal_backend', { command: 'git status' })).toThrow(
        ModeGuardError,
      );
      expect(() => guard.assertToolAllowed('terminal_backends', { command: 'dir' })).toThrow(
        ModeGuardError,
      );
    },
  );

  it('requires PRIVILEGED for destructive commands even in BUILD mode', () => {
    const guard = guardIn(OperationalMode.BUILD);

    expect(guard.getCommandBlockReason('rm -rf /')).toContain('Required mode: PRIVILEGED');
    expect(guard.getCommandBlockReason('sudo apt install x')).toContain('Required mode: PRIVILEGED');
    expect(() => guard.assertCommandAllowed('rm -rf /')).toThrow(ModeGuardError);
  });

  it('allows safe shell commands in BUILD mode', () => {
    const guard = guardIn(OperationalMode.BUILD);

    expect(guard.getCommandBlockReason('node -v')).toBeNull();
    expect(guard.getToolBlockReason('terminal_backend', { command: 'git status' })).toBeNull();
  });

  it('MultiBackendTerminalTool fails closed in WORKSPACE before spawning any shell', async () => {
    const tool = new MultiBackendTerminalTool(guardIn(OperationalMode.WORKSPACE));

    await expect(tool.execute({ command: 'echo hello' })).rejects.toThrow(ModeGuardError);
  });
});
