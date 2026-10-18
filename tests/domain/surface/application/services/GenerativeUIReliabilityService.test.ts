import {
  GenerativeUIReliabilityService,
  type GenerativeUIErrorType,
} from '../../../../../src/domain/surface/application/services/GenerativeUIReliabilityService.js';

describe('GenerativeUIReliabilityService', () => {
  let service: GenerativeUIReliabilityService;

  beforeEach(() => {
    GenerativeUIReliabilityService.resetInstance();
    service = new GenerativeUIReliabilityService();
  });

  afterEach(() => {
    service.reset();
  });

  it('initializes with a default 100% health score and healthy status', () => {
    const summary = service.getHealthSummary();
    expect(summary.totalRenders).toBe(0);
    expect(summary.successfulRenders).toBe(0);
    expect(summary.failedRenders).toBe(0);
    expect(summary.healthScorePercentage).toBe(100);
    expect(summary.status).toBe('healthy');
    expect(summary.recentWindowSize).toBe(0);
  });

  it('records successful renders for macro templates and raw markup', () => {
    service.recordRender({
      widgetId: 'w-1',
      template: 'metric-card',
      success: true,
      isMacroTemplate: true,
    });
    service.recordRender({
      widgetId: 'w-2',
      template: 'html5-micro',
      success: true,
      isMacroTemplate: false,
    });

    const summary = service.getHealthSummary();
    expect(summary.totalRenders).toBe(2);
    expect(summary.successfulRenders).toBe(2);
    expect(summary.failedRenders).toBe(0);
    expect(summary.macroTemplateRenders).toBe(1);
    expect(summary.rawCodeRenders).toBe(1);
    expect(summary.rendersByTemplate['metric-card']).toBe(1);
    expect(summary.rendersByTemplate['html5-micro']).toBe(1);
    expect(summary.healthScorePercentage).toBe(100);
    expect(summary.status).toBe('healthy');
  });

  it('records failures categorized by error types', () => {
    const errorTypes: GenerativeUIErrorType[] = [
      'ast_syntax',
      'csp_violation',
      'timeout',
      'version_conflict',
      'rate_limit',
      'template_error',
      'render_error',
    ];

    for (const [index, errType] of errorTypes.entries()) {
      service.recordRender({
        widgetId: `err-${index}`,
        template: 'chart-view',
        success: false,
        errorType: errType,
        errorMessage: `Failure ${errType}`,
      });
    }

    const summary = service.getHealthSummary();
    expect(summary.totalRenders).toBe(errorTypes.length);
    expect(summary.failedRenders).toBe(errorTypes.length);
    for (const errType of errorTypes) {
      expect(summary.failuresByType[errType]).toBe(1);
    }
  });

  it('calculates sliding window health score dynamically', () => {
    // 9 successes, 1 failure -> 90%
    for (let i = 0; i < 9; i += 1) {
      service.recordRender({
        widgetId: `succ-${i}`,
        template: 'metric-card',
        success: true,
      });
    }
    service.recordRender({
      widgetId: 'fail-1',
      template: 'html5-micro',
      success: false,
      errorType: 'ast_syntax',
    });

    let summary = service.getHealthSummary(10);
    expect(summary.healthScorePercentage).toBe(90);
    expect(summary.status).toBe('healthy');

    // Add another failure -> 9 successes, 2 failures = 9/11 ~ 81.8% -> degraded
    service.recordRender({
      widgetId: 'fail-2',
      template: 'html5-micro',
      success: false,
      errorType: 'ast_syntax',
    });
    summary = service.getHealthSummary(11);
    expect(summary.healthScorePercentage).toBe(81.8);
    expect(summary.status).toBe('degraded');

    // Add 3 more failures -> 9 successes, 5 failures = 9/14 ~ 64.3% -> unhealthy
    for (let i = 3; i <= 5; i += 1) {
      service.recordRender({
        widgetId: `fail-${i}`,
        template: 'html5-micro',
        success: false,
        errorType: 'timeout',
      });
    }
    summary = service.getHealthSummary(14);
    expect(summary.healthScorePercentage).toBe(64.3);
    expect(summary.status).toBe('unhealthy');
  });

  it('bounds history buffer to MAX_HISTORY_CAPACITY to prevent heap growth', () => {
    for (let i = 0; i < 250; i += 1) {
      service.recordRender({
        widgetId: `w-${i}`,
        template: 'metric-card',
        success: true,
      });
    }

    const recent = service.getRecentRecords(300);
    expect(recent.length).toBe(200);
  });

  it('supports recordError convenience helper', () => {
    service.recordError('csp_violation', {
      widgetId: 'w-csp',
      template: 'html5-micro',
      message: 'Blocked external origin',
    });

    const summary = service.getHealthSummary();
    expect(summary.failedRenders).toBe(1);
    expect(summary.failuresByType.csp_violation).toBe(1);
  });

  it('maintains singleton instance and supports resetInstance', () => {
    const s1 = GenerativeUIReliabilityService.getInstance();
    const s2 = GenerativeUIReliabilityService.getInstance();
    expect(s1).toBe(s2);

    GenerativeUIReliabilityService.resetInstance();
    const s3 = GenerativeUIReliabilityService.getInstance();
    expect(s3).not.toBe(s1);
  });
});
