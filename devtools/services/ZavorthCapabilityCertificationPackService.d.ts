import fs from 'node:fs';
import { ProviderIntegrationRegistry } from '../../src/domain/providers/catalog/ProviderIntegrationRegistry.js';
import { type ZavorthCapabilityCertificationSnapshot } from '../../src/contracts/capability/ZavorthCapabilityCertificationPackContract.js';
import { ZavorthCliTuiPolishService } from '../../src/domain/surface/application/ZavorthCliTuiPolishService.js';
import { ZavorthControlVisualQaService } from '../../src/application/services/ZavorthControlVisualQaService.js';
import { ZavorthSkillCuratorLiveLoopService } from '../../src/domain/ecosystem/infrastructure/skills/ZavorthSkillCuratorLiveLoopService.js';
import { ZavorthSkillEcosystemPackService } from '../../src/domain/ecosystem/application/ZavorthSkillEcosystemPackService.js';
import { ZavorthMaturityService } from '../../src/application/services/ZavorthMaturityService.js';
type Runtime = {
    now?: () => Date;
    projectRoot?: string;
    env?: Record<string, string | undefined>;
    existsSync?: typeof fs.existsSync;
    readFileSync?: typeof fs.readFileSync;
    readdirSync?: typeof fs.readdirSync;
    statSync?: typeof fs.statSync;
    providerRegistry?: ProviderIntegrationRegistry;
    cliTui?: ZavorthCliTuiPolishService;
    skillEcosystem?: ZavorthSkillEcosystemPackService;
    skillCurator?: ZavorthSkillCuratorLiveLoopService;
    zavorthControlVisualQa?: ZavorthControlVisualQaService;
    maturity?: ZavorthMaturityService;
};
export declare class ZavorthCapabilityCertificationPackService {
    private readonly now;
    private readonly projectRoot;
    private readonly env;
    private readonly existsSync;
    private readonly readFileSync;
    private readonly readdirSync;
    private readonly statSync;
    private readonly providerRegistry;
    private readonly cliTui;
    private readonly skillEcosystem;
    private readonly skillCurator;
    private readonly zavorthControlVisualQa;
    private readonly maturity;
    constructor(runtime?: Runtime);
    buildSnapshot(): Promise<ZavorthCapabilityCertificationSnapshot>;
    renderText(snapshot: ZavorthCapabilityCertificationSnapshot): string;
    private scanConceptualExternalReferences;
    private scanPath;
    private hasIdentityBlocklistReference;
}
export declare const ZAVORTH_CAPABILITY_CERTIFICATION_REQUIRED_PROVIDER_ROUTES: ("alibaba-coding-plan" | "azure-foundry" | "copilot-acp" | "gmi" | "ollama-cloud" | "opencode-zen" | "qwen-oauth")[];
export {};
//# sourceMappingURL=ZavorthCapabilityCertificationPackService.d.ts.map