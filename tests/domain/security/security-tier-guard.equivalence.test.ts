/**
 * SecurityTierGuard ⇄ ModeGuard equivalence proof (MIGRATION-MAP step 3).
 *
 * The legacy ModeGuard can be deleted ONLY when the SecurityTierGuard is
 * proven to enforce exactly the same policy. This suite is that proof: an
 * exhaustive behavioral matrix over every operation, every classified tool,
 * every command pattern and every request shape, across all four tiers,
 * with both guards reading the SAME tier source in lockstep (mirroring the
 * dual-write). No waiting period — equivalence is pinned here.
 *
 * When the legacy system is deleted, the legacy half of each comparison
 * goes with it; the hardcoded expectations that remain become the
 * characterization suite for the SecurityTierGuard.
 */
import { describe, expect, it } from '@jest/globals';
import { ModeManager, OperationalMode } from '../../../src/domain/security/OperationalMode.js';
import { ModeGuard, ModeGuardError } from '../../../src/domain/security/ModeGuard.js';
import {
  SecurityTierGuard,
  SecurityTierGuardError,
  minimumTierFor,
} from '../../../src/domain/security/SecurityTierGuard.js';
import { legacyToTier } from '../../../src/domain/modes/integration/OperationalModeBridge.js';
import { SecurityTier } from '../../../src/domain/modes/SecurityTier.js';

const ALL_MODES: OperationalMode[] = [
  OperationalMode.READ_ONLY,
  OperationalMode.WORKSPACE,
  OperationalMode.BUILD,
  OperationalMode.PRIVILEGED,
];

/** Every operation key the legacy minimumModeFor table ever answered. */
const ALL_OPERATIONS = [
  'read', 'list', 'search', 'analyze',
  'write_file', 'create_file', 'edit_file', 'mkdir',
  'exec', 'build', 'npm', 'install', 'script',
  'delete', 'overwrite', 'sudo', 'network', 'rm', 'format',
  // Out-of-table values must fail closed identically:
  'privileged', 'unknown-op', '',
];

/** Every tool name in the three classification sets, plus the edges. */
const ALL_TOOLS = [
  // COMMAND_TOOLS
  'terminal', 'terminal_backend', 'terminal_backends', 'shell', 'shell_exec',
  'shell_command', 'run_command', 'execute_command', 'execute_shell',
  'local_shell', 'bash', 'zsh', 'powershell', 'cmd', 'pty',
  'codex', 'codex_cli', 'gemini_cli', 'external_executor',
  // WRITE_TOOLS
  'write_file', 'create_file', 'edit_file', 'apply_patch',
  'file_write', 'workspace_write', 'mkdir', 'create_directory',
  // PRIVILEGED_TOOLS
  'delete_file', 'remove_file', 'delete_directory', 'sudo',
  'format_disk', 'registry_write', 'system_service',
  // Edges: unclassified, case-variant, empty
  'read_file', 'grep', 'BASH', '', '  bash  ',
];

/** Args variants a command tool may carry. */
const ALL_ARGS: Array<Record<string, unknown> | null | undefined> = [
  undefined,
  null,
  {},
  { command: 'echo hi' },
  { cmd: 'rm -rf /' },
  { script: 'sudo reboot' },
];

/** Commands hitting the privileged pattern, the delete pattern, or neither. */
const ALL_COMMANDS = [
  // PRIVILEGED_COMMAND_PATTERN hits
  'sudo apt install x', 'doas ls', 'runas /user:a cmd', 'shutdown now', 'reboot',
  'mkfs.ext4 /dev/sda', 'fdisk /dev/sda', 'diskpart', 'format d:', 'FORMAT.COM',
  'reg delete HKLM\\X', 'net user admin pw', 'takeown /f x', 'icacls x',
  // DELETE_COMMAND_PATTERN hits
  'rm -rf /', 'del file.txt', 'erase x.txt', 'rmdir dir', 'rd /s q',
  // Plain commands (no pattern, still gated by the exec tier)
  'echo hi', 'ls -la', 'node --version', 'npm test', 'git status',
  // Edges
  '', '   ',
];

const ALL_REQUESTS: Array<{ instructions: string[]; dry_run?: boolean }> = [
  { instructions: [] },
  { instructions: ['echo hi'] },
  { instructions: ['ls -la', 'git status'] },
  { instructions: ['sudo reboot'] },
  { instructions: ['echo hi', 'rm -rf /'] },
  { instructions: ['sudo reboot'], dry_run: true },
  { instructions: ['rm -rf /'], dry_run: true },
];

