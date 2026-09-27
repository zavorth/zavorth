import { DemoFlowService } from '../../src/services/DemoFlowService';

describe('DemoFlowService', () => {
  it('formats an overview with the recommended sequence', () => {
    const service = new DemoFlowService();
    const text = service.formatOverview();

    expect(text).toContain('Zavorth demo script');
    expect(text).toContain('Demo mode: inactive.');
    expect(text).toContain('/demo research');
    expect(text).toContain('/demo files');
    expect(text).toContain('/demo workflow');
    expect(text).toContain('/demo stitch');
  });

  it('formats an individual scenario', () => {
    const service = new DemoFlowService();
    const text = service.formatScenario('workflow');

    expect(text).toContain('Demo scene: Composed workflow');
    expect(text).toContain('/workflow research');
    expect(text).toContain('What to show:');
    expect(text).toContain('Support note:');
    expect(text).toContain('Success signal:');
  });

  it('returns null for unknown scenarios', () => {
    const service = new DemoFlowService();
    expect(service.formatScenario('unknown')).toBeNull();
  });

  it('formats a pitch and checklist for demos', () => {
    const service = new DemoFlowService();

    expect(service.formatPitch()).toContain('Short Zavorth pitch');
    expect(service.formatChecklist()).toContain('/demo on');
    expect(service.formatChecklist()).toContain('/demo start');
  });

  it('formats short and guided demo outputs', () => {
    const service = new DemoFlowService();

    expect(service.formatShortPresentation()).toContain('Short Zavorth presentation');
    expect(service.formatGuidedStart()).toContain('Guided sequence started.');
    expect(service.formatGuidedCompletion()).toContain('Suggested closing:');
    expect(service.formatGuidedStep(0)).toContain('Step 1/4: Web search');
    expect(service.formatGuidedStep(1)).toContain('If permission appears:');
    expect(service.formatGuidedStep(99)).toBeNull();
  });
});
