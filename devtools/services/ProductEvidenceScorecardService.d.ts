import type { ProductEvidenceClaimManifest, ProductEvidenceExecution, ProductEvidenceScorecardResult } from '../contracts/ProductEvidenceScorecardContract.js';
export declare class ProductEvidenceScorecardService {
    private readonly now;
    constructor(now?: () => Date);
    build(input: {
        claims: ProductEvidenceClaimManifest[];
        executions: ProductEvidenceExecution[];
        locale?: string;
    }): ProductEvidenceScorecardResult;
    render(result: ProductEvidenceScorecardResult): string;
    private evaluateClaim;
    private localizeClaim;
}
//# sourceMappingURL=ProductEvidenceScorecardService.d.ts.map