/**
 * Lockstep tier source: sets the legacy ModeManager and the modern provider
 * together, exactly like the production dual-write does, so any divergence
 * between the guards is a divergence of the GUARDS, never of the source.
 */
function buildGuards(): {
  setTier: (mode: OperationalMode) => void;
  legacy: ModeGuard;
  modern: SecurityTierGuard;
} {
  const modeManager = new ModeManager(OperationalMode.WORKSPACE, null);
  const legacy = new ModeGuard(modeManager);
  let tier: SecurityTier = legacyToTier(modeManager.getMode());
  const modern = new SecurityTierGuard(() => tier);
  return {
    legacy,
    modern,
    setTier: (mode) => {
      modeManager.setMode(mode);
      tier = legacyToTier(modeManager.getMode());
    },
  };
}

const blocked = (reason: string | null): boolean => reason !== null;

describe('SecurityTierGuard ⇄ ModeGuard equivalence (exhaustive)', () => {
  it('minimum tier table matches the legacy table on every operation', () => {
    for (const operation of ALL_OPERATIONS) {
      expect(minimumTierFor(operation)).toBe(
        legacyToTier(ModeManager.minimumModeFor(operation)),
      );
    }
  });

  it('operation checks agree across every operation and every tier', () => {
    const { legacy, modern, setTier } = buildGuards();
    for (const mode of ALL_MODES) {
      setTier(mode);
      for (const operation of ALL_OPERATIONS) {
        const legacyReason = legacy.getOperationBlockReason(operation);
        const modernReason = modern.getOperationBlockReason(operation);
        expect([operation, mode, blocked(modernReason)]).toEqual(
          [operation, mode, blocked(legacyReason)],
        );
      }
    }
  });

  it('tool checks agree across every tool, args variant and tier', () => {
    const { legacy, modern, setTier } = buildGuards();
    for (const mode of ALL_MODES) {
      setTier(mode);
      for (const tool of ALL_TOOLS) {
        for (const args of ALL_ARGS) {
          const legacyReason = legacy.getToolBlockReason(tool, args);
          const modernReason = modern.getToolBlockReason(tool, args);
          expect([tool, JSON.stringify(args ?? null), mode, blocked(modernReason)]).toEqual(
            [tool, JSON.stringify(args ?? null), mode, blocked(legacyReason)],
          );
        }
      }
    }
  });

  it('command checks agree across every command pattern and tier', () => {
    const { legacy, modern, setTier } = buildGuards();
    for (const mode of ALL_MODES) {
      setTier(mode);
      for (const command of ALL_COMMANDS) {
        const legacyReason = legacy.getCommandBlockReason(command);
        const modernReason = modern.getCommandBlockReason(command);
        expect([command, mode, blocked(modernReason)]).toEqual(
          [command, mode, blocked(legacyReason)],
        );
      }
    }
  });

  it('request checks agree across every request shape and tier', () => {
    const { legacy, modern, setTier } = buildGuards();
    for (const mode of ALL_MODES) {
      setTier(mode);
      for (const request of ALL_REQUESTS) {
        const legacyReason = legacy.getRequestBlockReason(request);
        const modernReason = modern.getRequestBlockReason(request);
        expect([JSON.stringify(request), mode, blocked(modernReason)]).toEqual(
          [JSON.stringify(request), mode, blocked(legacyReason)],
        );
      }
    }
  });

  it('assert* methods throw for exactly the same inputs', () => {
    const { legacy, modern, setTier } = buildGuards();
    for (const mode of ALL_MODES) {
      setTier(mode);
      for (const request of ALL_REQUESTS) {
        const legacyThrown = (() => {
          try { legacy.assertRequestAllowed(request); return null; } catch (e) { return e; }
        })();
        const modernThrown = (() => {
          try { modern.assertRequestAllowed(request); return null; } catch (e) { return e; }
        })();
        expect([JSON.stringify(request), mode, modernThrown === null]).toEqual(
          [JSON.stringify(request), mode, legacyThrown === null],
        );
      }
      for (const tool of ['bash', 'write_file', 'sudo', 'read_file']) {
        for (const args of ALL_ARGS) {
          const legacyThrown = (() => {
            try { legacy.assertToolAllowed(tool, args); return null; } catch (e) { return e; }
          })();
          const modernThrown = (() => {
            try { modern.assertToolAllowed(tool, args); return null; } catch (e) { return e; }
          })();
          expect([tool, JSON.stringify(args ?? null), mode, modernThrown === null]).toEqual(
            [tool, JSON.stringify(args ?? null), mode, legacyThrown === null],
          );
        }
      }
      for (const command of ALL_COMMANDS) {
        const legacyThrown = (() => {
          try { legacy.assertCommandAllowed(command); return null; } catch (e) { return e; }
        })();
        const modernThrown = (() => {
          try { modern.assertCommandAllowed(command); return null; } catch (e) { return e; }
        })();
        expect([command, mode, modernThrown === null]).toEqual(
          [command, mode, legacyThrown === null],
        );
      }
    }
  });

  it('thrown errors carry equivalent typed fields (tier-mapped)', () => {
    const { legacy, modern, setTier } = buildGuards();
    setTier(OperationalMode.WORKSPACE);
    // 'bash' with no command → exec blocked at workspace.
    const legacyError = (() => {
      try { legacy.assertToolAllowed('bash'); } catch (e) { return e as ModeGuardError; }
      throw new Error('legacy guard did not throw');
    })();
    const modernError = (() => {
      try { modern.assertToolAllowed('bash'); } catch (e) { return e as SecurityTierGuardError; }
      throw new Error('modern guard did not throw');
    })();
    expect(legacyError).toBeInstanceOf(ModeGuardError);
    expect(modernError).toBeInstanceOf(SecurityTierGuardError);
    expect(legacyError.code).toBe('MODE_INSUFFICIENT');
    expect(modernError.code).toBe('TIER_INSUFFICIENT');
    expect(modernError.currentTier).toBe(legacyToTier(legacyError.currentMode));
    expect(modernError.requiredTier).toBe(legacyToTier(legacyError.requiredMode));
  });

  it('defense-in-depth holds: privileged tier still classifies, restricted tiers fail closed', () => {
    const { modern, setTier } = buildGuards();

    setTier(OperationalMode.READ_ONLY);
    expect(modern.getCommandBlockReason('echo hi')).not.toBeNull();
    expect(modern.getToolBlockReason('write_file')).not.toBeNull();
    expect(modern.getToolBlockReason('read_file')).toBeNull();

    setTier(OperationalMode.WORKSPACE);
    expect(modern.getCommandBlockReason('echo hi')).not.toBeNull();
    expect(modern.getToolBlockReason('write_file')).toBeNull();

    setTier(OperationalMode.BUILD);
    expect(modern.getCommandBlockReason('echo hi')).toBeNull();
    expect(modern.getCommandBlockReason('sudo reboot')).not.toBeNull();
    expect(modern.getCommandBlockReason('rm x.txt')).not.toBeNull();
    expect(modern.getToolBlockReason('bash', { command: 'sudo reboot' })).not.toBeNull();

    setTier(OperationalMode.PRIVILEGED);
    // The privileged command/tool patterns are ABSOLUTE policy blocks: even
    // the highest tier never lets sudo/rm through the executor plane —
    // fail-closed by design, identical to the legacy guard (the equivalence
    // matrix above proves both block these at every tier).
    expect(modern.getCommandBlockReason('sudo reboot')).not.toBeNull();
    expect(modern.getCommandBlockReason('rm x.txt')).not.toBeNull();
    expect(modern.getToolBlockReason('sudo')).not.toBeNull();
    // Plain commands do open at the execute tier and above:
    expect(modern.getCommandBlockReason('echo hi')).toBeNull();
    expect(modern.getToolBlockReason('bash', { command: 'echo hi' })).toBeNull();
    // The tier-gated operation path opens fully at privileged:
    expect(modern.getOperationBlockReason('privileged')).toBeNull();
    expect(modern.getOperationBlockReason('delete')).toBeNull();
  });

  it('reads the tier live from the provider — a tier change re-arms the guard', () => {
    let tier = SecurityTier.Workspace;
    const guard = new SecurityTierGuard(() => tier);
    expect(guard.getOperationBlockReason('exec')).not.toBeNull();
    tier = SecurityTier.Execute;
    expect(guard.getOperationBlockReason('exec')).toBeNull();
    expect(guard.getTier()).toBe(SecurityTier.Execute);
  });
});
