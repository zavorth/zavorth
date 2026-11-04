/**
 * ModeSpec — the declarative contract of a mode (PLAN §8).
 *
 * A ModeSpec is data, never code (§5.2). Everything the runtime needs to run a
 * mode — mission, workflow, capabilities, security, handoff — is declared here
 * and validated fail-closed. Unknown fields are rejected in strict mode so a
 * typo can never silently disable a safety property.
 */
import { z } from 'zod';
export declare const MODE_SPEC_SCHEMA_VERSION = "1.0";
/** Reserved error codes for the mode system (NAMING §4). */
export declare const ModeErrorCode: {
    readonly InvalidSpec: "INVALID_SPEC";
    readonly ModeIdConflict: "MODE_ID_CONFLICT";
    readonly ModeNotFound: "MODE_NOT_FOUND";
    readonly ModeDisabled: "MODE_DISABLED";
    readonly CapabilityMissing: "CAPABILITY_MISSING";
    readonly ToolNotFound: "TOOL_NOT_FOUND";
    readonly HandoffCycle: "HANDOFF_CYCLE";
    readonly UnsafeSpec: "UNSAFE_SPEC";
    readonly PromptTooLarge: "PROMPT_TOO_LARGE";
    readonly PermissionCeiling: "PERMISSION_CEILING";
    readonly VersionConflict: "VERSION_CONFLICT";
    readonly TransitionNotAllowed: "TRANSITION_NOT_ALLOWED";
    readonly ApprovalRequired: "APPROVAL_REQUIRED";
    readonly ApprovalTimeout: "APPROVAL_TIMEOUT";
    readonly PendingAtTurnBoundary: "PENDING_AT_TURN_BOUNDARY";
    readonly RegistryUnavailable: "REGISTRY_UNAVAILABLE";
};
export type ModeErrorCode = (typeof ModeErrorCode)[keyof typeof ModeErrorCode];
/** A validation failure carrying its reserved code and a human explanation. */
export declare class ModeSpecError extends Error {
    readonly code: ModeErrorCode;
    readonly field?: string;
    constructor(code: ModeErrorCode, message: string, field?: string);
}
export declare const modeSourceSchema: z.ZodEnum<{
    core: "core";
    workspace: "workspace";
    user: "user";
}>;
export declare const modeStatusSchema: z.ZodEnum<{
    disabled: "disabled";
    active: "active";
    draft: "draft";
    archived: "archived";
}>;
export declare const workflowKindSchema: z.ZodEnum<{
    review: "review";
    implement: "implement";
    plan: "plan";
    orchestrate: "orchestrate";
}>;
export declare const modelRoleSchema: z.ZodEnum<{
    reasoning: "reasoning";
    coding: "coding";
    fast: "fast";
    utility: "utility";
}>;
export declare const approvalPolicySchema: z.ZodEnum<{
    never: "never";
    "risk-based": "risk-based";
    always: "always";
    ask: "ask";
}>;
export declare const securityTierNameSchema: z.ZodEnum<{
    workspace: "workspace";
    execute: "execute";
    "read-only": "read-only";
    privileged: "privileged";
}>;
declare const capabilitiesSchema: z.ZodObject<{
    allow: z.ZodArray<z.ZodString>;
    deny: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
declare const toolsSchema: z.ZodObject<{
    allow: z.ZodDefault<z.ZodArray<z.ZodString>>;
    deny: z.ZodDefault<z.ZodArray<z.ZodString>>;
    ask: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
export declare const modeSpecSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<"1.0">;
    id: z.ZodString;
    name: z.ZodString;
    description: z.ZodString;
    source: z.ZodEnum<{
        core: "core";
        workspace: "workspace";
        user: "user";
    }>;
    extends: z.ZodOptional<z.ZodString>;
    version: z.ZodNumber;
    status: z.ZodEnum<{
        disabled: "disabled";
        active: "active";
        draft: "draft";
        archived: "archived";
    }>;
    mission: z.ZodObject<{
        summary: z.ZodString;
        systemPrompt: z.ZodString;
        responseStyle: z.ZodOptional<z.ZodString>;
        maxPromptTokens: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>;
    workflow: z.ZodObject<{
        kind: z.ZodEnum<{
            review: "review";
            implement: "implement";
            plan: "plan";
            orchestrate: "orchestrate";
        }>;
        planFirst: z.ZodOptional<z.ZodBoolean>;
        requireEvidence: z.ZodOptional<z.ZodBoolean>;
        allowDelegation: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>;
    capabilities: z.ZodObject<{
        allow: z.ZodArray<z.ZodString>;
        deny: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>;
    tools: z.ZodOptional<z.ZodObject<{
        allow: z.ZodDefault<z.ZodArray<z.ZodString>>;
        deny: z.ZodDefault<z.ZodArray<z.ZodString>>;
        ask: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>;
    context: z.ZodOptional<z.ZodObject<{
        skills: z.ZodDefault<z.ZodArray<z.ZodString>>;
        memory: z.ZodOptional<z.ZodEnum<{
            none: "none";
            project: "project";
            session: "session";
        }>>;
        docs: z.ZodDefault<z.ZodArray<z.ZodString>>;
        maxContextTokens: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    model: z.ZodOptional<z.ZodObject<{
        role: z.ZodEnum<{
            reasoning: "reasoning";
            coding: "coding";
            fast: "fast";
            utility: "utility";
        }>;
        temperature: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    security: z.ZodObject<{
        requestedTier: z.ZodEnum<{
            workspace: "workspace";
            execute: "execute";
            "read-only": "read-only";
            privileged: "privileged";
        }>;
        ceiling: z.ZodEnum<{
            workspace: "workspace";
            execute: "execute";
            "read-only": "read-only";
            privileged: "privileged";
        }>;
        network: z.ZodBoolean;
        approval: z.ZodEnum<{
            never: "never";
            "risk-based": "risk-based";
            always: "always";
            ask: "ask";
        }>;
    }, z.core.$strict>;
    handoff: z.ZodObject<{
        allowedTargets: z.ZodArray<z.ZodString>;
        auto: z.ZodDefault<z.ZodBoolean>;
        requiresApproval: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strict>;
    ui: z.ZodOptional<z.ZodObject<{
        label: z.ZodString;
        color: z.ZodString;
        icon: z.ZodString;
        shortHint: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    evals: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        prompt: z.ZodString;
        expect: z.ZodString;
    }, z.core.$strict>>>;
    metadata: z.ZodOptional<z.ZodObject<{
        author: z.ZodOptional<z.ZodString>;
        createdAt: z.ZodOptional<z.ZodString>;
        tags: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type ModeSpec = z.infer<typeof modeSpecSchema>;
export type ModeSpecInput = z.input<typeof modeSpecSchema>;
export type ModeCapabilities = z.infer<typeof capabilitiesSchema>;
export type ModeTools = z.infer<typeof toolsSchema>;
/** Estimated prompt-token cost (≈4 chars/token) against the spec's own budget. */
export declare function estimatedPromptTokens(spec: ModeSpec): number;
/** Global hard cap for any mode prompt, regardless of the declared budget. */
export declare const HARD_PROMPT_TOKEN_LIMIT = 4000;
export {};
//# sourceMappingURL=ModeSpec.d.ts.map