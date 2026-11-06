import { SecurityTierGuard, SecurityTierGuardError } from '../../src/domain/security/SecurityTierGuard.js';
import { SecurityTier } from '../../packages/code/shared/src/modes/SecurityTier.js';
import { MultiBackendTerminalTool } from '../../src/domain/ecosystem/tools/MultiBackendTerminalTool.js';

function guardIn(tier: SecurityTier): SecurityTierGuard {
  return new SecurityTierGuard(() => tier);
}

describe('SecurityTierGuard terminal tool policy', () => {
  it.each([SecurityTier.ReadOnly, SecurityTier.Workspace])(
    'blocks shell tools at the %s tier',
    (tier) => {
      const guard = guardIn(tier);

      const reason = guard.getToolBlockReason('terminal_backend', { command: 'git status' });
      expect(reason).toContain('Required tier: execute');

      expect(() => guard.assertToolAllowed('terminal_backend', { command: 'git status' })).toThrow(
        SecurityTierGuardError,
      );
      expect(() => guard.assertToolAllowed('terminal_backends', { command: 'dir' })).toThrow(
        SecurityTierGuardError,
      );
    },
  );

  it('requires privileged for destructive commands even at the execute tier', () => {
    const guard = guardIn(SecurityTier.Execute);

    expect(guard.getCommandBlockReason('rm -rf /')).toContain('Required tier: privileged');
    expect(guard.getCommandBlockReason('sudo apt install x')).toContain('Required tier: privileged');
    expect(() => guard.assertCommandAllowed('rm -rf /')).toThrow(SecurityTierGuardError);
  });

  it('allows safe shell commands at the execute tier', () => {
    const guard = guardIn(SecurityTier.Execute);

    expect(guard.getCommandBlockReason('node -v')).toBeNull();
    expect(guard.getToolBlockReason('terminal_backend', { command: 'git status' })).toBeNull();
  });

  it('MultiBackendTerminalTool fails closed at workspace before spawning any shell', async () => {
    const tool = new MultiBackendTerminalTool(guardIn(SecurityTier.Workspace));

    const result = await tool.execute({ command: 'echo hello' });
    expect(result).toContain('Security tier violation');
    expect(result).toContain('Current tier: workspace');
    expect(result).toContain('Required tier: execute');
  });
});
