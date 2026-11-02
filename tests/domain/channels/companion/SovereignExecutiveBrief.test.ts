import {
  SovereignExecutiveBriefService,
  getGlobalExecutiveBriefService,
  type ExecutiveBriefReport,
} from '../../../../src/domain/channels/companion/application/services/SovereignExecutiveBriefService.js';

describe('SovereignExecutiveBriefService - Daily Proactive Executive Brief', () => {
  let briefService: SovereignExecutiveBriefService;

  beforeEach(() => {
    briefService = new SovereignExecutiveBriefService();
  });

  it('generates a structured executive brief report', async () => {
    const report: ExecutiveBriefReport = await briefService.generateBrief();

    expect(report.generatedAt).toBeTruthy();
    expect(report.greeting).toMatch(/Good (morning|afternoon|evening), Operator\./);
    expect(['stable', 'watch', 'action-needed']).toContain(report.posture);
    expect(report.headline).toBeTruthy();
    expect(report.operationalHighlights.length).toBeGreaterThanOrEqual(2);
    expect(report.systemHealth.totalChecks).toBeGreaterThan(0);
  });

  it('formats visual markdown summary with actionable directives', async () => {
    const report = await briefService.generateBrief();

    expect(report.formattedSummary).toContain('# ☀️ Zavorth Daily Executive Brief');
    expect(report.formattedSummary).toContain('### 📌 Headline');
    expect(report.formattedSummary).toContain('### ⚡ Operational Highlights');
    expect(report.formattedSummary).toContain('### 🎯 Priority Directives & Actions');
  });

  it('generates clean concise TTS voice script for read-aloud (< 60s)', async () => {
    const report = await briefService.generateBrief();

    expect(report.ttsVoiceScript).toContain('Here is your executive brief.');
    expect(report.ttsVoiceScript).toContain(report.posture);
    expect(report.ttsVoiceScript.length).toBeLessThan(500); // Bounded length for natural TTS
  });
});
