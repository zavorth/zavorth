import { type ZavorthSetupDemoReadinessSnapshot } from '../../src/contracts/core/ZavorthSetupDemoReadinessContract.js';
export type ZavorthSetupDemoReadinessRuntime = {
    now?: () => Date;
};
export declare class ZavorthSetupDemoReadinessService {
    private readonly now;
    constructor(runtime?: ZavorthSetupDemoReadinessRuntime);
    buildSnapshot(): ZavorthSetupDemoReadinessSnapshot;
    renderText(snapshot?: ZavorthSetupDemoReadinessSnapshot): string;
}
//# sourceMappingURL=ZavorthSetupDemoReadinessService.d.ts.map