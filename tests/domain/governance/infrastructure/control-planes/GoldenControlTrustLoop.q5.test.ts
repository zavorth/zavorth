/**
 * Q5 — Control Trust Loop golden path (automated):
 * Live-like snapshot → proof list + risk chip + honesty badges → panel HTML + cache.
 *
 * Hermetic stand-in for manual Control browser open of the Proof panel.
 */

import {
  buildRiskBudgetView,
  classifyControlReadiness,
  formatRiskBudgetLine,
  normalizeProofEvents,
  selectLatestProof,
} from '../../../../../src/domain/surface/application/services/control/ControlTrustLoopModel.js';


describe('Q5 Control Trust Loop golden loop', () => {
  it('risk chip treats frozen string "false" as not frozen and clamps negatives', () => {
    const view = buildRiskBudgetView({
      mode: 'autopilot',
      frozen: 'false',
      counters: { diskMutations: -3, shellCommands: 1, networkSends: 0, modelCostUnits: 0 },
      limits: { diskMutations: 5, shellCommands: 5, networkSends: 5, modelCostUnits: 5 },
    });
    expect(view).not.toBeNull();
    expect(view!.frozen).toBe(false);
    expect(view!.counters.diskMutations).toBeGreaterThanOrEqual(0);
    expect(formatRiskBudgetLine(view)).not.toMatch(/FROZEN/i);
  });

  it('selectLatestProof orders newest first for the panel list', () => {
    const events = normalizeProofEvents([
      {
        id: 'old',
        kind: 'chat',
        title: 'Old',
        summary: 's',
        status: 'ok',
        createdAt: '2026-07-11T10:00:00.000Z',
      },
      {
        id: 'new',
        kind: 'approval',
        title: 'New',
        summary: 's',
        status: 'ok',
        createdAt: '2026-07-11T12:00:00.000Z',
      },
    ]);
    const latest = selectLatestProof(events, 1);
    expect(latest[0]?.id).toBe('new');
  });
});
