"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("../services/index.js");
describe('DemoServicesFacade in devtools/services', () => {
    it('exports and resolves all demo and scenario services', () => {
        expect(typeof index_js_1.PublicDemoContractService).toBe('function');
        expect(typeof index_js_1.PublicLaunchSmokeEvidenceLedgerService).toBe('function');
        expect(typeof index_js_1.ZavorthDailyUseScenarioTestService).toBe('function');
        expect(typeof index_js_1.ZavorthLiveReadinessEvidenceProofPackService).toBe('function');
        expect(typeof index_js_1.ZavorthProductDemoService).toBe('function');
        expect(typeof index_js_1.ZavorthUxRolloutEvidenceCanaryService).toBe('function');
    });
    it('instantiates demo services cleanly from devtools entrypoint', () => {
        const productDemo = new index_js_1.ZavorthProductDemoService({ env: {} });
        expect(productDemo).toBeDefined();
        const snapshot = productDemo.buildSnapshot();
        expect(snapshot).toBeDefined();
        expect(snapshot.surface).toBe('product-demo');
    });
});
//# sourceMappingURL=DemoServicesFacade.test.js.map