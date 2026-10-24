import { describe, expect, it } from '@jest/globals';
import type { ZavorthUpdateRehearsalPlan } from '../../../src/shared/runtime/updater/ZavorthResilientUpdateSupervisor';
import { ZavorthResilientUpdateSupervisor } from '../../../src/shared/runtime/updater/ZavorthResilientUpdateSupervisor';;

describe('ZavorthResilientUpdateSupervisor - Versioned Update Rehearsal', () => {
  it('rehearses a fully compatible update plan and returns a verifiable receipt', async () => {
    const supervisor = new ZavorthResilientUpdateSupervisor({ currentVersion: '2.0.0' });

    const plan: ZavorthUpdateRehearsalPlan = {
      targetCoreVersion: '2.1.0',
      plugins: [
        {
          pluginId: 'plugin-analytics',
          currentVersion: '1.0.0',
          targetVersion: '1.2.0',
          minCoreVersion: '2.0.0',
          maxCoreVersion: '2.5.0',
          compatible: true,
          issues: [],
        },
        {
          pluginId: 'plugin-whatsapp',
          currentVersion: '1.5.0',
          targetVersion: '1.6.0',
          minCoreVersion: '2.1.0',
          compatible: true,
          issues: [],
        },
      ],
      migrations: [
        {
          migrationId: 'm001-add-session-affinity',
          sourceVersion: '2.0.0',
          targetVersion: '2.1.0',
          status: 'ok',
        },
      ],
    };

    const receipt = await supervisor.rehearseUpdate(plan);

    expect(receipt.receiptArtifactKind).toBe('update.rehearsal.receipt');
    expect(receipt.passed).toBe(true);
    expect(receipt.readyToApply).toBe(true);
    expect(receipt.currentCoreVersion).toBe('2.0.0');
    expect(receipt.targetCoreVersion).toBe('2.1.0');
    expect(receipt.plugins).toHaveLength(2);
    expect(receipt.plugins.every((p) => p.compatible)).toBe(true);
    expect(receipt.issues).toHaveLength(0);
    expect(typeof receipt.durationMs).toBe('number');
  });

  it('detects incompatible plugin version matrix during rehearsal without applying changes', async () => {
    const supervisor = new ZavorthResilientUpdateSupervisor({ currentVersion: '2.0.0' });

    const plan: ZavorthUpdateRehearsalPlan = {
      targetCoreVersion: '3.0.0',
      plugins: [
        {
          pluginId: 'plugin-legacy-bridge',
          currentVersion: '1.0.0',
          targetVersion: '1.0.0',
          maxCoreVersion: '2.9.9', // Breaks on core 3.0.0
          compatible: true,
          issues: [],
        },
      ],
    };

    const receipt = await supervisor.rehearseUpdate(plan);

    expect(receipt.passed).toBe(false);
    expect(receipt.readyToApply).toBe(false);
    expect(receipt.issues.length).toBeGreaterThan(0);
    expect(receipt.issues[0]).toContain("requires core <= 2.9.9, but target is 3.0.0");
    expect(receipt.plugins[0].compatible).toBe(false);
  });

  it('detects migration conflicts during rehearsal', async () => {
    const supervisor = new ZavorthResilientUpdateSupervisor({ currentVersion: '2.0.0' });

    const plan: ZavorthUpdateRehearsalPlan = {
      targetCoreVersion: '2.2.0',
      migrations: [
        {
          migrationId: 'm002-schema-rewrite',
          sourceVersion: '2.0.0',
          targetVersion: '2.2.0',
          status: 'conflict',
          notes: 'Unresolved table lock conflict on audit_log',
        },
      ],
    };

    const receipt = await supervisor.rehearseUpdate(plan);

    expect(receipt.passed).toBe(false);
    expect(receipt.readyToApply).toBe(false);
    expect(receipt.issues[0]).toContain("Migration conflict in 'm002-schema-rewrite'");
    expect(receipt.issues[0]).toContain("Unresolved table lock conflict on audit_log");
  });
});
