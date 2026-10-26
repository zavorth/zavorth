/**
 * SecurityTierGuard characterization (the Phase 4 cutover contract).
 *
 * History: this suite began as an exhaustive equivalence proof against the
 * legacy ModeGuard — every operation, classified tool, command pattern and
 * request shape, across all four tiers, both guards on one lockstep source.
 * The legacy guard passed that matrix, was deleted, and the matrix's
 * conclusions became the pinned expectations below: the permanent behavioral
 * contract of the tier guard the whole system enforces through.
 */
import { describe, expect, it } from '@jest/globals';
import {
  SecurityTierGuard,
  SecurityTierGuardError,
  minimumTierFor,
} from '../../../src/domain/security/SecurityTierGuard.js';
import { SecurityTier } from '../../../packages/code/shared/src/modes/SecurityTier.ts.js';

const ALL_TIERS: SecurityTier[] = [
  SecurityTier.ReadOnly,
  SecurityTier.Workspace,
  SecurityTier.Execute,
  SecurityTier.Privileged,
];

const TIER_ORDER: Readonly<Record<SecurityTier, number>> = {
  [SecurityTier.ReadOnly]: 0,
  [SecurityTier.Workspace]: 1,
  [SecurityTier.Execute]: 2,
  [SecurityTier.Privileged]: 3,
};

const ALL_OPERATIONS = [
  'read', 'list', 'search', 'analyze',
  'write_file', 'create_file', 'edit_file', 'mkdir',
  'exec', 'build', 'npm', 'install', 'script',
  'delete', 'overwrite', 'sudo', 'network', 'rm', 'format',
  // Out-of-table values fail closed at the highest tier:
  'privileged', 'unknown-op', '',
];

const EXPECTED_MINIMUM_TIER: Record<string, SecurityTier> = {
  read: SecurityTier.ReadOnly,
  list: SecurityTier.ReadOnly,
  search: SecurityTier.ReadOnly,
  analyze: SecurityTier.ReadOnly,
  write_file: SecurityTier.Workspace,
  create_file: SecurityTier.Workspace,
  edit_file: SecurityTier.Workspace,
  mkdir: SecurityTier.Workspace,
  exec: SecurityTier.Execute,
  build: SecurityTier.Execute,
  npm: SecurityTier.Execute,
  install: SecurityTier.Execute,
  script: SecurityTier.Execute,
  delete: SecurityTier.Privileged,
  overwrite: SecurityTier.Privileged,
  sudo: SecurityTier.Privileged,
  network: SecurityTier.Privileged,
  rm: SecurityTier.Privileged,
  format: SecurityTier.Privileged,
  privileged: SecurityTier.Privileged,
  'unknown-op': SecurityTier.Privileged,
  '': SecurityTier.Privileged,
};

const blocked = (reason: string | null): boolean => reason !== null;

function guardAt(tier: SecurityTier): SecurityTierGuard {
  return new SecurityTierGuard(() => tier);
}

describe('SecurityTierGuard (characterization — the proven contract)', () => {
  it('minimum tier table is exactly the proven one, failing closed on unknowns', () => {
    for (const operation of ALL_OPERATIONS) {
      expect([operation, minimumTierFor(operation)]).toEqual(
        [operation, EXPECTED_MINIMUM_TIER[operation]],
      );
    }
  });

  it('operation gating follows the tier rank for every operation at every tier', () => {
    for (const tier of ALL_TIERS) {
      const guard = guardAt(tier);
      for (const operation of ALL_OPERATIONS) {
        const required = EXPECTED_MINIMUM_TIER[operation];
        const shouldBlock = TIER_ORDER[tier] < TIER_ORDER[required];
        expect([operation, tier, blocked(guard.getOperationBlockReason(operation))]).toEqual(
          [operation, tier, shouldBlock],
        );
      }
    }
  });

  it('tool classification gates every classified tool exactly as proven', () => {
    // Command tools: exec tier for a plain command, privileged for sudo/rm.
    expect(guardAt(SecurityTier.Workspace).getToolBlockReason('bash', { command: 'echo hi' })).not.toBeNull();
    expect(guardAt(SecurityTier.Execute).getToolBlockReason('bash', { command: 'echo hi' })).toBeNull();
    expect(guardAt(SecurityTier.Execute).getToolBlockReason('bash', { command: 'sudo reboot' })).not.toBeNull();
    // Write tools: workspace tier.
    expect(guardAt(SecurityTier.ReadOnly).getToolBlockReason('write_file')).not.toBeNull();
    expect(guardAt(SecurityTier.Workspace).getToolBlockReason('write_file')).toBeNull();
    // Privileged tools are an absolute block — even the highest tier never
    // lets sudo/delete tools through the executor plane (fail-closed).
    expect(guardAt(SecurityTier.Privileged).getToolBlockReason('sudo')).not.toBeNull();
    // Unclassified tools are not tool-gated (operation gating still applies).
    expect(guardAt(SecurityTier.ReadOnly).getToolBlockReason('read_file')).toBeNull();
  });

  it('command classification is the proven defense-in-depth', () => {
    const guard = guardAt(SecurityTier.Execute);
    expect(guard.getCommandBlockReason('echo hi')).toBeNull();
    expect(guard.getCommandBlockReason('node -v')).toBeNull();
    // Privileged and destructive patterns are absolute blocks at every tier.
    for (const tier of ALL_TIERS) {
      const g = guardAt(tier);
      expect(g.getCommandBlockReason('sudo reboot')).not.toBeNull();
      expect(g.getCommandBlockReason('rm -rf /')).not.toBeNull();
    }
    // Plain commands still need the execute tier.
    expect(guardAt(SecurityTier.Workspace).getCommandBlockReason('echo hi')).not.toBeNull();
    expect(guardAt(SecurityTier.Execute).getCommandBlockReason('echo hi')).toBeNull();
    // Empty commands never gate.
    expect(guardAt(SecurityTier.ReadOnly).getCommandBlockReason('')).toBeNull();
    expect(guardAt(SecurityTier.ReadOnly).getCommandBlockReason('   ')).toBeNull();
  });

  it('request validation skips dry runs and blocks the first dangerous instruction', () => {
    const guard = guardAt(SecurityTier.Workspace);
    expect(guard.getRequestBlockReason({ instructions: [], dry_run: true })).toBeNull();
    expect(guard.getRequestBlockReason({ instructions: ['sudo reboot'], dry_run: true })).toBeNull();
    expect(guard.getRequestBlockReason({ instructions: ['echo hi'] })).not.toBeNull();
    expect(guard.getRequestBlockReason({ instructions: [] })).toBeNull();
    expect(() => guard.assertRequestAllowed({ instructions: ['rm x'], dry_run: false })).toThrow(
      SecurityTierGuardError,
    );
  });

  it('assert* methods throw the typed error with the proven field contract', () => {
    const guard = guardAt(SecurityTier.Workspace);
    let caught: unknown;
    try {
      guard.assertToolAllowed('bash');
    } catch (error) {
      caught = error;
    }
    const guardError = caught as SecurityTierGuardError;
    expect(guardError).toBeInstanceOf(SecurityTierGuardError);
    expect(guardError.code).toBe('TIER_INSUFFICIENT');
    expect(guardError.currentTier).toBe(SecurityTier.Workspace);
    expect(guardError.requiredTier).toBe(SecurityTier.Execute);
    expect(() => guard.assertCommandAllowed('echo hi')).toThrow(SecurityTierGuardError);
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
