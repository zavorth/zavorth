import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from '@jest/globals';
import { evaluateRealDashboardWidget } from '../../src/domain/execution/application/services/scheduler/DashboardTelemetryEvaluator.js';
import {
  compileMarkdownToSlideDeck,
  evaluateSlideLayoutSelfCheck,
  SLIDE_CANVAS_WIDTH,
  SLIDE_CANVAS_HEIGHT,
} from '../../src/domain/studio/application/SlideDeckCompilerService.js';

describe('Etapa 5: Real Dashboard Telemetry & Slide Self-Check', () => {
  it('computes real local plugin & model usage metrics and never invents fake numbers when empty', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-etapa5-'));
    try {
      const dataDir = path.join(tmp, 'data');
      const stateDir = path.join(dataDir, 'desktop-state');
      fs.mkdirSync(path.join(tmp, 'plugins', 'alpha-plugin'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'plugins', 'beta-plugin'), { recursive: true });
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(
        path.join(stateDir, 'plugin-toggles.json'),
        JSON.stringify({ 'beta-plugin': false }),
        'utf8',
      );

      const emptyModels = evaluateRealDashboardWidget({
        kind: 'bars',
        title: 'Model Usage',
        source: 'model-usage',
        workspaceRoot: tmp,
        dataDir,
      });
      expect(emptyModels.data).toEqual([]);
      expect(emptyModels.note).toMatch(/No recorded model calls/i);

      fs.writeFileSync(
        path.join(stateDir, 'usage-metrics.json'),
        JSON.stringify({ 'claude-3-7-sonnet': 14, 'gemini-2-5-pro': 9 }),
        'utf8',
      );
      const liveModels = evaluateRealDashboardWidget({
        kind: 'bars',
        title: 'Model Usage',
        source: 'model-usage',
        workspaceRoot: tmp,
        dataDir,
      });
      expect(liveModels.data?.map((d) => [d.label, d.value])).toEqual([
        ['claude-3-7-sonnet', 14],
        ['gemini-2-5-pro', 9],
      ]);

      const pluginsSpec = evaluateRealDashboardWidget({
        kind: 'kpi',
        title: 'Workspace Plugins',
        source: 'workspace-plugins',
        workspaceRoot: tmp,
        dataDir,
      });
      expect(pluginsSpec.value).toBe('1/2');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('compiles Markdown presentations and flags layout overflow/overlap via self-check', () => {
    const deck = compileMarkdownToSlideDeck(
      '# Launch Plan\n\n- Ship Etapa 5\n- Zero fake data\n\n---\n\n# Security\n\nAll links signed with HMAC.',
      'Q4 Plan',
    );
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0]?.title).toBe('Launch Plan');

    const cleanReport = evaluateSlideLayoutSelfCheck(deck);
    expect(cleanReport.ok).toBe(true);
    expect(cleanReport.issueCount).toBe(0);

    const brokenReport = evaluateSlideLayoutSelfCheck({
      ...deck,
      slides: [
        {
          id: 'broken-1',
          title: 'Broken',
          elements: [
            { id: 'a', kind: 'heading', x: 100, y: 100, width: 1900, height: 120, text: 'Overflow' },
            { id: 'b', kind: 'text', x: 120, y: 120, width: 400, height: 100, text: 'Overlap' },
          ],
        },
      ],
      width: SLIDE_CANVAS_WIDTH,
      height: SLIDE_CANVAS_HEIGHT,
    });
    expect(brokenReport.ok).toBe(false);
    expect(brokenReport.issues.some((i) => i.kind === 'canvas-overflow')).toBe(true);
    expect(brokenReport.issues.some((i) => i.kind === 'overlap')).toBe(true);
  });
});
