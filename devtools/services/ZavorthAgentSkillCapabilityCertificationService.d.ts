import { type ZavorthLargeSkillAbsorptionSourceInput } from '../../src/contracts/native/ZavorthLargeSkillAbsorptionContract.js';
import type { SkillMetadata } from '../../src/domain/ecosystem/skills/CanonicalSkillLoader.js';
import { ZavorthSubagentRuntimeService } from '../../src/domain/execution/agents/ZavorthSubagentRuntimeService.js';
import { ZavorthNaturalInvocationRouter } from '../../src/domain/gateway/application/ZavorthNaturalInvocationRouter.js';
import { ZavorthSkillAbsorptionMaterializationService } from '../../src/domain/ecosystem/application/ZavorthSkillAbsorptionMaterializationService.js';
export declare const ZAVORTH_AGENT_SKILL_CAPABILITY_CERTIFICATION_VERSION: "2026-05-10.agent-skill-capability-certification-gate-9";
export type ZavorthAgentSkillCapabilityFeatureId = 'explicit_spawn' | 'live_concurrent_workers' | 'auto_live_subagent_selection' | 'spawn_by_skill_request' | 'internal_spawn' | 'thread_or_session_binding' | 'wait_and_summarize' | 'cancel' | 'natural_skills' | 'large_absorption' | 'governed_import' | 'approved_live_use_gate' | 'cross_surface_channels' | 'cli_commands' | 'zavorthControl_projection' | 'policy_broker_everywhere' | 'prompt_injection_and_hostile_skill_block';
export type ZavorthAgentSkillCapabilityStatus = 'passed' | 'attention' | 'blocked';
export type ZavorthAgentSkillCapabilityMatrixEntry = {
    id: ZavorthAgentSkillCapabilityFeatureId;
    label: string;
    status: ZavorthAgentSkillCapabilityStatus;
    zavorthEvidence: string;
    nativeChannelRuntimeEvidence: string;
    nativeCodingHarnessEvidence: string;
};
export type ZavorthAgentSkillCapabilitySnapshot = {
    generatedAt: string;
    contractVersion: typeof ZAVORTH_AGENT_SKILL_CAPABILITY_CERTIFICATION_VERSION;
    source: 'ZavorthAgentSkillCapabilityCertificationService';
    status: ZavorthAgentSkillCapabilityStatus;
    matrix: ZavorthAgentSkillCapabilityMatrixEntry[];
    smoke: {
        explicitSubagentStatus: string;
        liveSubagentStatus: string;
        naturalSubagentStatus: string;
        naturalSkillStatus: string;
        absorptionStatus: string;
        materializationStatus: string;
    };
    summary: {
        features: number;
        passed: number;
        attention: number;
        blocked: number;
        safeMocksUsed: true;
        workspaceMutationPerformed: false;
        externalIoPerformed: false;
    };
    commands: {
        check: 'npm run zavorth:agent-skill-capability-certification:check --silent';
        workspace: 'npm run workspace:check';
    };
};
type Runtime = {
    now?: () => Date;
    subagentRuntime?: Pick<ZavorthSubagentRuntimeService, 'execute'>;
    naturalRouter?: Pick<ZavorthNaturalInvocationRouter, 'plan'>;
    materializationService?: Pick<ZavorthSkillAbsorptionMaterializationService, 'buildSnapshot'>;
};
export type ZavorthAgentSkillCapabilityCertificationInput = {
    sources?: ZavorthLargeSkillAbsorptionSourceInput[] | null;
    skillCatalog?: SkillMetadata[] | null;
};
export declare class ZavorthAgentSkillCapabilityCertificationService {
    private readonly now;
    private readonly subagentRuntime;
    private readonly naturalRouter;
    private readonly materialization;
    constructor(runtime?: Runtime);
    buildSnapshot(input?: ZavorthAgentSkillCapabilityCertificationInput): Promise<ZavorthAgentSkillCapabilitySnapshot>;
    formatSnapshotText(snapshot: ZavorthAgentSkillCapabilitySnapshot): string;
    private buildMatrix;
}
export {};
//# sourceMappingURL=ZavorthAgentSkillCapabilityCertificationService.d.ts.map