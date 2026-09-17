import {
  DemoFlowService,
  DemoGuideService,
  DemoModeService,
  PublicDemoContractService,
  PublicLaunchSmokeEvidenceLedgerService,
  ZavorthDailyUseScenarioTestService,
  ZavorthLiveReadinessEvidenceProofPackService,
  ZavorthProductDemoService,
  ZavorthUxRolloutEvidenceCanaryService,
} from '../services/index.js';

describe('DemoServicesFacade in devtools/services', () => {
  it('exports and resolves all demo and scenario services', () => {
    expect(typeof DemoFlowService).toBe('function');
    expect(typeof DemoGuideService).toBe('function');
    expect(typeof DemoModeService).toBe('function');
    expect(typeof PublicDemoContractService).toBe('function');
    expect(typeof PublicLaunchSmokeEvidenceLedgerService).toBe('function');
    expect(typeof ZavorthDailyUseScenarioTestService).toBe('function');
    expect(typeof ZavorthLiveReadinessEvidenceProofPackService).toBe('function');
    expect(typeof ZavorthProductDemoService).toBe('function');
    expect(typeof ZavorthUxRolloutEvidenceCanaryService).toBe('function');
  });

  it('instantiates demo services cleanly from devtools entrypoint', () => {
    const productDemo = new ZavorthProductDemoService({ env: {} });
    expect(productDemo).toBeDefined();

    const snapshot = productDemo.buildSnapshot();
    expect(snapshot).toBeDefined();
    expect(snapshot.surface).toBe('product-demo');
  });
});
